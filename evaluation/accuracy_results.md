# Samadhan Setu — Accuracy & Embedding Benchmark Results

This document consolidates the offline and end-to-end quantitative evaluations of **BharatGen `param2-embedding`** powering **Samadhan Setu** (`2,132` reference civic complaints across `14` municipal departments and `26` language/script tags covering all 22 scheduled Indian languages, English, Hinglish, and Banglish).

Reproducible benchmark artifacts in this repository:
- Offline corpus & eval scripts: `backend/pipeline/evaluate.py`, `backend/pipeline/benchmark_matryoshka.py`
- Curated multi-script & out-of-scope test suite: [`evaluation/test_queries.json`](./test_queries.json)
- Raw live `POST /api/analyze` JSON outputs: [`evaluation/product_outputs.json`](./product_outputs.json)

---

## 1. TF-IDF Keyword Baseline vs. BharatGen Param 2 Embedding

Evaluated on `68` unseen citizen grievances (`data/eval_queries.csv`) spanning `12` Indic and code-mixed language tags against the `14` L2-normalized department centroids built from `2,132` indexed complaints (`backend/store/embeddings.npy`).

| Metric | TF-IDF Baseline | Param 2 Embedding | Gain |
| :--- | :---: | :---: | :---: |
| **Top-1 Department Routing Accuracy** | 51.47% | **89.71%** | **+38.24 pp** |
| **Macro-F1 Score (14 Departments)** | 40.41% | **89.05%** | **+48.64 pp** |
| **Cross-Lingual Duplicate Recall@3** | — | **95.59%** | — |
| **Top-3 Neighbor Precision@3** | — | **87.75%** | — |
| **Unseen Indic & Banglish Subset Accuracy (n=12)** | 33.33% | **83.33%** | **+50.00 pp** |
| **Non-`en_hinglish` Aggregate Accuracy (n=38)** | 42.11% | **92.11%** | **+50.00 pp** |

### Per-Language Accuracy Breakdown (`n = 68`)

| Language / Script | Sample Count | TF-IDF Top-1 | Param 2 Top-1 | Cross-Lingual Recall@3 | Gain |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `en_hinglish` (English / Hinglish) | 30 | 63.33% | **86.67%** | 90.00% | +23.3 pp |
| `hi_mixed` (Hindi / Devanagari + mixed) | 26 | 46.15% | **96.15%** | 100.00% | +50.0 pp |
| `bn` (Bengali) | 3 | 33.33% | **100.00%** | 100.00% | +66.7 pp |
| `banglish` (Banglish Romanized) | 1 | 100.00% | **100.00%** | 100.00% | +0.0 pp |
| `ta` (Tamil) | 1 | 100.00% | **100.00%** | 100.00% | +0.0 pp |
| `te` (Telugu) | 1 | 100.00% | **100.00%** | 100.00% | +0.0 pp |
| `gu` (Gujarati) | 1 | 0.00% | **100.00%** | 100.00% | +100.0 pp |
| `kn` (Kannada) | 1 | 0.00% | **100.00%** | 100.00% | +100.0 pp |
| `pa` (Punjabi) | 1 | 0.00% | **100.00%** | 100.00% | +100.0 pp |
| `ur` (Urdu) | 1 | 0.00% | **100.00%** | 100.00% | +100.0 pp |
| `ml` (Malayalam) | 1 | 0.00% | 0.00% | 100.00% | +0.0 pp |
| `or` (Odia) | 1 | 0.00% | 0.00% | 100.00% | +0.0 pp |

**Why Param 2 wins**: Lexical TF-IDF fails completely (`0.00%`) across low-resource Indic scripts (`gu`, `kn`, `pa`, `ur`, `ml`, `or`) when query vocabulary does not overlap exact tokens in the indexed corpus. Param 2 Embedding achieves **95.59% Cross-Lingual Recall@3 overall** and **100.00% Recall@3 across every non-`en_hinglish` Indian language tested**, bridging regional scripts directly to equivalent civic complaints in the shared 2048-d embedding space.

---

## 2. Matryoshka Dimension Scaling (Storage vs. Accuracy)

Evaluated offline via `backend/pipeline/benchmark_matryoshka.py` on a stratified 80/20 split (`1,705` centroid training vectors / `427` held-out test queries) by truncating the first `N` dimensions of `backend/store/embeddings.npy` (`float32`) and re-normalizing.

| Dimension | Memory Size (MB) | Compression Ratio | Top-1 Accuracy | Macro-F1 | Cross-Lingual Recall@3 |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **2048d (Full)** | 16.66 MB | 1.0x | 97.66% | 97.64% | 100.00% |
| **1024d** | 8.33 MB | 2.0x | 97.19% | 97.16% | 100.00% |
| **512d** | 4.16 MB | 4.0x | 97.66% | 97.67% | 100.00% |
| **256d** | 2.08 MB | 8.0x | 96.25% | 96.28% | 100.00% |

**Engineering Takeaway**: Truncating BharatGen Param 2 embeddings by **4x** (2048d -> 512d) cuts RAM usage from `16.66 MB` to `4.16 MB` with **0.00 pp loss** in Top-1 routing accuracy (`97.66%`), **+0.03 pp** Macro-F1 (`97.67%`), and **100.00%** Cross-Lingual Recall@3. Even at **8x compression** (`256d`, `2.08 MB`), Top-1 accuracy stays at `96.25%`, enabling municipal edge deployments on constrained RAM without re-indexing.

---

## 3. Asymmetric Instruction Calibration (`param2-embedding`)

Samadhan Setu keeps stored document vectors (`backend/store/embeddings.npy`, department centroids, sub-issue anchors, hazard anchors, and non-civic guardrail anchors) **unconditioned** (`instruction=None`), while conditioning live citizen search queries in `backend/main.py`.

We tested three query-conditioning regimes against our unconditioned store using a live Bengali electrical emergency query (`"হাওড়া শিবপুর বাজারে রাস্তার পাশে হাই ভোল্টেজ ইলেকট্রিক তার বিপজ্জনকভাবে ঝুলছে"`) and a personal out-of-scope query (`"My phone screen broke and my girlfriend is angry"`):

| Query `instruction` Mode | Civic `Electricity` Score | Civic Personal Score | Civic Hazard Score | Max Twin Score | Personal Query Dept / Personal Score | Calibration Outcome |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **No instruction** (`None`) | 0.8037 | 0.5962 | 0.8557 | 0.8218 | `0.6057` / `0.8461` | Works cleanly with unconditioned documents (`+0.2075` civic margin). |
| **Classification prompt** (`"Classify this Indian municipal grievance into the responsible civic department."`) | 0.6031 | — | 0.5792 | — | — | Misaligned with unconditioned store: cosine scores drop below `0.62` out-of-scope and `0.72` critical hazard thresholds. |
| **Retrieval instruction (`PARAM_SEARCH_INSTRUCTION`)**: `"Retrieve semantically matching Indian municipal civic complaints across languages."` | **0.7866** | **0.5287** | **0.8114** | **0.8099** | `0.6248` / **`0.7608`** | Preserves calibrated routing, widens civic-vs-personal margin (`+0.2579`), enforces personal guardrail (`0.7608 > 0.6248`), and retrieves cross-lingual twins. |

**Key Design Rule**: When indexing new live citizen complaints (`req.submit == True` in `backend/main.py`), Samadhan Setu explicitly calls `get_query_embedding(req.text, instruction=None)` so newly stored vectors match the unconditioned geometry of `embeddings.npy`, while query-time analysis uses `PARAM_SEARCH_INSTRUCTION` (with automatic HTTP `400`/`422` fallback to unconditioned queries if an upstream gateway strips `instruction`).

---

## 4. End-to-End Product Suite Verification (`14` Curated Queries)

All 14 queries in [`evaluation/test_queries.json`](./test_queries.json) were executed against the FastAPI `POST /api/analyze` pipeline (`submit: false`, live `param2-embedding`, `used_demo_cache: false`) and recorded verbatim in [`evaluation/product_outputs.json`](./product_outputs.json).

**Result**: **14 / 14 (100.00%)** exact match across department routing and out-of-scope guardrail blocking:

| ID | Language | Expected Outcome | Routed Department (`Score`) | Sub-Issue | Priority (`Hazard`) | Personal Score | Top Retrieved Twin (`Lang · Sim`) |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `Q01` | Bengali | Electricity (Pair A) | Electricity (`0.7866`) | `ELEC-01` | CRITICAL (`0.8114`) | `0.5288` | `JV-20261216-0001` (`bn · 86.01%`) |
| `Q02` | English | Electricity (Pair A) | Electricity (`0.7861`) | `ELEC-01` | CRITICAL (`0.8083`) | `0.5245` | `JV-20261216-0001` (`bn · 81.70%`) |
| `Q03` | Hindi | Water Supply (Pair B) | Water Supply (`0.7943`) | `WATR-02` | HIGH (`0.6986`) | `0.5088` | `JV-20261216-0004` (`mr · 81.30%`) |
| `Q04` | Hinglish | Water Supply (Pair B) | Water Supply (`0.8255`) | `WATR-02` | HIGH (`0.6801`) | `0.5206` | `GRV100210` (`hi_mixed · 81.55%`) |
| `Q05` | Tamil | Roads & Infrastructure | Roads & Infrastructure (`0.8028`) | `ROAD-01` | CRITICAL (`0.7234`) | `0.4512` | `GRV_22L_003` (`ta · 79.50%`) |
| `Q06` | Marathi | Sanitation & Garbage | Sanitation & Garbage (`0.8111`) | `SANI-01` | HIGH (`0.6316`) | `0.5346` | `GRV100601` (`en_hinglish · 79.03%`) |
| `Q07` | Telugu | Police & Law and Order | Police & Law and Order (`0.7860`) | `POLC-02` | ROUTINE (`0.6135`) | `0.4939` | `GRV101320` (`en_hinglish · 74.04%`) |
| `Q08` | Gujarati | Ration & Public Distribution System | Ration & Public Distribution System (`0.8064`) | `PDS-04` | ROUTINE (`0.5407`) | `0.5213` | `GRV102067` (`hi_mixed · 79.29%`) |
| `Q09` | Banglish | Sanitation & Garbage | Sanitation & Garbage (`0.7992`) | `SANI-02` | HIGH (`0.6817`) | `0.5498` | `GRV100609` (`en_hinglish · 78.69%`) |
| `Q10` | English | Healthcare & Hospitals | Healthcare & Hospitals (`0.7695`) | `HLTH-01` | CRITICAL (`0.7330`) | `0.4815` | `JV-20261216-0007` (`te · 79.63%`) |
| `Q11` | Hindi | Education & Schools | Education & Schools (`0.8049`) | `EDUC-01` | ROUTINE (`0.5233`) | `0.4844` | `GRV101831` (`hi_mixed · 83.47%`) |
| `Q12` | Bengali | Roads & Infrastructure | Roads & Infrastructure (`0.7352`) | `ROAD-04` | HIGH (`0.6529`) | `0.4354` | `JV-20261216-0016` (`or · 80.16%`) |
| `Q13` | English | Out-of-Scope Guardrail | General Helpdesk (Manual Triage) (`0.6269`) | — | ROUTINE (`0.5222`) | **`0.7557`** | Blocked (`personal > dept`) |
| `Q14` | Hinglish | Out-of-Scope Guardrail | General Helpdesk (Manual Triage) (`0.6142`) | — | ROUTINE (`0.4818`) | **`0.7203`** | Blocked (`< 0.62` & `personal > dept`) |

Highlights observed in cross-lingual retrieval:
- `Q02` (English electric wire query) retrieved `JV-20261216-0001` (**Bengali**, `81.70%`) as its #1 twin, matching the same twin retrieved by `Q01` (**Bengali**, `86.01%`).
- `Q03` (Hindi burst pipeline) retrieved `JV-20261216-0004` (**Marathi**, `81.30%`).
- `Q10` (English hospital negligence) retrieved `JV-20261216-0007` (**Telugu**, `79.63%`).
- `Q12` (Bengali street flooding) retrieved `JV-20261216-0016` (**Odia**, `80.16%`).
