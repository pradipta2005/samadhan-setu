"""JanVaani Civic Radar - Corpus & Taxonomy Embedding Pipeline.

Uses strictly BharatGen's `param2-embedding` HTTP API via `httpx` to embed:
1. Master multilingual civic complaints (`data/master_complaints.csv`)
2. 14 Department centroids
3. 56 Sub-Issue semantic anchors (`data/sub_issues_and_hazards.json`)
4. 15 Emergency hazard anchors
5. 8 Multilingual demo sample chips (offline resilience cache)
6. 2D coordinates (`umap_x`, `umap_y`) saved with metadata to Parquet
"""

from __future__ import annotations

import json
import os
import random
import time
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sklearn.decomposition import PCA

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
STORE_DIR = PROJECT_ROOT / "backend" / "store"

PARAM_API_URL = "https://api-3cf4b59f.bharatgen.com/v1/embeddings"
PARAM_MODEL = "param2-embedding"

DEMO_SAMPLES: list[dict[str, Any]] = [
    {
        "id": "DEMO_BN",
        "label": "Bengali (Road Hazard)",
        "language": "bn",
        "script": "Bengali",
        "query_text": "Ward 12 বাজারের কাছে রাস্তার ডিভাইডার ভাঙা এবং বিশাল গর্ত, প্রতিদিন দুর্ঘটনা ঘটছে।",
        "expected_department": "Roads & Infrastructure",
        "is_spam": False,
    },
    {
        "id": "DEMO_HI",
        "label": "Hindi (Live Wire Emergency)",
        "language": "hi",
        "script": "Devanagari",
        "query_text": "Ward 15 स्टेशन रोड पर बिजली का नंगा हाई वोल्टेज तार नीचे लटक रहा है, करंट लगने का खतरा है।",
        "expected_department": "Electricity",
        "is_spam": False,
    },
    {
        "id": "DEMO_TA",
        "label": "Tamil (Road Pothole)",
        "language": "ta",
        "script": "Tamil",
        "query_text": "வார்டு 12 சந்தை அருகே சாலை தடுப்பு உடைந்து பெரிய பள்ளம் உள்ளது, தினமும் விபத்து நடக்கிறது.",
        "expected_department": "Roads & Infrastructure",
        "is_spam": False,
    },
    {
        "id": "DEMO_MR",
        "label": "Marathi (Contaminated Water)",
        "language": "mr",
        "script": "Devanagari",
        "query_text": "प्रभाग ०७ मध्ये गेल्या आठवड्यापासून नळाला गढूळ आणि दुर्गंधीयुक्त सीवरचे पाणी येत आहे.",
        "expected_department": "Water Supply",
        "is_spam": False,
    },
    {
        "id": "DEMO_HINGLISH",
        "label": "Hinglish (Hospital Emergency)",
        "language": "hinglish",
        "script": "Latin (Code-Mixed)",
        "query_text": "Sarkari hospital Model Town ke emergency ward mein doctor 3 din se nahi aa rahe, patient ki halat serious hai.",
        "expected_department": "Healthcare & Hospitals",
        "is_spam": False,
    },
    {
        "id": "DEMO_BANGLISH",
        "label": "Banglish (Road Divider)",
        "language": "banglish",
        "script": "Latin (Code-Mixed)",
        "query_text": "Ward 12 bazar er kache road divider 3 din dhore bhanga, bike accident hocche.",
        "expected_department": "Roads & Infrastructure",
        "is_spam": False,
    },
    {
        "id": "DEMO_EN",
        "label": "English (Ration & PDS)",
        "language": "en",
        "script": "Latin",
        "query_text": "Fair price shop dealer in Ward 04 is under-weighing wheat and rice and charging extra money.",
        "expected_department": "Ration & Public Distribution System",
        "is_spam": False,
    },
    {
        "id": "DEMO_SPAM",
        "label": "Out-of-Scope Spam",
        "language": "en",
        "script": "Latin",
        "query_text": "India won the cricket match yesterday",
        "expected_department": None,
        "is_spam": True,
    },
]


def l2_normalize(vectors: np.ndarray) -> np.ndarray:
    """L2-normalize a 1D or 2D array along the last axis in float32."""
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.size == 0:
        return arr
    norms = np.linalg.norm(arr, axis=-1, keepdims=True)
    norms = np.where(norms == 0.0, 1.0, norms)
    return (arr / norms).astype(np.float32)


def _embed_batch_with_retry(
    client: httpx.Client,
    headers: dict[str, str],
    batch: list[str],
    max_retries: int = 5,
    base_delay: float = 1.5,
) -> list[list[float]]:
    """Call BharatGen param2-embedding for a single batch with exponential backoff."""
    payload = {"model": PARAM_MODEL, "input": batch}
    last_error: Exception | None = None

    for attempt in range(max_retries):
        try:
            response = client.post(PARAM_API_URL, headers=headers, json=payload)
            if response.status_code == 200:
                body = response.json()
                data = body.get("data")
                if not isinstance(data, list) or len(data) != len(batch):
                    raise ValueError(
                        f"Unexpected embedding count: expected {len(batch)}, got {len(data) if isinstance(data, list) else 'invalid'}"
                    )
                ordered = sorted(data, key=lambda item: item.get("index", 0))
                return [item["embedding"] for item in ordered]

            if response.status_code in (429, 500, 502, 503, 504):
                retry_after = response.headers.get("Retry-After")
                if retry_after is not None:
                    try:
                        sleep_s = float(retry_after)
                    except ValueError:
                        sleep_s = base_delay * (2**attempt)
                else:
                    sleep_s = base_delay * (2**attempt) + random.uniform(0.0, 0.5)
                last_error = RuntimeError(
                    f"HTTP {response.status_code}: {response.text[:300]}"
                )
                print(
                    f"  [retry {attempt + 1}/{max_retries}] HTTP {response.status_code}, sleeping {sleep_s:.2f}s..."
                )
                time.sleep(sleep_s)
                continue

            raise RuntimeError(
                f"Param2 API error HTTP {response.status_code}: {response.text[:400]}"
            )
        except (httpx.TimeoutException, httpx.TransportError, ValueError) as exc:
            last_error = exc
            sleep_s = base_delay * (2**attempt) + random.uniform(0.0, 0.5)
            print(
                f"  [retry {attempt + 1}/{max_retries}] {type(exc).__name__}: {exc}, sleeping {sleep_s:.2f}s..."
            )
            time.sleep(sleep_s)

    raise RuntimeError(f"Failed to embed batch after {max_retries} attempts: {last_error}")


def get_embeddings(texts: list[str], batch_size: int = 32) -> np.ndarray:
    """Embed texts via BharatGen `param2-embedding` and return L2-normalized float32 array."""
    load_dotenv(PROJECT_ROOT / ".env")
    api_key = os.getenv("PARAM_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "PARAM_API_KEY not found. Set PARAM_API_KEY in .env before running."
        )

    if not texts:
        return np.empty((0, 0), dtype=np.float32)

    cleaned_texts = [
        str(t).strip() if t is not None and str(t).strip() else " " for t in texts
    ]
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    all_vectors: list[list[float]] = []
    total = len(cleaned_texts)
    total_batches = (total + batch_size - 1) // batch_size

    with httpx.Client(timeout=60.0) as client:
        for batch_idx, start in enumerate(range(0, total, batch_size), start=1):
            batch = cleaned_texts[start : start + batch_size]
            batch_vecs = _embed_batch_with_retry(client, headers, batch)
            all_vectors.extend(batch_vecs)
            if batch_idx == 1 or batch_idx % 10 == 0 or batch_idx == total_batches:
                print(
                    f"  Embedded batch {batch_idx}/{total_batches} ({min(start + batch_size, total)}/{total} texts)"
                )

    return l2_normalize(np.asarray(all_vectors, dtype=np.float32))


def compute_2d_coordinates(embeddings: np.ndarray) -> tuple[np.ndarray, str]:
    """Compute 2D coordinates with UMAP (cosine) and automatic PCA fallback."""
    try:
        import umap  # type: ignore

        reducer = umap.UMAP(
            n_components=2,
            n_neighbors=15,
            min_dist=0.1,
            metric="cosine",
            random_state=42,
        )
        coords = reducer.fit_transform(embeddings).astype(np.float32)
        return coords, "UMAP"
    except Exception as exc:
        print(
            f"  [fallback] umap-learn unavailable ({type(exc).__name__}: {exc}); using sklearn PCA(n_components=2)."
        )
        coords = PCA(n_components=2, random_state=42).fit_transform(embeddings).astype(
            np.float32
        )
        return coords, "PCA"


def main() -> None:
    STORE_DIR.mkdir(parents=True, exist_ok=True)

    print("1. Loading master complaints & taxonomy...")
    complaints_df = pd.read_csv(DATA_DIR / "master_complaints.csv", encoding="utf-8-sig")
    with open(DATA_DIR / "sub_issues_and_hazards.json", "r", encoding="utf-8") as f:
        taxonomy = json.load(f)

    embed_texts = complaints_df["embed_text"].fillna("").astype(str).tolist()
    print(f"2. Embedding {len(embed_texts)} master complaints via {PARAM_MODEL}...")
    embeddings = get_embeddings(embed_texts, batch_size=32)
    np.save(STORE_DIR / "embeddings.npy", embeddings)
    print(f"   Saved embeddings.npy -> shape={embeddings.shape}, dtype={embeddings.dtype}")

    print("3. Computing 14 department centroids...")
    dept_names = list(taxonomy["departments"].keys())
    dept_series = complaints_df["department"].to_numpy()
    centroids = []
    for dept in dept_names:
        mask = dept_series == dept
        if not np.any(mask):
            raise ValueError(f"No complaints found for department: {dept}")
        mean_vec = embeddings[mask].mean(axis=0, keepdims=True)
        centroids.append(l2_normalize(mean_vec)[0])
    dept_centroids = np.vstack(centroids).astype(np.float32)
    np.save(STORE_DIR / "dept_centroids.npy", dept_centroids)
    with open(STORE_DIR / "dept_names.json", "w", encoding="utf-8") as f:
        json.dump(dept_names, f, ensure_ascii=False, indent=2)
    print(f"   Saved dept_centroids.npy -> shape={dept_centroids.shape}")

    print("4. Embedding 56 sub-issue semantic anchors...")
    sub_issues_meta: list[dict[str, str]] = []
    sub_issue_texts: list[str] = []
    for dept_name, dept_info in taxonomy["departments"].items():
        dept_code = dept_info["code"]
        for item in dept_info["sub_issues"]:
            sub_issues_meta.append(
                {
                    "id": item["id"],
                    "title": item["title"],
                    "sla": item["sla"],
                    "semantic_anchor": item["semantic_anchor"],
                    "department": dept_name,
                    "dept_code": dept_code,
                }
            )
            sub_issue_texts.append(item["semantic_anchor"])

    sub_issue_vecs = get_embeddings(sub_issue_texts, batch_size=32)
    np.save(STORE_DIR / "sub_issue_vecs.npy", sub_issue_vecs)
    with open(STORE_DIR / "sub_issues_meta.json", "w", encoding="utf-8") as f:
        json.dump(sub_issues_meta, f, ensure_ascii=False, indent=2)
    print(f"   Saved sub_issue_vecs.npy -> shape={sub_issue_vecs.shape}")

    print("5. Embedding 15 emergency hazard anchors...")
    hazard_anchors: list[str] = taxonomy["emergency_hazard_anchors"]
    hazard_vecs = get_embeddings(hazard_anchors, batch_size=32)
    np.save(STORE_DIR / "hazard_vecs.npy", hazard_vecs)
    print(f"   Saved hazard_vecs.npy -> shape={hazard_vecs.shape}")

    print("6. Pre-embedding 8 multilingual demo sample chips...")
    demo_texts = [sample["query_text"] for sample in DEMO_SAMPLES]
    demo_vecs = get_embeddings(demo_texts, batch_size=32)
    np.save(STORE_DIR / "demo_cache.npy", demo_vecs)
    with open(STORE_DIR / "demo_cache_meta.json", "w", encoding="utf-8") as f:
        json.dump(DEMO_SAMPLES, f, ensure_ascii=False, indent=2)
    print(f"   Saved demo_cache.npy -> shape={demo_vecs.shape}")

    print("7. Computing 2D coordinates (UMAP / PCA fallback) & saving metadata.parquet...")
    coords, method = compute_2d_coordinates(embeddings)
    metadata_df = complaints_df.copy()
    metadata_df["umap_x"] = coords[:, 0]
    metadata_df["umap_y"] = coords[:, 1]
    metadata_df.to_parquet(STORE_DIR / "metadata.parquet", index=False)
    print(
        f"   Saved metadata.parquet ({len(metadata_df)} rows, projection={method})"
    )
    print("Corpus embedding pipeline completed successfully.")


if __name__ == "__main__":
    main()
