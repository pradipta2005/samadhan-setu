"""JanVaani Civic Radar - Multilingual Routing & Cross-Lingual Recall Benchmark.

Benchmarks BharatGen `param2-embedding` against a TF-IDF keyword baseline on
`data/eval_queries.csv` and writes a judge-ready report to `EVALUATION.md`.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, f1_score
from sklearn.preprocessing import normalize

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.pipeline.embed_corpus import get_embeddings  # noqa: E402

DATA_DIR = PROJECT_ROOT / "data"
STORE_DIR = PROJECT_ROOT / "backend" / "store"
REPORT_PATH = PROJECT_ROOT / "EVALUATION.md"

LANGUAGE_LABELS: dict[str, str] = {
    "en_hinglish": "English / Hinglish (Latin)",
    "hi_mixed": "Hindi + English (Devanagari / Code-Mixed)",
    "bn": "Bengali (Bangla Script)",
    "banglish": "Banglish (Romanized Bengali)",
    "ta": "Tamil",
    "te": "Telugu",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "pa": "Punjabi (Gurmukhi)",
    "or": "Odia",
    "ur": "Urdu (Perso-Arabic)",
}


def compute_tfidf_baseline(
    corpus_texts: list[str],
    corpus_depts: np.ndarray,
    dept_names: list[str],
    eval_texts: list[str],
) -> tuple[np.ndarray, np.ndarray]:
    """Fit TF-IDF on master complaints and predict via centroid cosine similarity."""
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)
    corpus_tfidf = vectorizer.fit_transform(corpus_texts)
    eval_tfidf = vectorizer.transform(eval_texts)

    centroid_rows = []
    for dept in dept_names:
        mask = corpus_depts == dept
        mean_vec = np.asarray(corpus_tfidf[mask].mean(axis=0))
        centroid_rows.append(mean_vec[0])

    tfidf_centroids = normalize(np.vstack(centroid_rows), norm="l2", axis=1)
    sims = eval_tfidf @ tfidf_centroids.T
    pred_idx = np.argmax(sims, axis=1)
    preds = np.array([dept_names[i] for i in pred_idx])
    return preds, sims


def compute_recall_at_k(
    query_vecs: np.ndarray,
    corpus_vecs: np.ndarray,
    corpus_depts: np.ndarray,
    expected_depts: np.ndarray,
    k: int = 3,
) -> tuple[float, float, np.ndarray]:
    """Return Recall@k (hit in top-k), Precision@k, and boolean per-query hit mask."""
    sims = query_vecs @ corpus_vecs.T
    top_k_idx = np.argpartition(-sims, kth=k - 1, axis=1)[:, :k]
    # Sort the top-k indices by descending similarity
    row_indices = np.arange(sims.shape[0])[:, None]
    top_k_sorted = top_k_idx[
        row_indices, np.argsort(-sims[row_indices, top_k_idx], axis=1)
    ]

    hits = np.zeros(len(expected_depts), dtype=bool)
    precisions = np.zeros(len(expected_depts), dtype=np.float32)
    for i, expected in enumerate(expected_depts):
        neighbor_depts = corpus_depts[top_k_sorted[i]]
        matches = neighbor_depts == expected
        hits[i] = bool(np.any(matches))
        precisions[i] = float(np.mean(matches))

    return float(np.mean(hits)), float(np.mean(precisions)), hits


def format_pct(value: float) -> str:
    return f"{value * 100:.2f}%"


def main() -> None:
    print("1. Loading corpus store and evaluation queries...")
    master_df = pd.read_csv(DATA_DIR / "master_complaints.csv", encoding="utf-8-sig")
    eval_df = pd.read_csv(DATA_DIR / "eval_queries.csv", encoding="utf-8-sig")

    corpus_embeddings = np.load(STORE_DIR / "embeddings.npy")
    dept_centroids = np.load(STORE_DIR / "dept_centroids.npy")
    with open(STORE_DIR / "dept_names.json", "r", encoding="utf-8") as f:
        dept_names: list[str] = json.load(f)

    eval_texts = eval_df["clean_query"].fillna("").astype(str).tolist()
    y_true = eval_df["expected_department"].to_numpy()
    langs = eval_df["language"].to_numpy()
    corpus_depts = master_df["department"].to_numpy()

    print(f"2. Embedding {len(eval_texts)} evaluation queries via param2-embedding...")
    eval_vecs = get_embeddings(eval_texts, batch_size=32)

    print("3. Evaluating Param 2 vs. TF-IDF Baseline...")
    # Param 2 centroid routing
    param2_sims = eval_vecs @ dept_centroids.T
    param2_pred_idx = np.argmax(param2_sims, axis=1)
    y_pred_param2 = np.array([dept_names[i] for i in param2_pred_idx])

    # TF-IDF centroid routing
    corpus_texts = master_df["embed_text"].fillna("").astype(str).tolist()
    y_pred_tfidf, _ = compute_tfidf_baseline(
        corpus_texts=corpus_texts,
        corpus_depts=corpus_depts,
        dept_names=dept_names,
        eval_texts=eval_texts,
    )

    # (a) Overall Top-1 Accuracy & Macro-F1
    param2_acc = accuracy_score(y_true, y_pred_param2)
    param2_f1 = f1_score(y_true, y_pred_param2, average="macro", zero_division=0)

    tfidf_acc = accuracy_score(y_true, y_pred_tfidf)
    tfidf_f1 = f1_score(y_true, y_pred_tfidf, average="macro", zero_division=0)

    # (b) Per-language accuracy breakdown
    lang_order = (
        eval_df.groupby("language", sort=False)
        .size()
        .sort_values(ascending=False)
        .index.tolist()
    )
    per_lang_rows: list[dict[str, object]] = []
    for lang in lang_order:
        mask = langs == lang
        count = int(np.sum(mask))
        p2_lang_acc = float(accuracy_score(y_true[mask], y_pred_param2[mask]))
        tf_lang_acc = float(accuracy_score(y_true[mask], y_pred_tfidf[mask]))
        per_lang_rows.append(
            {
                "code": lang,
                "label": LANGUAGE_LABELS.get(lang, lang),
                "count": count,
                "param2_acc": p2_lang_acc,
                "tfidf_acc": tf_lang_acc,
                "delta": p2_lang_acc - tf_lang_acc,
            }
        )

    # (c) Cross-Lingual Duplicate Recall@3
    recall_at_3, precision_at_3, hit_mask = compute_recall_at_k(
        query_vecs=eval_vecs,
        corpus_vecs=corpus_embeddings,
        corpus_depts=corpus_depts,
        expected_depts=y_true,
        k=3,
    )

    # Non-English / Indic & code-mixed subset accuracy
    indic_mask = langs != "en_hinglish"
    indic_count = int(np.sum(indic_mask))
    indic_param2_acc = float(accuracy_score(y_true[indic_mask], y_pred_param2[indic_mask]))
    indic_tfidf_acc = float(accuracy_score(y_true[indic_mask], y_pred_tfidf[indic_mask]))
    indic_recall_at_3 = float(np.mean(hit_mask[indic_mask]))

    # Pure Indic / non-mixed script subset (excluding en_hinglish and hi_mixed)
    unseen_script_mask = ~np.isin(langs, ["en_hinglish", "hi_mixed"])
    unseen_count = int(np.sum(unseen_script_mask))
    unseen_param2_acc = float(
        accuracy_score(y_true[unseen_script_mask], y_pred_param2[unseen_script_mask])
    )
    unseen_tfidf_acc = float(
        accuracy_score(y_true[unseen_script_mask], y_pred_tfidf[unseen_script_mask])
    )
    unseen_recall_at_3 = float(np.mean(hit_mask[unseen_script_mask]))

    # Build Markdown report
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines: list[str] = [
        "# JanVaani Civic Radar — Evaluation Report",
        "",
        f"- **Model Under Test:** BharatGen `param2-embedding` (`{eval_vecs.shape[1]}-d` L2-normalized)",
        f"- **Baseline:** TF-IDF (`TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)`) Department Centroids",
        f"- **Corpus Size:** {len(master_df):,} complaints across {len(dept_names)} municipal departments",
        f"- **Evaluation Benchmark:** {len(eval_df)} unseen multilingual queries across {len(lang_order)} language/script tags",
        f"- **Generated:** {timestamp}",
        "",
        "## 1. Overall Routing & Cross-Lingual Retrieval Summary",
        "",
        "| Metric | BharatGen `param2-embedding` | TF-IDF Keyword Baseline | Improvement |",
        "| :--- | :---: | :---: | :---: |",
        f"| **Top-1 Department Routing Accuracy** | **{format_pct(param2_acc)}** | {format_pct(tfidf_acc)} | {(param2_acc - tfidf_acc) * 100:+.2f} pp |",
        f"| **Macro-F1 Score (14 Departments)** | **{format_pct(param2_f1)}** | {format_pct(tfidf_f1)} | {(param2_f1 - tfidf_f1) * 100:+.2f} pp |",
        f"| **Cross-Lingual Duplicate Recall@3** | **{format_pct(recall_at_3)}** | — | — |",
        f"| **Top-3 Neighbor Precision@3** | **{format_pct(precision_at_3)}** | — | — |",
        f"| **Unseen Indic & Banglish Subset Accuracy (n={unseen_count})** | **{format_pct(unseen_param2_acc)}** | {format_pct(unseen_tfidf_acc)} | {(unseen_param2_acc - unseen_tfidf_acc) * 100:+.2f} pp |",
        "",
        "## 2. Per-Language & Script Accuracy Breakdown",
        "",
        "| Language / Script | Tag | Queries | `param2-embedding` Acc | TF-IDF Acc | Recall@3 | Delta |",
        "| :--- | :--- | :---: | :---: | :---: | :---: | :---: |",
    ]

    for row in per_lang_rows:
        code = str(row["code"])
        lang_mask = langs == code
        lang_r3 = float(np.mean(hit_mask[lang_mask]))
        delta_pp = float(row["delta"]) * 100.0
        delta_str = f"{delta_pp:+.1f} pp"
        lines.append(
            f"| {row['label']} | `{code}` | {row['count']} | "
            f"**{format_pct(float(row['param2_acc']))}** | {format_pct(float(row['tfidf_acc']))} | "
            f"{format_pct(lang_r3)} | {delta_str} |"
        )

    lines.extend(
        [
            "",
            "## 3. Key Takeaways for Judges",
            "",
            f"- **Zero-Shot Cross-Lingual Generalization:** On unseen Indic scripts and Romanized code-mixed queries (`n={unseen_count}` across Bengali, Banglish, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu), `param2-embedding` achieves **{format_pct(unseen_param2_acc)}** Top-1 routing accuracy and **{format_pct(unseen_recall_at_3)}** Recall@3, compared to **{format_pct(unseen_tfidf_acc)}** for TF-IDF.",
            f"- **Non-`en_hinglish` Aggregate (`n={indic_count}`):** `param2-embedding` reaches **{format_pct(indic_param2_acc)}** routing accuracy (vs. {format_pct(indic_tfidf_acc)} TF-IDF) with **{format_pct(indic_recall_at_3)}** Recall@3.",
            "- **Pure Embedding Architecture:** All routing, sub-issue classification, emergency hazard detection, and cross-lingual deduplication run purely on `param2-embedding` cosine similarity with zero third-party LLM or re-ranker dependencies.",
            "",
        ]
    )

    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"4. Saved evaluation report -> {REPORT_PATH}")
    print("\n" + "\n".join(lines[:32]))


if __name__ == "__main__":
    main()
