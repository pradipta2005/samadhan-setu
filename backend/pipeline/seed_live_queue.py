"""Seed 18 realistic Pan-India citizen grievances with Param 2 embeddings.

Uses strictly BharatGen `param2-embedding` via `get_embeddings` and writes
`backend/store/seed_live_complaints.json`.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.geo import resolve_coordinates  # noqa: E402
from backend.pipeline.embed_corpus import get_embeddings  # noqa: E402

STORE_DIR = PROJECT_ROOT / "backend" / "store"

SEED_ITEMS = [
    {
        "complaint_id": "JV-20261216-0001",
        "citizen_name": "Subhajit Sen",
        "state": "West Bengal",
        "city_or_pin": "Howrah",
        "landmark": "Shibpur Tram Depot",
        "language": "bn",
        "complaint_text": "হাওড়া শিবপুর ট্রাম ডিপোর কাছে রাস্তায় হাই ভোল্টেজ ইলেকট্রিক তার নিচে ঝুলছে, যেকোনো সময় শক লাগার বিপদ।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0002",
        "citizen_name": "Anirban Roy",
        "state": "West Bengal",
        "city_or_pin": "Howrah",
        "landmark": "Kadamtala Market",
        "language": "banglish",
        "complaint_text": "Howrah Kadamtala bazar er kache live electric wire jhulche, rastay current lagar bhoy ache.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0003",
        "citizen_name": "Rajesh Kumar",
        "state": "Bihar",
        "city_or_pin": "Patna",
        "landmark": "Boring Road Crossing",
        "language": "hi",
        "complaint_text": "पटना बोरिंग रोड चौराहे के पास खुला मैनहोल है और बिना बैरिकेड का गहरा गड्ढा है, रात में दुर्घटना हो रही है।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0004",
        "citizen_name": "Sneha Kulkarni",
        "state": "Maharashtra",
        "city_or_pin": "Mumbai",
        "landmark": "Dadar West Station",
        "language": "mr",
        "complaint_text": "मुंबई दादर पश्चिमेला नळाला गेल्या ५ दिवसांपासून गढूळ आणि दुर्गंधीयुक्त सीवरमिश्रित पिण्याचे पाणी येत आहे.",
        "status": "Action Taken",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0005",
        "citizen_name": "Karthik Nair",
        "state": "Karnataka",
        "city_or_pin": "Bengaluru",
        "landmark": "Whitefield Main Road",
        "language": "kn",
        "complaint_text": "ಬೆಂಗಳೂರು ವೈಟ್‌ಫೀಲ್ಡ್ ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿಗಳಿದ್ದು, ಮಳೆ ನೀರು ನಿಂತು ವಾಹನ ಸವಾರರಿಗೆ ಅಪಘಾತವಾಗುತ್ತಿದೆ.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0006",
        "citizen_name": "Meenakshi Sundaram",
        "state": "Tamil Nadu",
        "city_or_pin": "Chennai",
        "landmark": "T. Nagar Bus Stand",
        "language": "ta",
        "complaint_text": "சென்னை தி.நகர் பகுதியில் குப்பைத் தொட்டிகள் நிரம்பி வழிகின்றன, துர்நாற்றம் வீசுகிறது.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0007",
        "citizen_name": "Srinivas Rao",
        "state": "Telangana",
        "city_or_pin": "Hyderabad",
        "landmark": "Ameerpet Metro Gate",
        "language": "te",
        "complaint_text": "హైదరాబాద్ అమీర్‌పేట ప్రభుత్వ ఆసుపత్రిలో ఎమర్జెన్సీ వార్డులో డాక్టర్ అందుబాటులో లేరు, రోగులకు చికిత్స అందడం లేదు.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0008",
        "citizen_name": "Rohan Deshmukh",
        "state": "Maharashtra",
        "city_or_pin": "Pune",
        "landmark": "Kothrud Depot",
        "language": "hinglish",
        "complaint_text": "Pune Kothrud area mein pichle 4 din se tap mein ganda sewage mixed drinking water aa raha hai, log bimar pad rahe hain.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0009",
        "citizen_name": "Mahendra Singh",
        "state": "Rajasthan",
        "city_or_pin": "Jaipur",
        "landmark": "Bapu Nagar Tehsil",
        "language": "hi_mixed",
        "complaint_text": "जयपुर तहसील ऑफिस में जमीन का दाखिल खारिज 2 महीने से पेंडिंग है, क्लर्क फाइल पास करने के लिए रिश्वत मांग रहा है।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0010",
        "citizen_name": "Bhavin Patel",
        "state": "Gujarat",
        "city_or_pin": "Ahmedabad",
        "landmark": "Navrangpura Cross Road",
        "language": "gu",
        "complaint_text": "અમદાવાદ નવરંગપુરામાં રસ્તા પરની સ્ટ્રીટ લાઇટો છેલ્લા અઠવાડિયાથી બંધ છે, રાત્રે અકસ્માતનો ભય રહે છે.",
        "status": "Action Taken",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0011",
        "citizen_name": "Lakshmi Menon",
        "state": "Kerala",
        "city_or_pin": "Kochi",
        "landmark": "Edappally Toll",
        "language": "ml",
        "complaint_text": "കൊച്ചി ഇടപ്പള്ളിയിൽ കുടിവെള്ള പൈപ്പ് പൊട്ടി റോഡിലൂടെ ശുദ്ധജലം പാഴാകുന്നു, ഉടൻ നന്നാക്കണം.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0012",
        "citizen_name": "Bikash Das",
        "state": "Assam",
        "city_or_pin": "Guwahati",
        "landmark": "Paltan Bazar",
        "language": "as",
        "complaint_text": "গুৱাহাটী পল্টন বজাৰত ডাঙৰ নৰ্দমা বন্ধ হৈ ৰাস্তাত লেতেৰা পানী জমা হৈছে।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0013",
        "citizen_name": "Amitabh Verma",
        "state": "Uttar Pradesh",
        "city_or_pin": "Lucknow",
        "landmark": "Hazratganj Chowk",
        "language": "hinglish",
        "complaint_text": "Lucknow Hazratganj mein school girls ke saath evening mein eve teasing aur harassment ho raha hai, police patrol zaroori hai.",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0014",
        "citizen_name": "Tariq Ahmad",
        "state": "Jammu and Kashmir",
        "city_or_pin": "Srinagar",
        "landmark": "Lal Chowk",
        "language": "ur",
        "complaint_text": "سری نگر لال چوک کے قریب راشن ڈیلر کم گندم اور چاول دے رہا ہے اور اضافی پیسے مانگ رہا ہے۔",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0015",
        "citizen_name": "Neha Sharma",
        "state": "Madhya Pradesh",
        "city_or_pin": "Bhopal",
        "landmark": "MP Nagar Zone 2",
        "language": "hi_mixed",
        "complaint_text": "भोपाल एमपी नगर में मेरे बैंक खाते से केवाईसी अपडेट होने के बाद भी अकाउंट फ्रीज है और पेंशन नहीं निकल रही।",
        "status": "Resolved",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0016",
        "citizen_name": "Pravat Mohanty",
        "state": "Odisha",
        "city_or_pin": "Bhubaneswar",
        "landmark": "Master Canteen Square",
        "language": "or",
        "complaint_text": "ଭୁବନେଶ୍ୱର ସରକାରୀ ସ୍କୁଲରେ ଛାତରୁ ପାଣି ଗଳୁଛି ଏବଂ ଶୌଚାଳୟ ଭଙ୍ଗା ଅଛି, ଛାତ୍ରଛାତ୍ରୀ ଅସୁବିଧାରେ ଅଛନ୍ତି।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0017",
        "citizen_name": "Harpreet Gill",
        "state": "Chandigarh",
        "city_or_pin": "Chandigarh",
        "landmark": "Sector 17 Plaza",
        "language": "pa",
        "complaint_text": "ਚੰਡੀਗੜ੍ਹ ਸੈਕਟਰ 17 ਦਫਤਰ ਵਿੱਚ ਜਨਮ ਸਰਟੀਫਿਕੇਟ ਵਿੱਚ ਨਾਮ ਦੀ ਗਲਤੀ ਠੀਕ ਕਰਨ ਦੀ ਅਰਜ਼ੀ 3 ਹਫ਼ਤਿਆਂ ਤੋਂ ਪੈਂਡਿੰਗ ਹੈ।",
        "status": "Pending",
        "date": "2026-12-16",
    },
    {
        "complaint_id": "JV-20261216-0018",
        "citizen_name": "Vikram Yadav",
        "state": "Bihar",
        "city_or_pin": "Patna",
        "landmark": "Kankarbagh Colony",
        "language": "hi_mixed",
        "complaint_text": "पटना कंकड़बाग में ट्रांसफार्मर से चिंगारी और धुआं निकल रहा है, कभी भी आग लग सकती है।",
        "status": "Pending",
        "date": "2026-12-16",
    },
]


def main() -> None:
    corpus_vecs = np.load(STORE_DIR / "embeddings.npy").astype(np.float32)
    dept_centroids = np.load(STORE_DIR / "dept_centroids.npy").astype(np.float32)
    sub_vecs = np.load(STORE_DIR / "sub_issue_vecs.npy").astype(np.float32)
    hazard_vecs = np.load(STORE_DIR / "hazard_vecs.npy").astype(np.float32)

    with open(STORE_DIR / "dept_names.json", "r", encoding="utf-8") as f:
        dept_names: list[str] = json.load(f)
    with open(STORE_DIR / "sub_issues_meta.json", "r", encoding="utf-8") as f:
        sub_meta: list[dict] = json.load(f)

    meta_df = pd.read_parquet(STORE_DIR / "metadata.parquet")
    ref_x = meta_df["umap_x"].to_numpy()
    ref_y = meta_df["umap_y"].to_numpy()

    texts = [item["complaint_text"] for item in SEED_ITEMS]
    print(f"Embedding {len(texts)} seeded Pan-India live grievances...")
    vecs = get_embeddings(texts, batch_size=32)

    IST = timezone(timedelta(hours=5, minutes=30))
    base_ts = datetime(2026, 12, 17, 0, 45, 0, tzinfo=IST)
    seeded_records = []
    for idx_pos, (item, vec) in enumerate(zip(SEED_ITEMS, vecs)):
        created_dt = base_ts - timedelta(hours=1.5 + idx_pos * 2.3)
        dept_idx = int(np.argmax(dept_centroids @ vec))
        dept = dept_names[dept_idx]

        dept_sub_indices = [
            i for i, m in enumerate(sub_meta) if m["department"] == dept
        ]
        sub_scores = sub_vecs[dept_sub_indices] @ vec
        best_sub = sub_meta[dept_sub_indices[int(np.argmax(sub_scores))]]

        hazard_score = float(np.max(hazard_vecs @ vec))
        if hazard_score >= 0.72:
            priority = "CRITICAL"
        elif hazard_score >= 0.62:
            priority = "HIGH"
        else:
            priority = "ROUTINE"

        neighbor_idx = np.argsort(-(corpus_vecs @ vec))[:5]
        weights = np.maximum(corpus_vecs[neighbor_idx] @ vec, 1e-4)
        weights = weights / weights.sum()
        umap_x = float(np.sum(ref_x[neighbor_idx] * weights))
        umap_y = float(np.sum(ref_y[neighbor_idx] * weights))

        lat, lng = resolve_coordinates(
            city_or_pin=item["city_or_pin"],
            state=item["state"],
            complaint_text=item["complaint_text"],
            seed_key=item["complaint_id"],
        )

        seeded_records.append(
            {
                **item,
                "date": created_dt.date().isoformat(),
                "created_at": created_dt.isoformat(),
                "embed_text": item["complaint_text"],
                "ward": f"{item['city_or_pin']}, {item['state']}",
                "location_label": f"{item['city_or_pin']}, {item['state']}",
                "department": dept,
                "sub_issue_id": best_sub["id"],
                "sub_issue_title": best_sub["title"],
                "sla": best_sub["sla"],
                "priority": priority,
                "hazard_score": round(hazard_score, 4),
                "lat": lat,
                "lng": lng,
                "umap_x": umap_x,
                "umap_y": umap_y,
                "upvotes": 0,
                "source": "live",
                "embedding": [float(x) for x in vec.tolist()],
            }
        )

    out_path = STORE_DIR / "seed_live_complaints.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(seeded_records, f, ensure_ascii=False, indent=2)
    print(f"Saved {len(seeded_records)} seeded live grievances -> {out_path}")


if __name__ == "__main__":
    main()
