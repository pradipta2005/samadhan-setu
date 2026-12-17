"""Compile the official India Post All-India Pincode CSV into a compact interned JSON store.

Uses Python standard library only.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
NULL_TOKENS = {"", "na", "n/a", "nil", "null", "none", "-", "unknown"}
ORDINAL_RE = re.compile(r"^([0-9]+)(st|nd|rd|th)$", re.IGNORECASE)
SMALL_WORDS = {"and", "of", "the", "in", "at", "by"}
OFFICE_SUFFIX_RE = re.compile(
    r"\s*\(?\s*\b(?:B\.?\s*O\.?|S\.?\s*O\.?|H\.?\s*O\.?|G\.?\s*P\.?\s*O\.?)\)?\s*$",
    re.IGNORECASE,
)

STATE_ALIASES: dict[str, str] = {
    "nct of delhi": "Delhi",
    "new delhi": "Delhi",
    "delhi": "Delhi",
    "orissa": "Odisha",
    "odisha": "Odisha",
    "pondicherry": "Puducherry",
    "puducherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
    "uttarakhand": "Uttarakhand",
    "chattisgarh": "Chhattisgarh",
    "chhattisgarh": "Chhattisgarh",
    "telengana": "Telangana",
    "telangana": "Telangana",
    "jammu and kashmir": "Jammu & Kashmir",
    "jammu & kashmir": "Jammu & Kashmir",
    "andaman and nicobar islands": "Andaman & Nicobar Islands",
    "andaman & nicobar islands": "Andaman & Nicobar Islands",
    "andaman and nicobar": "Andaman & Nicobar Islands",
    "andaman & nicobar": "Andaman & Nicobar Islands",
    "dadra and nagar haveli": "Dadra & Nagar Haveli and Daman & Diu",
    "daman and diu": "Dadra & Nagar Haveli and Daman & Diu",
    "dadra & nagar haveli": "Dadra & Nagar Haveli and Daman & Diu",
    "daman & diu": "Dadra & Nagar Haveli and Daman & Diu",
    "dadra and nagar haveli and daman and diu": "Dadra & Nagar Haveli and Daman & Diu",
    "dadra & nagar haveli and daman & diu": "Dadra & Nagar Haveli and Daman & Diu",
    "the dadra and nagar haveli and daman and diu": "Dadra & Nagar Haveli and Daman & Diu",
}


def normalize_header(name: str) -> str:
    return re.sub(r"[\s_\-]+", "", name.strip().lower())


def resolve_headers(fieldnames: list[str]) -> dict[str, str | None]:
    candidates = {
        "pincode": {"pincode", "pin", "postalcode"},
        "district": {"district", "districtname"},
        "state": {"statename", "state"},
        "office": {"officename", "office", "suboffice"},
    }
    norm_map = {normalize_header(h): h for h in fieldnames}
    resolved: dict[str, str | None] = {}
    for target, keys in candidates.items():
        found = None
        for k in keys:
            if k in norm_map:
                found = norm_map[k]
                break
        resolved[target] = found
    return resolved


def is_null_token(val: str) -> bool:
    return val.strip().lower() in NULL_TOKENS


def smart_title_case(raw: str) -> str:
    text = re.sub(r"\s+", " ", raw.strip())
    if not text:
        return ""
    if not (text.isupper() or text.islower()):
        return text
    words = text.split(" ")
    out: list[str] = []
    for idx, word in enumerate(words):
        ord_m = ORDINAL_RE.match(word)
        if ord_m:
            out.append(f"{ord_m.group(1)}{ord_m.group(2).lower()}")
        elif idx > 0 and word.lower() in SMALL_WORDS:
            out.append(word.lower())
        else:
            out.append(word.capitalize())
    return " ".join(out)


def normalize_state(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw.strip())
    if is_null_token(cleaned):
        return ""
    alias = STATE_ALIASES.get(cleaned.lower())
    if alias:
        return alias
    return smart_title_case(cleaned)


def clean_office_name(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw.strip())
    if is_null_token(cleaned):
        return ""
    stripped = OFFICE_SUFFIX_RE.sub("", cleaned).strip(" ,.-")
    if is_null_token(stripped):
        return ""
    return smart_title_case(stripped)


def read_rows(csv_path: Path) -> tuple[list[str], list[dict[str, str]]]:
    last_err: Exception | None = None
    for enc in ("utf-8-sig", "latin-1"):
        try:
            with open(csv_path, "r", encoding=enc, newline="") as f:
                reader = csv.DictReader(f)
                if not reader.fieldnames:
                    raise ValueError(f"CSV {csv_path} has no header row.")
                rows = list(reader)
                return list(reader.fieldnames), rows
        except UnicodeDecodeError as exc:
            last_err = exc
    raise RuntimeError(f"Unable to decode {csv_path}: {last_err}")


def build_store(
    csv_path: Path, out_path: Path, source_label: str, max_areas: int
) -> None:
    fieldnames, rows = read_rows(csv_path)
    headers = resolve_headers(fieldnames)
    if not headers["pincode"] or not headers["state"]:
        raise ValueError(
            f"Required columns missing. Resolved headers: {headers} from {fieldnames}"
        )

    pin_col = headers["pincode"]
    state_col = headers["state"]
    dist_col = headers["district"]
    office_col = headers["office"]

    state_counters: dict[str, Counter[str]] = defaultdict(Counter)
    dist_counters: dict[str, Counter[str]] = defaultdict(Counter)
    area_lists: dict[str, list[str]] = defaultdict(list)
    area_seen: dict[str, set[str]] = defaultdict(set)

    valid_rows = 0
    skipped_rows = 0

    for row in rows:
        raw_pin = str(row.get(pin_col, "") or "").strip()
        if raw_pin.endswith(".0"):
            raw_pin = raw_pin[:-2]
        if not PIN_RE.match(raw_pin):
            skipped_rows += 1
            continue

        raw_state = str(row.get(state_col, "") or "")
        norm_state = normalize_state(raw_state)
        if not norm_state:
            skipped_rows += 1
            continue

        valid_rows += 1
        state_counters[raw_pin][norm_state] += 1

        if dist_col:
            raw_dist = str(row.get(dist_col, "") or "")
            if not is_null_token(raw_dist):
                norm_dist = smart_title_case(raw_dist)
                if norm_dist:
                    dist_counters[raw_pin][norm_dist] += 1

        if office_col and len(area_lists[raw_pin]) < max_areas:
            area = clean_office_name(str(row.get(office_col, "") or ""))
            if area:
                key = area.lower()
                if key not in area_seen[raw_pin]:
                    area_seen[raw_pin].add(key)
                    area_lists[raw_pin].append(area)

    states_list = sorted({c.most_common(1)[0][0] for c in state_counters.values()})
    state_idx_map = {s: i for i, s in enumerate(states_list)}

    districts_list = sorted(
        {c.most_common(1)[0][0] for c in dist_counters.values() if c}
    )
    dist_idx_map = {d: i for i, d in enumerate(districts_list)}

    pins_dict: dict[str, list[object]] = {}
    for pin in sorted(state_counters.keys()):
        top_state = state_counters[pin].most_common(1)[0][0]
        s_idx = state_idx_map[top_state]
        if dist_counters[pin]:
            top_dist = dist_counters[pin].most_common(1)[0][0]
            d_idx = dist_idx_map[top_dist]
        else:
            d_idx = -1
        pins_dict[pin] = [d_idx, s_idx, area_lists.get(pin, [])]

    payload = {
        "meta": {
            "source": source_label,
            "total_pins": len(pins_dict),
            "total_states": len(states_list),
            "total_districts": len(districts_list),
        },
        "states": states_list,
        "districts": districts_list,
        "pins": pins_dict,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)

    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"Matched headers: {headers}")
    print(f"Valid rows: {valid_rows} | Skipped rows: {skipped_rows}")
    print(
        f"Unique PINs: {len(pins_dict)} | Districts: {len(districts_list)} | States: {len(states_list)}"
    )
    print(f"Compiled store: {out_path} ({size_mb:.2f} MB)")

    for sample_pin in ("711401", "110001", "400001"):
        entry = pins_dict.get(sample_pin)
        if entry:
            d_i, s_i, areas = entry
            d_name = districts_list[d_i] if d_i >= 0 else None
            s_name = states_list[s_i]
            print(
                f"Sample {sample_pin}: district={d_name!r}, state={s_name!r}, areas={areas[:5]}"
            )
        else:
            print(f"Sample {sample_pin}: NOT FOUND")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compile India Post pincode CSV into backend/store/pincodes.json"
    )
    parser.add_argument("--csv", required=True, help="Path to India Post pincode CSV")
    parser.add_argument(
        "--out",
        default="backend/store/pincodes.json",
        help="Output JSON path",
    )
    parser.add_argument(
        "--source",
        default="India Post All-India Pincode Directory (data.gov.in)",
        help="Source label stored in meta",
    )
    parser.add_argument(
        "--max-areas",
        type=int,
        default=20,
        help="Maximum deduplicated office/area names per PIN",
    )
    args = parser.parse_args()

    build_store(
        csv_path=Path(args.csv),
        out_path=Path(args.out),
        source_label=args.source,
        max_areas=args.max_areas,
    )


if __name__ == "__main__":
    main()
