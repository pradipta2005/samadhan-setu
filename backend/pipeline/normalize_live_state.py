"""Idempotent normalizer for `live_state.json` and `seed_live_complaints.json`.

Ensures every live/seed ticket has a real verified 6-digit PIN from
`backend/store/pincodes.json`, canonical location fields, and normalized
status values (`Open` | `In Progress` | `Resolved`), while preserving all
2048-d Param 2 embedding vectors untouched.
"""

from __future__ import annotations

import json
import shutil
import tempfile
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
STORE_DIR = PROJECT_ROOT / "backend" / "store"
LIVE_STATE_PATH = STORE_DIR / "live_state.json"
SEED_LIVE_PATH = STORE_DIR / "seed_live_complaints.json"
PINCODE_STORE_PATH = STORE_DIR / "pincodes.json"

STATUS_MAP = {
    "Pending": "Open",
    "Open": "Open",
    "Action Taken": "In Progress",
    "In Progress": "In Progress",
    "Resolved": "Resolved",
}

STATE_CANONICAL = {
    "Jammu & Kashmir": "Jammu and Kashmir",
    "Andaman & Nicobar Islands": "Andaman and Nicobar Islands",
    "Dadra & Nagar Haveli and Daman & Diu": "Dadra and Nagar Haveli and Daman and Diu",
}

# Verified real PINs in backend/store/pincodes.json mapped to each ticket's city/state
TICKET_LOCATION_MAP: dict[str, dict[str, str]] = {
    "JV-20261216-0001": {
        "pincode": "711101",
        "city": "Howrah",
        "state": "West Bengal",
        "locality": "Shibpur Tram Depot",
    },
    "JV-20261216-0002": {
        "pincode": "711101",
        "city": "Howrah",
        "state": "West Bengal",
        "locality": "Kadamtala Market",
    },
    "JV-20261216-0003": {
        "pincode": "800001",
        "city": "Patna",
        "state": "Bihar",
        "locality": "Boring Road Crossing",
    },
    "JV-20261216-0004": {
        "pincode": "400028",
        "city": "Mumbai",
        "state": "Maharashtra",
        "locality": "Dadar West Station",
    },
    "JV-20261216-0005": {
        "pincode": "560066",
        "city": "Bengaluru",
        "state": "Karnataka",
        "locality": "Whitefield Main Road",
    },
    "JV-20261216-0006": {
        "pincode": "600017",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "locality": "T. Nagar Bus Stand",
    },
    "JV-20261216-0007": {
        "pincode": "500016",
        "city": "Hyderabad",
        "state": "Telangana",
        "locality": "Ameerpet Metro Gate",
    },
    "JV-20261216-0008": {
        "pincode": "411038",
        "city": "Pune",
        "state": "Maharashtra",
        "locality": "Kothrud Depot",
    },
    "JV-20261216-0009": {
        "pincode": "302015",
        "city": "Jaipur",
        "state": "Rajasthan",
        "locality": "Bapu Nagar Tehsil",
    },
    "JV-20261216-0010": {
        "pincode": "380009",
        "city": "Ahmedabad",
        "state": "Gujarat",
        "locality": "Navrangpura Cross Road",
    },
    "JV-20261216-0011": {
        "pincode": "682024",
        "city": "Kochi",
        "state": "Kerala",
        "locality": "Edappally Toll",
    },
    "JV-20261216-0012": {
        "pincode": "781008",
        "city": "Guwahati",
        "state": "Assam",
        "locality": "Paltan Bazar",
    },
    "JV-20261216-0013": {
        "pincode": "226001",
        "city": "Lucknow",
        "state": "Uttar Pradesh",
        "locality": "Hazratganj Chowk",
    },
    "JV-20261216-0014": {
        "pincode": "190001",
        "city": "Srinagar",
        "state": "Jammu and Kashmir",
        "locality": "Lal Chowk",
    },
    "JV-20261216-0015": {
        "pincode": "462011",
        "city": "Bhopal",
        "state": "Madhya Pradesh",
        "locality": "MP Nagar Zone 2",
    },
    "JV-20261216-0016": {
        "pincode": "751001",
        "city": "Bhubaneswar",
        "state": "Odisha",
        "locality": "Master Canteen Square",
    },
    "JV-20261216-0017": {
        "pincode": "160017",
        "city": "Chandigarh",
        "state": "Chandigarh",
        "locality": "Sector 17 Plaza",
    },
    "JV-20261216-0018": {
        "pincode": "800001",
        "city": "Patna",
        "state": "Bihar",
        "locality": "Kankarbagh Colony",
    },
    "JV-20261217-0019": {
        "pincode": "713201",
        "city": "Durgapur",
        "state": "West Bengal",
        "locality": "NSHM Knowledge Campus",
    },
    "JV-20261217-0020": {
        "pincode": "500016",
        "city": "Hyderabad",
        "state": "Telangana",
        "locality": "Model Town, Begumpet",
    },
}


def verify_pin_in_store(
    pstore: dict[str, Any], pin: str, expected_state: str
) -> tuple[str, str, list[str]]:
    entry = pstore["pins"].get(pin)
    if entry is None:
        raise ValueError(f"PIN {pin} not found in pincodes.json")
    dist_idx, state_idx, areas = entry
    raw_state = pstore["states"][state_idx]
    norm_state = STATE_CANONICAL.get(raw_state, raw_state)
    if norm_state != expected_state:
        raise ValueError(
            f"PIN {pin} state mismatch: store={norm_state!r}, expected={expected_state!r}"
        )
    district = pstore["districts"][dist_idx] if dist_idx >= 0 else ""
    return district, norm_state, list(areas or [])


def normalize_record(
    rec: dict[str, Any],
    pstore: dict[str, Any],
    notes_map: dict[str, str] | None = None,
) -> tuple[dict[str, Any], str]:
    cid = str(rec["complaint_id"])
    old_loc = str(rec.get("location_label") or rec.get("ward") or "")
    mapping = TICKET_LOCATION_MAP.get(cid)
    if mapping:
        pin = mapping["pincode"]
        city = mapping["city"]
        state = mapping["state"]
        locality = mapping["locality"]
        _, _, _ = verify_pin_in_store(pstore, pin, state)
    else:
        pin = str(rec.get("pincode") or "").strip()
        if pin not in pstore["pins"]:
            raise ValueError(f"Ticket {cid} has unmapped/missing PIN {pin!r}")
        dist, norm_state, areas = verify_pin_in_store(
            pstore, pin, str(rec.get("state") or "")
        )
        city = str(rec.get("city") or rec.get("city_or_pin") or dist).strip()
        state = norm_state
        locality = str(
            rec.get("locality") or rec.get("landmark") or (areas[0] if areas else "")
        ).strip()

    raw_status = str(rec.get("status", "Open"))
    status = STATUS_MAP.get(raw_status, "Open")
    note = str(rec.get("resolution_note") or "").strip()
    if not note and notes_map:
        cand = str(notes_map.get(cid, "")).strip()
        if cand and cand.lower() != "smoke test":
            note = cand

    location_label = f"{city}, {state}"
    canonical_location = f"{city}, {state} - {pin}"

    rec["pincode"] = pin
    rec["city"] = city
    rec["city_or_pin"] = city
    rec["state"] = state
    rec["locality"] = locality
    rec["landmark"] = locality
    rec["location"] = canonical_location
    rec["location_label"] = location_label
    rec["ward"] = location_label
    rec["status"] = status
    rec["resolution_note"] = note
    return rec, old_loc


def main() -> None:
    pstore = json.loads(PINCODE_STORE_PATH.read_text(encoding="utf-8"))

    # Back up live_state.json outside git before modifying
    backup_path = Path(tempfile.gettempdir()) / "samadhan_setu_live_state.backup.json"
    shutil.copy2(LIVE_STATE_PATH, backup_path)
    print(f"Backed up live_state.json to {backup_path}")

    live_state = json.loads(LIVE_STATE_PATH.read_text(encoding="utf-8"))
    raw_notes = dict(live_state.get("resolution_notes", {}))
    clean_notes = {
        k: v for k, v in raw_notes.items() if str(v).strip().lower() != "smoke test"
    }
    clean_overrides = {
        k: STATUS_MAP.get(str(v), "Open")
        for k, v in live_state.get("status_overrides", {}).items()
    }

    print("\n--- live_state.json Before / After ---")
    for rec in live_state.get("new_complaints", []):
        rec_norm, old_loc = normalize_record(rec, pstore, clean_notes)
        cid = rec_norm["complaint_id"]
        if cid in clean_overrides:
            rec_norm["status"] = clean_overrides[cid]
        clean_overrides[cid] = rec_norm["status"]
        print(
            f"{cid} | {old_loc or '-':<26} | {rec_norm['pincode']} | {rec_norm['city']:<12} | {rec_norm['state']:<18} | {rec_norm['locality']:<22} | {rec_norm['status']}"
        )

    live_state["status_overrides"] = clean_overrides
    live_state["resolution_notes"] = clean_notes
    LIVE_STATE_PATH.write_text(
        json.dumps(live_state, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    if SEED_LIVE_PATH.exists():
        seed_items = json.loads(SEED_LIVE_PATH.read_text(encoding="utf-8"))
        for rec in seed_items:
            normalize_record(rec, pstore)
        SEED_LIVE_PATH.write_text(
            json.dumps(seed_items, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"\nNormalized {len(seed_items)} records in {SEED_LIVE_PATH.name}")

    print(f"Normalized {len(live_state.get('new_complaints', []))} records in {LIVE_STATE_PATH.name}")


if __name__ == "__main__":
    main()
