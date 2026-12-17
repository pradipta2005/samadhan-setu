# Samadhan Setu

**Every Voice. One Bridge. Across 22 Indian Languages.**

Samadhan Setu is a cross-lingual municipal grievance routing, emergency hazard triage, and duplicate surge clustering platform built for the **BharatGen Embeddathon (IIT Bombay)**.

> **Strict AI Model Compliance**: **BharatGen `param2-embedding` (`POST https://api-3cf4b59f.bharatgen.com/v1/embeddings`) is the sole AI model used anywhere in this codebase.** All HTTP requests are made directly via `httpx` with zero OpenAI SDK, Gemini, HuggingFace Transformers, Sentence-Transformers, LLM generators, or external re-rankers.

---

## Live Deployment

- **Frontend (Vercel)**: https://samadhan-setu-topaz.vercel.app/
- **Backend API (Render)**: https://samadhan-setu-p4bx.onrender.com (Health check: `GET /api/ping`)

---

## Problem Statement & Intended Users

Indian municipal helplines receive grievances written across diverse regional scripts (`Devanagari`, `Bengali`, `Tamil`, `Telugu`, `Gujarati`, `Kannada`, `Malayalam`, `Gurmukhi`, `Odia`, `Perso-Arabic`, `Assamese`) as well as Romanized code-mixed text (`Hinglish`, `Banglish`, `English`). Keyword rules and monolingual portals fail to connect identical complaints submitted in different scripts, miss life-safety hazards, and force citizens into manual re-triage.

Samadhan Setu serves two primary user groups without login walls:
1. **Citizens (`Citizen Portal`)**: Submit grievances in any Indian language across all 28 States and 8 Union Territories, view transparent vector routing evidence (`top_departments`, sub-issue SLA, hazard anchor), upvote matching neighbor reports (`+1 Same Issue` across languages), and track ticket status (`GET /api/tickets/{ticket_id}`).
2. **Municipal Officers (`Authority Command Center` & `India Civic Map`)**: Triage live `CRITICAL` / `HIGH` / `ROUTINE` queues with 1-click cluster status resolution (`PATCH /api/tickets/status` & `POST /api/update-status`), drill into sub-issue SLAs and dynamic city/state hotspots (`GET /api/department/{dept_name}`), group multilingual duplicate surges via configurable cosine thresholds (`GET /api/clusters`), and inspect state-level density across India.

---

## Languages & Scripts Tested

Samadhan Setu's `2,132`-complaint vector corpus spans `26` language/script tags covering all 22 scheduled Indian languages (`hi`, `bn`, `ta`, `te`, `mr`, `gu`, `kn`, `ml`, `pa`, `or`, `as`, `ur`, `mai`, `doi`, `kok`, `ne`, `sa`, `brx`, `sat`, `ks`, `sd`, `mni`) plus code-mixed and English variants. Live product verification and quantitative benchmarks explicitly cover these 15 languages/variants:

- **Indo-Aryan & Perso-Arabic Scripts**: Hindi (`hi` / `hi_mixed`), Bengali (`bn`), Marathi (`mr`), Gujarati (`gu`), Punjabi (`pa`), Odia (`or`), Assamese (`as`), Urdu (`ur`)
- **Dravidian Scripts**: Tamil (`ta`), Telugu (`te`), Kannada (`kn`), Malayalam (`ml`)
- **Code-Mixed & Latin**: English (`en` / `en_hinglish`), Hinglish, Banglish (`banglish`)

---

## Complete Param 2 Embedding API Call Inventory

Every embedding vector in Samadhan Setu originates strictly from `POST https://api-3cf4b59f.bharatgen.com/v1/embeddings` with `"model": "param2-embedding"` and is L2-normalized to `2048`-d `float32`.

Samadhan Setu follows Param 2's **asymmetric retrieval geometry**: all stored document vectors (reference corpus, department centroids, sub-issue anchors, hazard anchors, non-civic anchors, and newly submitted live tickets) are embedded **unconditioned** (`instruction=None`), while live citizen query analysis passes `PARAM_SEARCH_INSTRUCTION` (`"Retrieve semantically matching Indian municipal civic complaints across languages."`) with an automatic HTTP `400`/`422` fallback if an upstream gateway rejects `instruction`.

| Execution Mode | File & Function Location | Call Target | Purpose | `instruction` Parameter | Output Artifact / Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Runtime (Live Query)** | `backend/main.py` -> `analyze_grievance` -> `get_query_embedding()` | `POST /v1/embeddings` (or instant match in `demo_cache.npy`) | Single-shot live query vector for 14-department routing, 56 sub-issue matching, 15 hazard triage, 12 non-civic guardrail checks, and cross-lingual duplicate lookup | `PARAM_SEARCH_INSTRUCTION`: `"Retrieve semantically matching Indian municipal civic complaints across languages."` | Returns routing prediction, cosine `explainability` scores, hazard anchor match, and top-5 cross-lingual twins |
| **Runtime (Live Indexing)** | `backend/main.py` -> `analyze_grievance` (`req.submit=True`) -> `get_query_embedding(..., instruction=None)` | `POST /v1/embeddings` | Embed newly submitted in-scope citizen complaint as an unconditioned document vector | `None` (Unconditioned) | Appended to RAM index and `backend/store/live_state.json` |
| **Offline Pipeline** | `backend/pipeline/embed_corpus.py` -> `get_embeddings()` | `POST /v1/embeddings` | Batch-embed `2,132` reference complaints from `data/master_complaints.csv` (`batch_size=32`) | `None` (Unconditioned) | `backend/store/embeddings.npy` (`(2132, 2048) float32`) & `dept_centroids.npy` (`(14, 2048)`) |
| **Offline Pipeline** | `backend/pipeline/embed_corpus.py` -> `get_embeddings()` | `POST /v1/embeddings` | Embed `56` municipal sub-issue `semantic_anchor` strings (`data/sub_issues_and_hazards.json`) | `None` (Unconditioned) | `backend/store/sub_issue_vecs.npy` (`(56, 2048) float32`) |
| **Offline Pipeline** | `backend/pipeline/embed_corpus.py` -> `get_embeddings()` | `POST /v1/embeddings` | Embed `15` critical hazard anchors (`data/sub_issues_and_hazards.json`) | `None` (Unconditioned) | `backend/store/hazard_vecs.npy` (`(15, 2048) float32`) |
| **Offline Pipeline** | `backend/pipeline/embed_corpus.py` -> `get_embeddings()` | `POST /v1/embeddings` | Pre-embed `8` multilingual sample chips (Bengali, Hindi, Tamil, Marathi, Hinglish, Banglish, English, spam) | `None` (Unconditioned) | `backend/store/demo_cache.npy` & `demo_cache_meta.json` |
| **Offline Pipeline** | `backend/pipeline/add_non_civic_anchors.py` -> `get_embeddings()` | `POST /v1/embeddings` | Embed `12` multilingual personal/non-civic anchors (zero-LLM out-of-scope guardrail) | `None` (Unconditioned) | `backend/store/non_civic_vecs.npy` (`(12, 2048) float32`) |
| **Offline Pipeline** | `backend/pipeline/seed_live_queue.py` -> `get_embeddings()` | `POST /v1/embeddings` | Pre-embed `18` seeded Pan-India live grievances across 14+ Indian languages | `None` (Unconditioned) | `backend/store/seed_live_complaints.json` |
| **Offline Evaluation** | `backend/pipeline/evaluate.py` -> `get_embeddings()` | `POST /v1/embeddings` | Embed `68` unseen test queries (`data/eval_queries.csv`) for Param 2 vs. TF-IDF benchmark | `None` (Unconditioned) | Reported in `EVALUATION.md` and `evaluation/accuracy_results.md` |

---

## Evaluation Summary

Full metrics, per-language scores, Matryoshka dimension scaling tables, curated inputs, and live API responses are documented in **[`./evaluation/`](./evaluation/)**:
- [`evaluation/accuracy_results.md`](./evaluation/accuracy_results.md) — Consolidated benchmark & calibration report
- [`evaluation/test_queries.json`](./evaluation/test_queries.json) — 14 curated queries across 8 Indic/code-mixed scripts, 2 cross-lingual duplicate pairs, and 2 out-of-scope guardrails
- [`evaluation/product_outputs.json`](./evaluation/product_outputs.json) — Live `POST /api/analyze` JSON responses for all 14 queries

### Headline Metrics (`n = 68` Unseen Queries, 14 Municipal Departments)

| Metric | TF-IDF Baseline | BharatGen Param 2 Embedding | Gain |
| :--- | :---: | :---: | :---: |
| **Top-1 Department Routing Accuracy** | 51.47% | **89.71%** | **+38.24 pp** |
| **Macro-F1 Score (14 Departments)** | 40.41% | **89.05%** | **+48.64 pp** |
| **Cross-Lingual Duplicate Recall@3** | — | **95.59%** | — |
| **Non-`en_hinglish` Aggregate Accuracy (n=38)** | 42.11% | **92.11%** (100% Recall@3) | **+50.00 pp** |
| **Matryoshka 512d Compression (80/20 Split, 4.16 MB)** | — | **97.66%** Top-1 / **100.00%** Recall@3 | **4.0x RAM savings** |
| **Curated E2E Product Suite (`test_queries.json`, n=14)** | — | **14 / 14 (100.00%)** Exact Route & Guardrail | Cross-lingual pairs + spam blocked |

---

## Repository Structure

```text
├── backend/
│   ├── main.py                  # FastAPI service, Param 2 client, routing, triage, clustering, closed-loop tickets
│   ├── geo.py                   # Coordinate resolution across all 28 Indian States, 8 UTs, and major cities
│   ├── requirements.txt         # Lean runtime dependencies (FastAPI, httpx, NumPy, Pandas, scikit-learn)
│   ├── Dockerfile               # Python 3.11-slim container for Render deployment
│   ├── pipeline/                # Offline Param 2 embedding scripts, Matryoshka benchmark, TF-IDF evaluator
│   └── store/                   # Pre-indexed .npy vectors, metadata.parquet, seed queue, demo cache
├── frontend/
│   ├── src/                     # React + TypeScript + Vite + Tailwind CSS + Leaflet + Recharts
│   ├── public/                  # Preloader video and cropped Samadhan Setu logo
│   └── package.json
├── data/                        # Raw corpus CSVs and department/sub-issue/hazard taxonomy JSON
├── evaluation/                  # Submission benchmarks: test_queries.json, product_outputs.json, accuracy_results.md
└── EVALUATION.md                # Offline benchmark report generated by backend/pipeline/
```

---

## Setup & Execution Instructions

### Prerequisites
- **Python 3.11+**
- **Node.js 18+ / npm**
- **BharatGen `PARAM_API_KEY`**

### 1. Configure Environment Variables

Create a `.env` file in the repository root (already gitignored by `.gitignore`; `backend/main.py` checks both `./.env` and `./backend/.env`):

```env
PARAM_API_KEY=your_bharatgen_param_api_key_here
```

### 2. Run the FastAPI Backend (`backend/`)

```bash
cd backend
python -m venv .venv

# Windows (PowerShell):
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

Verify the backend health endpoint:

```bash
curl http://localhost:8000/api/ping
```

*(Optional — only needed if regenerating vector artifacts from `data/` while the API key is active):*
```bash
python backend/pipeline/embed_corpus.py
python backend/pipeline/evaluate.py
python backend/pipeline/benchmark_matryoshka.py
```

### 3. Run the React Frontend (`frontend/`)

Open a new terminal:

```bash
cd frontend
npm install

# Point Vite to your local backend (or omit to default to http://localhost:8000)
# Windows PowerShell:
$env:VITE_API_URL="http://localhost:8000"; npm run dev
# macOS / Linux:
# VITE_API_URL=http://localhost:8000 npm run dev
```

Build check for production (`tsc -b && vite build`):
```bash
npm run build
```

Then open **http://localhost:5173** in your browser.
