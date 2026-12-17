# Samadhan Setu

**Samadhan Setu** is a multilingual civic grievance portal and municipal triage dashboard built for the **BharatGen Embeddathon (IIT Bombay)**. Citizens can file complaints in their own Indian language using a 6-digit PIN code, and city officers can triage hazards, group cross-lingual duplicates, and inspect complaints by state or PIN code.

- **Live Frontend (Vercel):** https://samadhan-setu-topaz.vercel.app/
- **Live Backend API (Render):** https://samadhan-setu-p4bx.onrender.com (`GET` / `HEAD /api/ping` keeps the backend warm)

> **Model Compliance:** **BharatGen `param2-embedding`** (`POST https://api-3cf4b59f.bharatgen.com/v1/embeddings`) is the **only** AI model used anywhere in this codebase. All API calls go directly through `httpx` with zero OpenAI SDK, Gemini, HuggingFace Transformers, Sentence-Transformers, LLM generators, or external rerankers.

---

## The Problem & Who Uses It

Municipal helplines in India receive complaints across many regional scripts and code-mixed forms (`Hindi`, `Bengali`, `Tamil`, `Telugu`, `Marathi`, `Hinglish`, `Banglish`, `English`). Keyword rules miss complaints written in different scripts, treat identical neighborhood problems as unrelated, and delay urgent safety hazards.

Samadhan Setu is designed for two groups without login walls:
1. **Citizens:** Describe an issue in any Indian language, enter a 6-digit PIN code to auto-fill District and State, see why the system chose a department, upvote similar neighbor reports, and track their Ticket ID.
2. **Municipal & Department Officers:** Triage urgent issues, filter by department or PIN code, group duplicate reports across languages, update ticket statuses (`Open`, `In Progress`, `Resolved`), and inspect postal-code hotspots on an India map.

---

## What the Product Does

- **Citizen Portal:**
  - Mandatory 6-digit **PIN Code** lookup backed by an offline India Post directory (`19,300` PINs, `728` districts, `36` states/UTs) that auto-fills City/District and State/UT and shows clickable post-office area chips.
  - Mandatory **Grievance Description** supporting Indian scripts and Romanized code-mixed text.
  - Transparent routing receipt showing top-2 department cosine scores, matched sub-issue SLA, hazard anchor score when `CRITICAL`, out-of-scope rejection explanation for personal/non-civic text, nearby cross-lingual matches (`+1 Same Issue`), and **Track Ticket** lookup (`GET /api/tickets/{ticket_id}`).
- **Authority Command Center:**
  - Live KPI cards (`Total Grievances`, `Languages Bridged`, `Critical Emergencies` unresolved, `Active Surges` unresolved, `Resolved Tickets`) that update immediately on every status change.
  - **Priority Triage** with Department, Priority, PIN Code, and Sort filters, plus inline `Open` / `In Progress` / `Resolved` controls.
  - **Department Workload** horizontal bar chart with a slide-over drawer showing sub-issues, dynamic location hotspots, and clickable PINs.
  - **Grouped Reports** with three modes: **Similarity** (`Pan-India` / `Same City` / `Same PIN` scope, `Broad` / `Balanced` / `Strict` thresholds, `Exact sub-issue` checkbox, and 1-click cluster resolution), **PIN Code**, and **Issue Type**.
- **India Civic Map:**
  - Light basemap locked to India bounds with State, Department, Status, and PIN Code filters, count-badged PIN hotspot markers, and a 3-level sidebar (`All India` -> `State` -> `PIN Code` with original complaint text and inline status buttons).

---

## 60-Second Judge Walkthrough

1. Open https://samadhan-setu-topaz.vercel.app/ and click any **`Try a sample:`** chip (for example, Bengali or Hinglish) — it fills the query and verified PIN code, auto-detects District/State, and previews routing + cross-lingual matches.
2. Click **`Out-of-Scope Spam`** or type `"My phone screen broke and my girlfriend is angry"` to see the vector guardrail block non-civic text without any LLM call.
3. Submit a real civic grievance with a 6-digit PIN (e.g. `711101`) using **`Report Issue`**, then click **`View in Command Center ->`**.
4. In **Authority Command Center → Grouped Reports**, switch between **`Similarity`** (`Same PIN` + `Balanced`), **`PIN Code`**, and **`Issue Type`**, and toggle a ticket or cluster between **`Open`**, **`In Progress`**, and **`Resolved`** to watch the KPI cards update live.
5. Open **`India Civic Map`**, filter by State or enter `711101` in **`Filter PIN`**, and click the marker to read the original regional queries and update statuses directly from the map.

---

## Every Model Call We Make (`param2-embedding` Only)

BharatGen `param2-embedding` is the sole AI model used across runtime and offline pipelines (no LLMs, rerankers, or third-party AI SDKs). Stored documents are embedded without an instruction (`instruction=None`), while live analysis queries use `PARAM_SEARCH_INSTRUCTION` (with an automatic HTTP `400`/`422` fallback if an upstream gateway rejects `instruction`).

| File | Function | When It Runs | Model | `instruction` Used | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `backend/main.py` | `analyze_complaint` -> `get_query_embedding()` | Live (`POST /api/analyze`, checks `demo_cache` first) | `param2-embedding` | `"Retrieve semantically matching Indian municipal civic complaints across languages."` | Embed query once for 14-dept routing, 56 sub-issues, 15 hazards, 12 non-civic anchors, and top-5 twin lookup |
| `backend/main.py` | `analyze_complaint` -> `get_query_embedding()` | Live (`POST /api/analyze` when `submit=True`) | `param2-embedding` | `None` (unconditioned) | Embed newly submitted ticket to match stored document vectors and save in `live_state.json` |
| `backend/pipeline/embed_corpus.py` | `get_embeddings()` | Offline build | `param2-embedding` | `None` | Embed 2,132 reference complaints (`embeddings.npy`), 14 centroids, 56 sub-issue anchors, 15 hazard anchors, and 8 demo chips |
| `backend/pipeline/add_non_civic_anchors.py` | `get_embeddings()` | Offline build | `param2-embedding` | `None` | Embed 12 non-civic personal anchors (`non_civic_vecs.npy`) for the zero-LLM guardrail |
| `backend/pipeline/seed_live_queue.py` | `get_embeddings()` | Offline build | `param2-embedding` | `None` | Embed 18 seeded Pan-India live grievances (`seed_live_complaints.json`) |
| `backend/pipeline/evaluate.py` | `get_embeddings()` | Offline eval | `param2-embedding` | `None` | Embed 68 unseen test queries (`data/eval_queries.csv`) for the TF-IDF comparison |

---

## Languages Tested

- **Live Product Evaluation (`evaluation/test_queries.json`, 18 queries across 15 languages/variants):** Assamese, Banglish, Bengali, English, Gujarati, Hindi, Hinglish, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu, and Urdu.
- **Offline Evaluation Benchmark (`data/eval_queries.csv`, 68 unseen queries across 12 tags):** `en_hinglish`, `hi_mixed`, `bn`, `banglish`, `ta`, `te`, `gu`, `kn`, `ml`, `pa`, `or`, `ur`.
- **Reference Corpus (`data/master_complaints.csv`, 2,132 complaints across 26 tags):** Covers the languages above plus additional scheduled Indian language samples (`mai`, `doi`, `kok`, `ne`, `sa`, `brx`, `sat`, `ks`, `sd`, `mni`).

---

## Evaluation Results

Full details: [`./EVALUATION.md`](./EVALUATION.md) · [`./evaluation/test_queries.json`](./evaluation/test_queries.json) · [`./evaluation/product_outputs.json`](./evaluation/product_outputs.json) · [`./evaluation/accuracy_results.md`](./evaluation/accuracy_results.md)

| Benchmark | Metric | Score |
| :--- | :--- | :---: |
| **Offline Benchmark (`n=68`)** | Param 2 Top-1 Accuracy vs. TF-IDF Baseline | **89.71%** vs. 51.47% (+38.24 pp) |
| **Offline Benchmark (`n=68`)** | Param 2 Macro-F1 vs. TF-IDF Baseline | **89.05%** vs. 40.41% (+48.64 pp) |
| **Offline Benchmark (`n=68`)** | Cross-Lingual Duplicate Recall@3 | **95.59%** (100.00% on non-`en_hinglish`) |
| **Matryoshka Scaling (`80/20` split)** | 512d (`4.16 MB`, 4x compression) vs. 2048d (`16.66 MB`) | **97.66%** Top-1 / **100.00%** Recall@3 |
| **Product Suite (`evaluation/run_eval.py`)** | In-scope Department Routing (`14/16`) | **87.50%** |
| **Product Suite (`evaluation/run_eval.py`)** | Out-of-Scope Guardrail (`2/2`) & Critical Hazards (`11/11`) | **100.00%** / **100.00%** |

---

## Data Credits

- **Civic Grievance Reference Data (`data/master_complaints.csv`, `data/eval_queries.csv`, `data/sub_issues_and_hazards.json`):** Built from public/Kaggle Indian municipal grievance datasets and curated multilingual translations across 14 civic departments.
- **India Post Pincode Directory (`backend/store/pincodes.json`):** Compiled offline from the `India Post All-India Pincode Directory (data.gov.in)` (`19,300` PINs, `728` districts, `36` states/UTs). Because `api.postalpincode.in` was returning SSL/403 errors upstream, we compiled this local directory via `backend/pipeline/build_pincode_store.py` so PIN lookups make zero external network calls at runtime.

---

## Local Setup & Run Instructions

### 1. Environment Variable

Create a `.env` file in the repository root (already ignored by `.gitignore`):

```env
PARAM_API_KEY=YOUR_PARAM_API_KEY
```

### 2. Backend (`backend/`)

Requires Python 3.11+:

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

Verify health: `curl http://localhost:8000/api/ping`

*(Optional — re-run reproducible product evaluation locally without modifying `live_state.json`):*
```bash
python evaluation/run_eval.py
```

*(Optional — recompile `pincodes.json` from a local India Post CSV outside the repo):*
```bash
python backend/pipeline/build_pincode_store.py --csv /path/to/all_india_pincode.csv --out backend/store/pincodes.json
```

### 3. Frontend (`frontend/`)

Requires Node.js 18+:

```bash
cd frontend
npm install

# Windows PowerShell:
$env:VITE_API_URL="http://localhost:8000"; npm run dev
# macOS / Linux:
# VITE_API_URL=http://localhost:8000 npm run dev
```

Production build check (`tsc -b && vite build`):
```bash
npm run build
```

---

## Limitations & What's Next (Future Roadmap)

- **Approximate District-Level Map Pins:** `pincodes.json` holds district and post-office names without per-PIN GPS coordinates, so map pins use city/district centers with small deterministic offsets. Next: integrate verified polygon boundaries or postal lat/lon coordinates.
- **Static PIN Snapshot & JSON Persistence:** Live state is stored in `backend/store/live_state.json` and PINs come from an offline snapshot. Next: move ticket state to PostgreSQL and schedule periodic India Post directory refreshes.
- **PIN-Code-Level & Sub-Issue Crew Dispatch:** Extend the `Same PIN` and `Exact sub-issue` clustering into automated crew assignment, SMS/WhatsApp citizen updates, and role-based municipal officer logins.

---

## Security & Repo Hygiene

No `.env` files, real API keys, Bearer tokens, or raw external CSVs are committed to this repository. The BharatGen API key is supplied strictly via environment configuration and the official submission form.
