"""Create the FastAPI app and register its routes."""

import logging
from contextlib import ExitStack, asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pymongo import AsyncMongoClient

from helpers.config import get_settings
from models.AssetModel import AssetModel
from models.db_schemes import DataChunk, Project
from models.enums.DataBaseEnum import DataBaseEnum
from routes import base, data, nlp
from stores.llm.LLMProviderFactory import LLMProviderFactory
from stores.vectordb.VectorDBProviderFactory import VectorDBProviderFactory

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize model and database clients, then close them on shutdown."""
    settings = get_settings()
    with ExitStack() as provider_clients:
        factory = LLMProviderFactory(settings, provider_clients)
        vector_db_factory = VectorDBProviderFactory(settings)

        # Generation client uses the backend configured for answers.
        app.state.generation_client = factory.create_generation_provider()

        # Embedding client can use a different backend for retrieval vectors.
        app.state.embedding_client = factory.create_embedding_provider()
        if app.state.embedding_client is None:
            logger.info(
                "No embedding backend configured. "
                "NLP indexing, search, and answers are unavailable."
            )

        vector_db = vector_db_factory.create()
        vector_db.connect()
        provider_clients.callback(vector_db.disconnect)
        app.state.vector_db_client = vector_db

        app.state.default_language = settings.DEFAULT_LANGUAGE

        mongo_conn = AsyncMongoClient(settings.MONGO_URI)
        try:
            database = mongo_conn[settings.MONGO_DATABASE]
            app.mongo_conn = mongo_conn
            app.db_client = database

            # MongoDB reuses matching indexes and creates missing ones on existing collections.
            projects = database[DataBaseEnum.COLLECTION_PROJECT_NAME.value]
            await projects.create_indexes(Project.get_indexes())

            chunks = database[DataBaseEnum.COLLECTION_CHUNK_NAME.value]
            await chunks.create_indexes(DataChunk.get_indexes())

            await AssetModel.create_instance(database)
            yield
        finally:
            await mongo_conn.close()


app = FastAPI(lifespan=lifespan)
app.include_router(base.base_router)
app.include_router(data.data_router)
app.include_router(nlp.nlp_router)

web_directory = Path(__file__).with_name("web")
app.mount("/ui", StaticFiles(directory=web_directory / "assets"), name="web-assets")


@app.get("/", include_in_schema=False)
async def research_workspace() -> FileResponse:
    """Serve the research workspace from the same origin as the API."""
    return FileResponse(web_directory / "index.html")
