"""Define the messages and signals returned by API endpoints."""

from enum import Enum


class ResponseSignal(str, Enum):
    """Share validation, success, and error messages between controllers and routes."""

    FILE_VALIDATED_SUCCESS = "File validated successfully."
    FILE_TYPE_NOT_ALLOWED = "Invalid file type. Only text, pdf, doc, and docx files are allowed."
    PROJECT_ID_INVALID = "Project ID must contain only letters and numbers."
    FILE_SIZE_EXCEEDED = "File size exceeds the maximum allowed size of {max_size} MB."
    FILE_UPLOADED_SUCCESSFULLY = "File uploaded successfully."
    FILE_UPLOAD_FAILED = "File upload failed. Please try again."
    FILE_PROCESSED_SUCCESSFULLY = "File processed successfully."
    FILE_PROCESSING_FAILED = "File processing failed. Please try again."
    FILE_HAS_NO_TEXT = "file_has_no_text"
    NO_FILES_ERROR = "not_found_files"
    FILE_ID_ERROR = "no_file_found_with_this_id"
    PROJECT_NOT_FOUND = "project_not_found"
    EMBEDDING_BACKEND_NOT_CONFIGURED = "embedding_backend_not_configured"
    PROJECT_INDEX_NOT_FOUND = "project_index_not_found"
    INSERT_INTO_VECTORDB_ERROR = "insert_into_vectordb_error"
    INSERT_INTO_VECTORDB_SUCCESS = "insert_into_vectordb_success"
    VECTORDB_COLLECTION_RETRIEVED = "vectordb_collection_retrieved"
    VECTORDB_SEARCH_ERROR = "vectordb_search_error"
    VECTORDB_SEARCH_SUCCESS = "vectordb_search_success"
    RAG_ANSWER_ERROR = "rag_answer_error"
    RAG_ANSWER_SUCCESS = "rag_answer_success"
    MODEL_RATE_LIMITED = "model_rate_limited"
