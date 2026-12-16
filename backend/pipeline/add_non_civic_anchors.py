"""One-time script to embed 12 multilingual non-civic/personal guardrail anchors.

Uses strictly BharatGen `param2-embedding` via `get_embeddings` and writes
L2-normalized float32 vectors to `backend/store/non_civic_vecs.npy`.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.pipeline.embed_corpus import get_embeddings  # noqa: E402

STORE_DIR = PROJECT_ROOT / "backend" / "store"

NON_CIVIC_ANCHORS: list[str] = [
    # Relationship breakup & personal romance
    "My girlfriend is angry with me after our relationship breakup, how do I apologize?",
    "मेरी गर्लफ्रेंड या बॉयफ्रेंड से झगड़ा हो गया है और ब्रेकअप हो रहा है, क्या करूं?",
    # Personal mobile / laptop repair
    "My phone screen broke and my laptop keyboard is not working, where to get it repaired?",
    "Mera mobile phone gir gaya aur screen toot gayi, phone charge nahi ho raha hai.",
    # Movie / cricket / entertainment chat
    "India won the cricket match yesterday, Rohit Sharma and Virat Kohli played brilliantly!",
    "Which new Bollywood or South Indian movie should I watch this weekend on OTT?",
    # Private family argument
    "I had a personal family argument with my cousin at home over property and wedding plans.",
    "বাড়িতে ভাইয়ের সাথে ব্যক্তিগত ঝগড়া হয়েছে, মন খুব খারাপ লাগছে।",
    # Homework / study help
    "Please solve this class 10 quadratic equation math homework and write a short essay for me.",
    "Physics aur chemistry ke board exam notes aur homework solutions chahiye.",
    # Personal diet & fitness advice
    "Suggest a personal weight loss diet plan and gym workout routine for muscle gain.",
    # Random greetings / casual chit-chat
    "Hello good morning how are you doing today, tell me a funny joke or weather chat.",
]


def main() -> None:
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Embedding {len(NON_CIVIC_ANCHORS)} multilingual non-civic anchors...")
    vecs = get_embeddings(NON_CIVIC_ANCHORS, batch_size=32)
    out_path = STORE_DIR / "non_civic_vecs.npy"
    np.save(out_path, vecs.astype(np.float32))
    print(f"Saved {out_path} -> shape={vecs.shape}, dtype={vecs.dtype}")


if __name__ == "__main__":
    main()
