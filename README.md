# Mini-RAG

Mini-RAG is a FastAPI service for asking questions about your documents. Upload PDF or UTF-8 text files, index them per project, and get answers with numbered excerpts from the retrieved text.

The current release uses dense vector search with Qdrant. Embedding and generation providers are configured independently, so you can use hosted APIs, run both stages locally, or combine the two.

[Release v0.1.0](https://github.com/yousefJooX/Rag-Abu-Bakr-Solima/releases/tag/v0.1.0) · [API endpoints](#api-endpoints) · [Local models](#local-models)

## Architecture

![Mini-RAG architecture showing document indexing and question answering](docs/images/mini-rag-architecture.png)

**Document indexing.** FastAPI accepts PDF and UTF-8 text uploads and saves the files locally. It extracts text and splits it into overlapping chunks. MongoDB stores project records, file metadata, and chunks. The embedding model converts the chunks to vectors, and Qdrant indexes the vectors with their excerpts. A rebuild keeps the previous index available until the replacement is ready.

**Question answering.** FastAPI embeds the query and searches the project's Qdrant index. It builds a prompt from the question and numbered excerpts, sends it to the generation model, and returns the answer with the excerpts included in the prompt.

The default search limit is five chunks. For the answer route, the provider's input limit can reduce how many excerpts fit in the prompt. An optional `language` field selects the prompt locale. If omitted, the app detects Arabic letters and otherwise uses `DEFAULT_LANGUAGE`.

## Quick start

**Requirements** · Git, [uv](https://docs.astral.sh/uv/getting-started/installation/), Docker with Compose, and access to an embedding model and a generation model. The project uses Python 3.12.

```bash
git clone https://github.com/yousefJooX/Rag-Abu-Bakr-Solima.git
cd Rag-Abu-Bakr-Solima
test -e docker/.env || cp docker/.env.example docker/.env
test -e src/.env || cp src/.env.example src/.env
```

Set `MONGO_USER` and `MONGO_PASSWORD` in `docker/.env`, then start MongoDB:

```bash
docker compose --project-directory docker up -d
```

In `src/.env`, set `MONGO_URI` to the corresponding account, for example `mongodb://your_user:your_password@127.0.0.1:27007/?authSource=admin`. Choose your model settings from [Model configuration](#model-configuration). Keep credentials in the local `.env` files.

```bash
cd src
uv sync --locked
uv run uvicorn main:app --reload --host 127.0.0.1 --port 5000
```

Open [the Arabic research workspace](http://127.0.0.1:5000/) to search an indexed project or upload and prepare documents. Use the theme button in the header to switch between the light and dark appearance. In the workspace settings, use the same alphanumeric project ID for uploads, indexing, and research. The example in the workspace is demonstration content. The live search and answer controls use the project's configured models and real index.

Open [Swagger UI](http://127.0.0.1:5000/docs) to explore the API. The app opens its local Qdrant database at startup. The workspace is served from the same FastAPI process and needs no JavaScript build step.

The workspace header uses a [library photo from Unsplash](https://images.unsplash.com/photo-1535905496755-26ae35d0ae54). The bundled Meezan Sans subsets are based on IBM Plex Sans Arabic. Their license and the Noto Naskh Arabic license are in `src/web/assets/`.

Upload TXT files or PDFs with selectable text. Scanned PDFs are not supported: processing one returns HTTP 400 with the `file_has_no_text` signal.

## Try a question

From a second terminal, use this sample to upload a document, extract its chunks, create a vector index, and ask a question:

```bash
api=http://127.0.0.1:5000/api/v1
project="librarydemo$(date +%s)"
sample_dir=$(mktemp -d)
printf '%s\n' 'The Maple Library closes at 6 PM on weekdays.' > "$sample_dir/library.txt"

curl --fail-with-body -sS "$api/data/upload/$project" \
  -F "file=@$sample_dir/library.txt;type=text/plain"

curl --fail-with-body -sS "$api/data/process/$project" \
  -H 'Content-Type: application/json' \
  -d '{"chunk_size": 500, "overlap_size": 75, "do_reset": 1}'

curl --fail-with-body -sS "$api/nlp/index/push/$project" \
  -H 'Content-Type: application/json' \
  -d '{"do_reset": true}'

curl --fail-with-body -sS "$api/nlp/index/answer/$project" \
  -H 'Content-Type: application/json' \
  -d '{"text": "When does the Maple Library close on weekdays?", "limit": 5}'
```

The response contains `answer` and `sources`. Each source contains the vector record `id` and the excerpt `text` included in the prompt.

## API endpoints

All paths below are relative to `/api/v1`.

| Method and path | Purpose |
| --- | --- |
| `POST /data/upload/{project_id}` | Upload a file as multipart form data in the `file` field. |
| `POST /data/process/{project_id}` | Extract and split one file or all uploaded files for a project. |
| `POST /nlp/index/push/{project_id}` | Embed the processed chunks and publish a project index. |
| `GET /nlp/index/info/{project_id}` | Inspect the current vector collection. |
| `POST /nlp/index/search/{project_id}` | Return ranked excerpts, similarity scores, and metadata. |
| `POST /nlp/index/answer/{project_id}` | Generate an answer from retrieved excerpts and return its sources. |

Provider errors identify the failing stage in `detail.operation`. Rate limits return `429`, provider unavailability returns `503`, and timeouts return `504`.

## Model configuration

Set these values in `src/.env`. The backend selects a provider adapter, and the model ID selects a specific model at that provider.

| Task | Settings |
| --- | --- |
| Text embeddings | `EMBEDDING_BACKEND`, `EMBEDDING_MODEL_ID`, `EMBEDDING_MODEL_SIZE` |
| Answer generation | `GENERATION_BACKEND`, `GENERATION_MODEL_ID` |

Provider adapters include OpenAI, OpenRouter, Ollama, NVIDIA, Cohere, Anthropic, Gemini, Hugging Face, and SovereignEG. Pick a model that supports the task and set its credential if required. See [the environment example](src/.env.example) for provider values and optional endpoint overrides.

Rebuild each project index with `{"do_reset": true}` after changing the embedding model. Changing only the generation model lets you reuse the existing index.

### Local models

Run **Ollama for generation** and **Hugging Face Text Embeddings Inference (TEI) for embeddings**. The example assumes both services and FastAPI are running on the same machine.

**Ollama** · Start the [Ollama server](https://ollama.com/download) and pull a chat model:

```bash
ollama pull qwen3:4b
```

```dotenv
GENERATION_BACKEND=ollama
GENERATION_MODEL_ID=qwen3:4b
OLLAMA_API_URL=http://127.0.0.1:11434/v1
```

**TEI** · Run the [multilingual E5 base model](https://huggingface.co/intfloat/multilingual-e5-base) using the x86-64 CPU image. The Docker volume caches the model weights.

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -v mini-rag-tei-cache:/data \
  ghcr.io/huggingface/text-embeddings-inference:cpu-1.10 \
  --model-id intfloat/multilingual-e5-base --pooling mean
```

```dotenv
EMBEDDING_BACKEND=openai
EMBEDDING_MODEL_ID=intfloat/multilingual-e5-base
EMBEDDING_MODEL_SIZE=768
OPENAI_API_URL=http://127.0.0.1:8080/v1
OPENAI_API_KEY=local-tei
OPENAI_EMBEDDING_QUERY_PREFIX="query: "
OPENAI_EMBEDDING_DOCUMENT_PREFIX="passage: "
```

The `openai` adapter talks to TEI's local OpenAI-compatible endpoint. The key is a placeholder for this unauthenticated local setup. Keep the trailing spaces in the E5 prefixes. See the [TEI quick start](https://huggingface.co/docs/text-embeddings-inference/en/quick_tour) for other hardware options.

## Repository layout

| Path | Responsibility |
| --- | --- |
| [`src/routes/`](src/routes) | FastAPI routes and request schemas |
| [`src/controllers/`](src/controllers) | Document processing, indexing, retrieval, and answer generation |
| [`src/models/`](src/models) | MongoDB records and persistence |
| [`src/stores/llm/`](src/stores/llm) | Model provider adapters and prompt templates |
| [`src/stores/vectordb/`](src/stores/vectordb) | Qdrant integration and vector storage interface |
| [`docker/`](docker) | MongoDB Compose setup |
| [`postman/`](postman) | Example API requests |

## Roadmap

- Benchmark hybrid keyword and vector search against the current dense retrieval baseline.
- Evaluate PostgreSQL with pgvector as an alternative vector store.
- Explore GraphRAG for questions that depend on relationships across documents.

## License

[Apache License 2.0](LICENSE)
