# Samadhan Setu — Evaluation Report

- **Embedding Model:** BharatGen `param2-embedding` (`2048-d`, L2-normalized)
- **Keyword Baseline:** TF-IDF (`TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)`) department centroids
- **Reference Corpus:** 2,132 civic complaints across 14 municipal departments (`data/master_complaints.csv`)

---

## 1. How We Tested

We ran two complementary evaluations:

1. **Offline 68-Query Benchmark (`backend/pipeline/evaluate.py`):** Tests 68 unseen queries from `data/eval_queries.csv` across 12 language tags against 14 department centroids and compares `param2-embedding` directly against a TF-IDF baseline.
2. **End-to-End Product Suite (`evaluation/run_eval.py`):** Runs 18 queries from [`evaluation/test_queries.json`](./evaluation/test_queries.json) across 15 languages/variants through `POST /api/analyze` (`submit=false`), verifies 17 real PIN lookups via `GET /api/pincode/{pin}`, and checks same-PIN cross-lingual clustering (`GET /api/clusters?geo_scope=same_pin`). Raw outputs are saved in [`evaluation/product_outputs.json`](./evaluation/product_outputs.json) and summarized in [`evaluation/accuracy_results.md`](./evaluation/accuracy_results.md).

---

## 2. TF-IDF Baseline vs. BharatGen Param 2 Embedding (`n = 68`)

| Metric | BharatGen `param2-embedding` | TF-IDF Baseline | Gain |
| :--- | :---: | :---: | :---: |
| **Top-1 Department Routing Accuracy** | **89.71%** | 51.47% | +38.24 pp |
| **Macro-F1 Score (14 Departments)** | **89.05%** | 40.41% | +48.64 pp |
| **Cross-Lingual Duplicate Recall@3** | **95.59%** | — | — |
| **Top-3 Neighbor Precision@3** | **87.75%** | — | — |
| **Unseen Indic & Banglish Subset (n=12)** | **83.33%** | 33.33% | +50.00 pp |

### Per-Language Breakdown (`n = 68`)

| Language / Script | Tag | Queries | `param2-embedding` Acc | TF-IDF Acc | Recall@3 | Delta |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| English / Hinglish (Latin) | `en_hinglish` | 30 | **86.67%** | 63.33% | 90.00% | +23.3 pp |
| Hindi + English (Devanagari / Mixed) | `hi_mixed` | 26 | **96.15%** | 46.15% | 100.00% | +50.0 pp |
| Bengali | `bn` | 3 | **100.00%** | 33.33% | 100.00% | +66.7 pp |
| Banglish (Romanized Bengali) | `banglish` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Tamil | `ta` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Telugu | `te` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Gujarati | `gu` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Kannada | `kn` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Malayalam | `ml` | 1 | **0.00%** | 0.00% | 100.00% | +0.0 pp |
| Punjabi (Gurmukhi) | `pa` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Odia | `or` | 1 | **0.00%** | 0.00% | 100.00% | +0.0 pp |
| Urdu (Perso-Arabic) | `ur` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |

Non-`en_hinglish` aggregate (`n = 38`): **92.11%** routing accuracy (vs. **42.11%** TF-IDF) and **100.00%** Recall@3.

---

## 3. Matryoshka Dimension Scaling (`backend/pipeline/benchmark_matryoshka.py`)

Evaluated offline on a stratified 80/20 split of `backend/store/embeddings.npy` (1,705 train / 427 test vectors) across 14 departments with zero API calls.

| Dimension | Memory Size (MB) | Compression Ratio | Top-1 Accuracy | Macro-F1 | Cross-Lingual Recall@3 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **2048d** | 16.66 MB | 1.0x | 97.66% | 97.64% | 100.00% |
| **1024d** | 8.33 MB | 2.0x | 97.19% | 97.16% | 100.00% |
| **512d** | 4.16 MB | 4.0x | 97.66% | 97.67% | 100.00% |
| **256d** | 2.08 MB | 8.0x | 96.25% | 96.28% | 100.00% |

Truncating `param2-embedding` to **512d** cuts vector store RAM by 4x (from `16.66 MB` to `4.16 MB`) with zero drop in Top-1 routing accuracy (`97.66%`) and `100.00%` Recall@3. Even at `256d` (`2.08 MB`, 8x compression), accuracy stays at `96.25%`, which helps if a city deploys the index on low-memory servers.

---

## 4. What We Learned About Asymmetric Instructions

All stored vectors in `backend/store/` (2,132 reference complaints, 14 department centroids, 56 sub-issue anchors, 15 hazard anchors, and 12 non-civic guardrail anchors) are embedded without an instruction (`instruction=None`). When we tested adding a classification prompt (`"Classify this Indian municipal grievance into the responsible civic department."`) on live queries, cosine scores against the unconditioned centroids shifted downward (`0.8037` dropped to `0.6031` for a Bengali electric-wire emergency, and hazard score dropped from `0.8557` to `0.5792`), causing false out-of-scope rejections below `0.62`. Switching live query analysis in `backend/main.py` to `PARAM_SEARCH_INSTRUCTION` (`"Retrieve semantically matching Indian municipal civic complaints across languages."`) kept cosine calibration aligned (`0.7866` civic vs. `0.5287` personal) while preserving cross-lingual twin matching, and newly submitted complaints are indexed with `instruction=None` so they match the stored geometry.

---

## 5. End-to-End Product Suite (`./evaluation/`)

Details: [`evaluation/test_queries.json`](./evaluation/test_queries.json) · [`evaluation/product_outputs.json`](./evaluation/product_outputs.json) · [`evaluation/accuracy_results.md`](./evaluation/accuracy_results.md)

| Check | Passed | Total | Accuracy |
| :--- | :---: | :---: | :---: |
| **Department Top-1 Routing (in-scope)** | 14 | 16 | **87.50%** |
| **Out-of-Scope Guardrail Rejection** | 2 | 2 | **100.00%** |
| **Critical Hazard Escalation (`CRITICAL`)** | 11 | 11 | **100.00%** |
| **Offline PIN Lookup (`pincodes.json`)** | 17 | 17 | **100.00%** |

- Live `GET /api/clusters?threshold=0.80&scope=live&geo_scope=same_pin` returned 2 active same-PIN cross-lingual clusters: `CLU-01` (`PIN 711101` · `Electricity` · `bn` + `banglish`) and `CLU-02` (`PIN 500016` · `Healthcare & Hospitals` · `te` + `en_hinglish`).
- Misses observed: `Q13` (Odia dirty water -> `Sanitation & Garbage` instead of `Water Supply`) and `Q15` (Assamese blocked drain flooding road -> `Water Supply` instead of `Sanitation & Garbage`). Both reflect natural overlap between drainage and water supply terms.

---

## 6. Offline India Post Directory (`backend/store/pincodes.json`)

- **Source (`meta.source`):** `India Post All-India Pincode Directory (data.gov.in)` (compiled offline via `backend/pipeline/build_pincode_store.py`)
- **Totals (`meta`):** `19,300` unique PIN codes across `728` districts and `36` states/UTs (`2.17 MB`).

---

## 7. Honest Limitations

- **Approximate Map Coordinates:** `pincodes.json` stores district and post-office names without GPS coordinates, so map pins are placed at city/district centers with small deterministic offsets for distinct PINs in the same city.
- **Static PIN Snapshot:** Because `api.postalpincode.in` was returning SSL/403 errors upstream, PIN verification uses a static local snapshot rather than a live postal feed.
- **JSON File Persistence:** Live tickets and status updates are written atomically to `backend/store/live_state.json`, which is lightweight for a hackathon demo (20 live records) but would need PostgreSQL for multi-worker production hosting on Render.
- **Related-Topic Overlap:** Water supply and blocked drainage complaints occasionally overlap in Top-1 centroid routing (`Q13`, `Q15` above).
