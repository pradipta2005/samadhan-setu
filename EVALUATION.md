# JanVaani Civic Radar — Evaluation Report

- **Model Under Test:** BharatGen `param2-embedding` (`2048-d` L2-normalized)
- **Baseline:** TF-IDF (`TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)`) Department Centroids
- **Corpus Size:** 2,132 complaints across 14 municipal departments
- **Evaluation Benchmark:** 68 unseen multilingual queries across 12 language/script tags
- **Generated:** 2026-12-16 14:57 UTC

## 1. Overall Routing & Cross-Lingual Retrieval Summary

| Metric | BharatGen `param2-embedding` | TF-IDF Keyword Baseline | Improvement |
| :--- | :---: | :---: | :---: |
| **Top-1 Department Routing Accuracy** | **89.71%** | 51.47% | +38.24 pp |
| **Macro-F1 Score (14 Departments)** | **89.05%** | 40.41% | +48.64 pp |
| **Cross-Lingual Duplicate Recall@3** | **95.59%** | — | — |
| **Top-3 Neighbor Precision@3** | **87.75%** | — | — |
| **Unseen Indic & Banglish Subset Accuracy (n=12)** | **83.33%** | 33.33% | +50.00 pp |

## 2. Per-Language & Script Accuracy Breakdown

| Language / Script | Tag | Queries | `param2-embedding` Acc | TF-IDF Acc | Recall@3 | Delta |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| English / Hinglish (Latin) | `en_hinglish` | 30 | **86.67%** | 63.33% | 90.00% | +23.3 pp |
| Hindi + English (Devanagari / Code-Mixed) | `hi_mixed` | 26 | **96.15%** | 46.15% | 100.00% | +50.0 pp |
| Bengali (Bangla Script) | `bn` | 3 | **100.00%** | 33.33% | 100.00% | +66.7 pp |
| Banglish (Romanized Bengali) | `banglish` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Tamil | `ta` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Telugu | `te` | 1 | **100.00%** | 100.00% | 100.00% | +0.0 pp |
| Gujarati | `gu` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Kannada | `kn` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Malayalam | `ml` | 1 | **0.00%** | 0.00% | 100.00% | +0.0 pp |
| Punjabi (Gurmukhi) | `pa` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |
| Odia | `or` | 1 | **0.00%** | 0.00% | 100.00% | +0.0 pp |
| Urdu (Perso-Arabic) | `ur` | 1 | **100.00%** | 0.00% | 100.00% | +100.0 pp |

## 3. Key Takeaways for Judges

- **Zero-Shot Cross-Lingual Generalization:** On unseen Indic scripts and Romanized code-mixed queries (`n=12` across Bengali, Banglish, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu), `param2-embedding` achieves **83.33%** Top-1 routing accuracy and **100.00%** Recall@3, compared to **33.33%** for TF-IDF.
- **Non-`en_hinglish` Aggregate (`n=38`):** `param2-embedding` reaches **92.11%** routing accuracy (vs. 42.11% TF-IDF) with **100.00%** Recall@3.
- **Pure Embedding Architecture:** All routing, sub-issue classification, emergency hazard detection, and cross-lingual deduplication run purely on `param2-embedding` cosine similarity with zero third-party LLM or re-ranker dependencies.

## Matryoshka Dimension Scaling (Storage vs. Accuracy)

- **Evaluation Protocol:** Offline stratified 80/20 split of `backend/store/embeddings.npy` (1,705 train / 427 held-out test vectors) across 14 departments.

| Dimension | Memory Size (MB) | Compression Ratio | Top-1 Accuracy | Macro-F1 | Cross-Lingual Recall@3 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **2048d** | 16.66 MB | 1.0x | 97.66% | 97.64% | 100.00% |
| **1024d** | 8.33 MB | 2.0x | 97.19% | 97.16% | 100.00% |
| **512d** | 4.16 MB | 4.0x | 97.66% | 97.67% | 100.00% |
| **256d** | 2.08 MB | 8.0x | 96.25% | 96.28% | 100.00% |

Truncating BharatGen `param2-embedding` from 2048d to 512d reduces vector store memory by 4.0x (16.66 MB to 4.16 MB) while retaining 97.66% Top-1 routing accuracy (vs. 97.66% at 2048d) and 100.00% Cross-Lingual Recall@3. Even at 256d (8.0x compression, 2.08 MB), the model preserves 96.25% accuracy and 100.00% Recall@3, enabling edge or high-scale municipal deployments with minimal retrieval loss.
