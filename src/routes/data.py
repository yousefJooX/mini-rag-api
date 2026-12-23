"""Expose endpoints to upload and process a project's files."""

import logging
from typing import Annotated

import aiofiles
from aiofiles.os import remove as remove_file
from fastapi import APIRouter, Depends, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from pymongo.errors import ConnectionFailure, WriteConcernError

from controllers import DataController, ProcessController
from helpers.config import Settings, get_settings
from models import ResponseSignal
from models.AssetModel import AssetModel
from models.ChunkModel import ChunkModel
from models.db_schemes import Asset, DataChunk
from models.enums.AssetTypeEnum import AssetTypeEnum
from models.ProjectModel import ProjectModel

from .schemes.data import ProcessRequest

logger = logging.getLogger('uvicorn.error')
data_router = APIRouter(
    prefix="/api/v1/data",
    tags=["api_v1", "data"],
)


@data_router.post("/upload/{project_id}")
async def upload_data(
    request: Request,
    project_id: str,
    file: UploadFile,
    app_settings: Annotated[Settings, Depends(get_settings)],
):
    """Save the uploaded file, register its asset, and return both IDs."""
    data_controller = DataController()

    is_valid, result_signal = data_controller.validate_uploaded_file(file=file)
    if not is_valid:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"signal": result_signal}
        )

    database = request.app.db_client
    project_model = ProjectModel(db_client=database)
    try:
        project = await project_model.get_project_or_create_one(project_id=project_id)
    except ValidationError:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"signal": ResponseSignal.PROJECT_ID_INVALID.value},
        )

    file_created = False
    try:
        file_path, file_id = data_controller.generate_unique_filepath(
            orig_file_name=file.filename,
            project_id=project.project_id,
        )
        # Copy the upload in blocks so memory use stays bounded while writing.
        async with aiofiles.open(file_path, "xb") as output_file:
            file_created = True
            while chunk := await file.read(app_settings.FILE_DEFAULT_CHUNK_SIZE):
                await output_file.write(chunk)

        asset = Asset(
            asset_project_id=project.id,
            asset_type=AssetTypeEnum.FILE.value,
            asset_name=file_id,
            asset_size=file.size,
            asset_config={"file_path": file_path},
        )
        asset_model = AssetModel(db_client=database)
        asset_record = await asset_model.create_asset(asset)
    except Exception as error:
        logger.exception("Could not save upload for project %s", project_id)

        # A connection or acknowledgment error can leave a saved asset pointing to this file.
        write_outcome_unknown = isinstance(error, (ConnectionFailure, WriteConcernError))
        if file_created and not write_outcome_unknown:
            try:
                await remove_file(file_path)
            except OSError:
                logger.exception("Could not remove the failed upload")

        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"signal": ResponseSignal.FILE_UPLOAD_FAILED.value},
        )

    return JSONResponse(
        content={
            "signal": ResponseSignal.FILE_UPLOADED_SUCCESSFULLY.value,
            "file_id": file_id,
            "asset_id": str(asset_record.id),
            "project_id": project.project_id,
        },
    )


@data_router.post("/process/{project_id}")
async def process_endpoint(request: Request, project_id: str, payload: ProcessRequest):
    """Process a saved file or all registered files in the project."""
    database = request.app.db_client
    project_model = ProjectModel(db_client=database)
    try:
        project = await project_model.get_project_or_create_one(project_id=project_id)
    except ValidationError:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"signal": ResponseSignal.PROJECT_ID_INVALID.value},
        )

    asset_model = AssetModel(db_client=database)
    requested_file_id = payload.file_id
    if requested_file_id is None:
        project_assets = await asset_model.get_all_project_assets(
            asset_project_id=project.id,
            asset_type=AssetTypeEnum.FILE.value,
        )
        if not project_assets:
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"signal": ResponseSignal.NO_FILES_ERROR.value},
            )
        files_to_process = [(asset.asset_name, asset.id) for asset in project_assets]
    else:
        asset_record = await asset_model.get_asset_record(
            asset_project_id=project.id,
            asset_name=requested_file_id,
        )
        if asset_record is None:
            # A file uploaded before asset registration can still be processed by name.
            files_to_process = [(requested_file_id, None)]
        else:
            files_to_process = [(asset_record.asset_name, asset_record.id)]

    process_controller = ProcessController(project_id=project_id)
    chunk_model = ChunkModel(db_client=database)
    records_by_file = []
    file_chunks = []
    for file_id, asset_id in files_to_process:
        file_content = await run_in_threadpool(process_controller.get_file_content, file_id)
        if not file_content:
            logger.error("Error while processing file: %s", file_id)
            if requested_file_id is not None:
                signal = ResponseSignal.FILE_PROCESSING_FAILED
                if asset_id is None:
                    signal = ResponseSignal.FILE_ID_ERROR
                return JSONResponse(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    content={"signal": signal.value},
                )
            continue

        file_chunks = process_controller.process_file_content(
            file_content=file_content,
            file_id=file_id,
            chunk_size=payload.chunk_size,
            overlap_size=payload.overlap_size,
        )
        if not file_chunks:
            # A scanned PDF opens normally, but its pages hold images instead of text.
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={
                    "signal": ResponseSignal.FILE_HAS_NO_TEXT.value,
                    "file_id": file_id,
                },
            )

        chunk_records = [
            DataChunk(
                chunk_text=chunk.page_content,
                chunk_metadata=chunk.metadata,
                chunk_order=order,
                chunk_project_id=project.id,
                chunk_asset_id=asset_id,
            )
            for order, chunk in enumerate(file_chunks, start=1)
        ]

        records_by_file.append(chunk_records)

    # A failure during extraction must leave the existing project chunks available.
    if payload.do_reset == 1 and records_by_file:
        await chunk_model.delete_chunk_by_project_id(project_id=project.id)
    inserted_chunks = 0
    for chunk_records in records_by_file:
        inserted_chunks += await chunk_model.insert_chunks_bulk(chunks=chunk_records)

    response_content = {
        "signal": ResponseSignal.FILE_PROCESSED_SUCCESSFULLY.value,
        "inserted_chunks": inserted_chunks,
        "processed_files": len(records_by_file),
    }
    if requested_file_id is not None:
        response_content["file_id"] = requested_file_id
        response_content["num_chunks"] = len(file_chunks)
        response_content["chunks"] = [chunk.model_dump() for chunk in file_chunks]

    return JSONResponse(content=response_content)
