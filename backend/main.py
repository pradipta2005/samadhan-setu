"""JanVaani / Samadhan Setu - Production FastAPI Backend.

Strictly uses BharatGen's `param2-embedding` HTTP API via `httpx` (with zero
third-party LLM, transformer, or re-ranker SDKs) plus precomputed NumPy vector
stores in `backend/store/`.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import threading
from collections import Counter
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal

import httpx
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sklearn.cluster import AgglomerativeClustering

try:
    from geo import resolve_coordinates
except ImportError:  # pragma: no cover - when imported as backend.main
    from backend.geo import resolve_coordinates

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
STORE_DIR = BACKEND_DIR / "store"
LIVE_STATE_PATH = STORE_DIR / "live_state.json"
SEED_LIVE_PATH = STORE_DIR / "seed_live_complaints.json"
PINCODE_STORE_PATH = STORE_DIR / "pincodes.json"
PINCODE_LOOKUP_RE = re.compile(r"^[1-9][0-9]{5}$")


def _load_pincode_store() -> dict[str, Any]:
    if not PINCODE_STORE_PATH.exists():
        print(f"Warning: offline pincode store not found at {PINCODE_STORE_PATH}")
        return {"meta": {}, "states": [], "districts": [], "pins": {}}
    try:
        with open(PINCODE_STORE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        pins = data.get("pins", {})
        print(f"Loaded offline India Post directory: {len(pins)} PIN codes")
        return {
            "meta": data.get("meta", {}),
            "states": data.get("states", []),
            "districts": data.get("districts", []),
            "pins": pins,
        }
    except Exception as exc:  # pragma: no cover - defensive startup guard
        print(f"Warning: failed to load pincode store ({exc})")
        return {"meta": {}, "states": [], "districts": [], "pins": {}}


PINCODE_STORE: dict[str, Any] = _load_pincode_store()

PARAM_API_URL = "https://api-3cf4b59f.bharatgen.com/v1/embeddings"
PARAM_MODEL = "param2-embedding"
PARAM_SEARCH_INSTRUCTION = (
    "Retrieve semantically matching Indian municipal civic complaints across languages."
)
# Calibrated for param2-embedding cosine baseline (spam ~0.56, min real grievance ~0.72)
OUT_OF_SCOPE_THRESHOLD = 0.62
EMERGENCY_CRITICAL_HAZARD = 0.72
EMERGENCY_HIGH_HAZARD = 0.62

PRIORITY_ORDER = {"CRITICAL": 0, "HIGH": 1, "ROUTINE": 2}

DEFAULT_DEPT_META: dict[str, dict[str, str]] = {
    "Roads & Infrastructure": {
        "code": "DEPT-ROAD",
        "description": "Public roads, highways, potholes, dividers, footpaths, bridges, and storm drainage.",
    },
    "Water Supply": {
        "code": "DEPT-WATR",
        "description": "Municipal drinking water distribution, pipeline maintenance, and water quality.",
    },
    "Electricity": {
        "code": "DEPT-ELEC",
        "description": "Power distribution, overhead lines, transformers, street lighting, and metering.",
    },
    "Sanitation & Garbage": {
        "code": "DEPT-SANI",
        "description": "Solid waste collection, sewer cleaning, public hygiene, and carcass disposal.",
    },
    "Healthcare & Hospitals": {
        "code": "DEPT-HLTH",
        "description": "Government hospitals, primary health centers, ambulances, and disease control.",
    },
    "Police & Law and Order": {
        "code": "DEPT-POLC",
        "description": "Public safety, women's protection, patrolling, noise control, and FIR grievances.",
    },
    "Municipal Certificates": {
        "code": "DEPT-CERT",
        "description": "Civil registration records including birth, death, marriage certificates, and licenses.",
    },
    "Land Records & Revenue": {
        "code": "DEPT-LAND",
        "description": "Land mutation, RoR/Khata records, boundary demarcation, and revenue administration.",
    },
    "Ration & Public Distribution System": {
        "code": "DEPT-PDS",
        "description": "Public Distribution System (PDS) food grain allocation, ration cards, and fair price shops.",
    },
    "Pension & Provident Fund": {
        "code": "DEPT-PENS",
        "description": "EPFO retirement claims, social security pensions, and life certificate verification.",
    },
    "Banking & Financial Services": {
        "code": "DEPT-BANK",
        "description": "Public banking services, KYC compliance, digital payment disputes, and credit schemes.",
    },
    "Education & Schools": {
        "code": "DEPT-EDUC",
        "description": "Government schools, teaching staff availability, scholarships, and student welfare.",
    },
    "Employment & Labour": {
        "code": "DEPT-LABR",
        "description": "Worker wage protection, workplace safety, MGNREGA payments, and labour welfare.",
    },
    "Corruption & Bribery": {
        "code": "DEPT-CORR",
        "description": "Anti-corruption vigilance, bribery demands, extortion, and tout interference.",
    },
}


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class AnalyzeRequest(BaseModel):
    citizen_name: str = "Anonymous"
    state: str = ""
    city_or_pin: str = ""
    landmark: str = ""
    pincode: str = ""
    ward: str = ""
    text: str = Field(..., min_length=1)
    threshold: float = Field(0.78, ge=0.50, le=0.99)
    submit: bool = False


class DepartmentPrediction(BaseModel):
    department: str
    code: str
    confidence: float
    score: float


class SubIssueMatch(BaseModel):
    id: str
    title: str
    sla: str
    confidence: float


class TwinComplaint(BaseModel):
    complaint_id: str
    complaint_text: str
    language: str
    department: str
    ward: str
    status: str
    upvotes: int
    similarity: float
    same_ward: bool


class ExplainabilityDeptScore(BaseModel):
    department: str
    score: float


class MatchedHazard(BaseModel):
    code: str
    label: str
    score: float


class ExplainabilityPayload(BaseModel):
    top_departments: list[ExplainabilityDeptScore]
    matched_hazard: MatchedHazard | None = None
    out_of_scope_reason: str | None = None


class AnalyzeResponse(BaseModel):
    department: str
    department_code: str
    is_out_of_scope: bool
    rejection_reason: str | None = None
    priority: Literal["CRITICAL", "HIGH", "ROUTINE"]
    hazard_score: float
    personal_score: float = 0.0
    ward_duplicates: int
    national_duplicates: int = 0
    top_departments: list[DepartmentPrediction]
    sub_issue: SubIssueMatch | None = None
    twins: list[TwinComplaint]
    explainability: ExplainabilityPayload | None = None
    submitted: bool = False
    ticket_id: str | None = None
    created_at: str | None = None
    used_demo_cache: bool = False


class ConfirmIssueRequest(BaseModel):
    complaint_id: str = Field(..., min_length=1)
    action: Literal["add", "remove"] = "add"


class ConfirmIssueResponse(BaseModel):
    complaint_id: str
    upvotes: int
    status: str = "ok"


class UpdateStatusRequest(BaseModel):
    complaint_ids: list[str] = Field(..., min_length=1)
    status: Literal["Open", "In Progress", "Pending", "Action Taken", "Resolved"]


class UpdateStatusResponse(BaseModel):
    status: str
    updated_count: int
    updated_ids: list[str]
    not_found_ids: list[str]


class TicketStatusPatchRequest(BaseModel):
    ticket_ids: list[str] = Field(..., min_length=1)
    status: str
    resolution_note: str = ""


class TicketStatusPatchResponse(BaseModel):
    updated_count: int
    status: Literal["Open", "In Progress", "Resolved"]
    ticket_ids: list[str]
    missing_ids: list[str] = []
    kpis: dict[str, Any] = {}
    updated_tickets: list[dict[str, Any]] = []


class TicketDetailResponse(BaseModel):
    ticket_id: str
    status: str
    department: str
    severity: str
    location: str
    pincode: str | None = None
    created_at: str
    resolution_note: str = ""
    cluster_size: int = 1


class ClusterMember(BaseModel):
    complaint_id: str
    language: str
    location: str
    complaint_text: str


class ClusterSummary(BaseModel):
    cluster_id: str
    medoid_text: str
    department: str
    sub_issue: str | None = None
    top_ward: str
    location_label: str
    locations: list[str]
    pincode: str | None = None
    count: int
    languages: dict[str, int]
    status: str
    complaint_ids: list[str]
    members: list[ClusterMember]
    is_emergency: bool


class WardHotspot(BaseModel):
    ward: str
    count: int


class SubIssueCitizenTicket(BaseModel):
    complaint_id: str
    citizen_name: str
    complaint_text: str
    language: str
    location_label: str
    pincode: str | None = None
    priority: Literal["CRITICAL", "HIGH", "ROUTINE"]
    status: str
    created_at: str = ""


class SubIssueBreakdownItem(BaseModel):
    id: str
    title: str
    sla: str
    ticket_count: int
    percentage: float
    issues: list[SubIssueCitizenTicket] = []
    hotspots: list[WardHotspot] = []


class DepartmentMedoid(BaseModel):
    complaint_id: str
    complaint_text: str
    language: str
    ward: str
    status: str
    similarity: float
    created_at: str = ""


class DepartmentDetailResponse(BaseModel):
    department: str
    code: str
    description: str
    total_tickets: int
    emergency_count: int
    routine_count: int
    sub_issue_breakdown: list[SubIssueBreakdownItem]
    ward_hotspots: list[WardHotspot]
    top_medoids: list[DepartmentMedoid]


class UrgentTicket(BaseModel):
    complaint_id: str
    citizen_name: str
    complaint_text: str
    language: str
    department: str
    sub_issue_id: str
    sub_issue_title: str
    sla: str
    priority: Literal["CRITICAL", "HIGH", "ROUTINE"]
    hazard_score: float
    state: str
    city_or_pin: str
    landmark: str
    pincode: str | None = None
    location_label: str
    status: str
    date: str
    created_at: str = ""
    upvotes: int
    lat: float
    lng: float


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
IST = timezone(timedelta(hours=5, minutes=30))

STATUS_ALIASES: dict[str, Literal["Open", "In Progress", "Resolved"]] = {
    "open": "Open",
    "pending": "Open",
    "in progress": "In Progress",
    "in_progress": "In Progress",
    "action taken": "In Progress",
    "action_taken": "In Progress",
    "resolved": "Resolved",
    "closed": "Resolved",
}


def normalize_status(value: str) -> Literal["Open", "In Progress", "Resolved"]:
    key = re.sub(r"\s+", " ", str(value or "").strip().lower())
    mapped = STATUS_ALIASES.get(key)
    if mapped is None:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{value}'. Allowed values: Open, In Progress, Resolved.",
        )
    return mapped


def safe_normalize_status(value: str) -> Literal["Open", "In Progress", "Resolved"]:
    key = re.sub(r"\s+", " ", str(value or "").strip().lower())
    return STATUS_ALIASES.get(key, "Open")


def derive_group_status(
    statuses: list[str],
) -> Literal["Open", "In Progress", "Resolved"]:
    if not statuses:
        return "Open"
    normed = [safe_normalize_status(s) for s in statuses]
    if all(s == "Resolved" for s in normed):
        return "Resolved"
    if all(s == "Open" for s in normed):
        return "Open"
    return "In Progress"


def _parse_ts_epoch(ts: str) -> float:
    if not ts:
        return 0.0
    try:
        dt = datetime.fromisoformat(ts)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.timestamp()
    except ValueError:
        return 0.0


def l2_normalize(vec: np.ndarray) -> np.ndarray:
    arr = np.asarray(vec, dtype=np.float32)
    norm = float(np.linalg.norm(arr))
    if norm == 0.0:
        return arr
    return (arr / norm).astype(np.float32)


def normalize_ward(ward: str) -> str:
    text = str(ward or "").strip().lower()
    match = re.match(r"^(ward\s*\d+|sector\s*\d+|area\s*\d+)", text)
    if match:
        return re.sub(r"\s+", " ", match.group(1))
    return re.sub(r"\s+", " ", text)


PINCODE_RE = re.compile(r"\b[1-9][0-9]{5}\b")


def extract_pincode(*texts: str) -> str | None:
    """Extract the first valid 6-digit Indian PIN code from location/text fields."""
    for text in texts:
        if not text:
            continue
        match = PINCODE_RE.search(str(text))
        if match:
            return match.group(0)
    return None


def get_record_pincode(rec: dict[str, Any]) -> str | None:
    """Return stored pincode or safely derive it from location fields."""
    raw = str(rec.get("pincode") or "").strip()
    if raw and PINCODE_RE.fullmatch(raw):
        return raw
    return extract_pincode(
        str(rec.get("city_or_pin") or ""),
        str(rec.get("location_label") or ""),
        str(rec.get("ward") or ""),
        str(rec.get("landmark") or ""),
    )


def format_location_label(
    state: str, city_or_pin: str, ward: str, landmark: str
) -> str:
    city = city_or_pin.strip()
    st = state.strip()
    wd = ward.strip()
    lm = landmark.strip()
    if city and st:
        return f"{city}, {st}"
    if city:
        return city
    if st and lm:
        return f"{lm}, {st}"
    if st:
        return st
    if wd:
        return wd
    if lm:
        return lm
    return "Pan-India"


def compute_same_location_mask(
    records: list[dict[str, Any]],
    state: str,
    city_or_pin: str,
    ward: str,
) -> np.ndarray:
    city_norm = city_or_pin.strip().lower()
    state_norm = state.strip().lower()
    ward_norm = normalize_ward(ward)
    tokens = [tok for tok in re.split(r"[\s,;/|-]+", city_norm) if len(tok) >= 3]

    mask = np.zeros(len(records), dtype=bool)
    for i, rec in enumerate(records):
        rec_ward_raw = str(rec.get("ward", "")).lower()
        rec_city_raw = str(rec.get("city_or_pin", "")).lower()
        rec_state_raw = str(rec.get("state", "")).lower()
        rec_text_raw = str(rec.get("complaint_text", "")).lower()

        if ward_norm and normalize_ward(rec_ward_raw) == ward_norm:
            mask[i] = True
            continue

        if city_norm:
            if (
                city_norm in rec_ward_raw
                or city_norm in rec_city_raw
                or any(
                    re.search(rf"\b{re.escape(tok)}\b", rec_text_raw)
                    or tok in rec_ward_raw
                    or tok in rec_city_raw
                    for tok in tokens
                )
            ):
                mask[i] = True
                continue

        if not city_norm and not ward_norm and state_norm and state_norm == rec_state_raw:
            mask[i] = True

    return mask


def detect_script_language(text: str) -> str:
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn"
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "ta"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    if re.search(r"[\u0A80-\u0AFF]", text):
        return "gu"
    if re.search(r"[\u0C80-\u0CFF]", text):
        return "kn"
    if re.search(r"[\u0D00-\u0D7F]", text):
        return "ml"
    if re.search(r"[\u0A00-\u0A7F]", text):
        return "pa"
    if re.search(r"[\u0B00-\u0B7F]", text):
        return "or"
    if re.search(r"[\u0600-\u06FF]", text):
        return "ur"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi_mixed" if re.search(r"[a-zA-Z]{3,}", text) else "hi"
    return "en_hinglish"


def _find_taxonomy_path() -> Path | None:
    candidates = [
        PROJECT_ROOT / "data" / "sub_issues_and_hazards.json",
        BACKEND_DIR / "data" / "sub_issues_and_hazards.json",
        Path.cwd() / "data" / "sub_issues_and_hazards.json",
    ]
    for path in candidates:
        if path.exists():
            return path
    return None


# ---------------------------------------------------------------------------
# In-Memory Radar Store + Persistence
# ---------------------------------------------------------------------------
class RadarStore:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.embeddings: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.dept_centroids: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.dept_names: list[str] = []
        self.sub_issue_vecs: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.sub_issues_meta: list[dict[str, Any]] = []
        self.hazard_vecs: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.hazard_anchors: list[str] = []
        self.non_civic_vecs: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.demo_cache_vecs: np.ndarray = np.empty((0, 0), dtype=np.float32)
        self.demo_cache_meta: list[dict[str, Any]] = []
        self.demo_lookup: dict[str, int] = {}
        self.dept_info: dict[str, dict[str, Any]] = {}
        self.records: list[dict[str, Any]] = []
        self.id_to_index: dict[str, int] = {}
        self.live_state: dict[str, Any] = {
            "status_overrides": {},
            "resolution_notes": {},
            "upvotes": {},
            "new_complaints": [],
        }
        self.api_key: str = ""

    def load(self) -> None:
        load_dotenv(PROJECT_ROOT / ".env")
        load_dotenv(BACKEND_DIR / ".env")
        self.api_key = os.getenv("PARAM_API_KEY", "").strip()

        self.embeddings = np.load(STORE_DIR / "embeddings.npy").astype(np.float32)
        self.dept_centroids = np.load(STORE_DIR / "dept_centroids.npy").astype(np.float32)
        self.sub_issue_vecs = np.load(STORE_DIR / "sub_issue_vecs.npy").astype(np.float32)
        self.hazard_vecs = np.load(STORE_DIR / "hazard_vecs.npy").astype(np.float32)
        non_civic_path = STORE_DIR / "non_civic_vecs.npy"
        if non_civic_path.exists():
            self.non_civic_vecs = np.load(non_civic_path).astype(np.float32)
        self.demo_cache_vecs = np.load(STORE_DIR / "demo_cache.npy").astype(np.float32)

        with open(STORE_DIR / "dept_names.json", "r", encoding="utf-8") as f:
            self.dept_names = json.load(f)
        with open(STORE_DIR / "sub_issues_meta.json", "r", encoding="utf-8") as f:
            self.sub_issues_meta = json.load(f)
        with open(STORE_DIR / "demo_cache_meta.json", "r", encoding="utf-8") as f:
            self.demo_cache_meta = json.load(f)

        self.demo_lookup = {
            str(item["query_text"]).strip(): idx
            for idx, item in enumerate(self.demo_cache_meta)
        }

        taxonomy_path = _find_taxonomy_path()
        if taxonomy_path is not None:
            with open(taxonomy_path, "r", encoding="utf-8") as f:
                taxonomy = json.load(f)
            self.hazard_anchors = list(taxonomy.get("emergency_hazard_anchors", []))
            self.dept_info = {
                name: {
                    "code": info["code"],
                    "description": info["description"],
                    "sub_issues": info["sub_issues"],
                }
                for name, info in taxonomy["departments"].items()
            }
        else:
            grouped_subs: dict[str, list[dict[str, Any]]] = {d: [] for d in self.dept_names}
            for sub in self.sub_issues_meta:
                grouped_subs.setdefault(sub["department"], []).append(sub)
            self.dept_info = {
                name: {
                    "code": DEFAULT_DEPT_META.get(name, {}).get("code", "DEPT-GEN"),
                    "description": DEFAULT_DEPT_META.get(name, {}).get("description", ""),
                    "sub_issues": grouped_subs.get(name, []),
                }
                for name in self.dept_names
            }

        # Precompute reference corpus sub-issue & hazard metadata
        df = pd.read_parquet(STORE_DIR / "metadata.parquet")
        base_records = df.to_dict(orient="records")
        ref_hazards = (self.embeddings @ self.hazard_vecs.T).max(axis=1)

        # Map each department to its 4 sub-issue indices for fast assignment
        dept_to_sub_idx: dict[str, list[int]] = {d: [] for d in self.dept_names}
        for s_i, meta in enumerate(self.sub_issues_meta):
            dept_to_sub_idx.setdefault(meta["department"], []).append(s_i)

        self.records = []
        for idx, rec in enumerate(base_records):
            cid = str(rec["complaint_id"])
            dept = str(rec["department"])
            ward_str = str(rec["ward"])
            h_score = float(ref_hazards[idx])
            prio: Literal["CRITICAL", "HIGH", "ROUTINE"] = (
                "CRITICAL"
                if h_score >= EMERGENCY_CRITICAL_HAZARD
                else ("HIGH" if h_score >= EMERGENCY_HIGH_HAZARD else "ROUTINE")
            )
            sub_indices = dept_to_sub_idx.get(dept, [])
            if sub_indices:
                sub_scores = self.sub_issue_vecs[sub_indices] @ self.embeddings[idx]
                best_sub = self.sub_issues_meta[sub_indices[int(np.argmax(sub_scores))]]
            else:
                best_sub = {"id": "GEN-01", "title": dept, "sla": "48 Hours"}

            lat, lng = resolve_coordinates(
                city_or_pin=ward_str,
                complaint_text=str(rec["complaint_text"]),
                seed_key=cid,
            )

            self.records.append(
                {
                    "complaint_id": cid,
                    "citizen_name": "Reference Archive",
                    "complaint_text": str(rec["complaint_text"]),
                    "embed_text": str(rec["embed_text"]),
                    "language": str(rec["language"]),
                    "department": dept,
                    "sub_issue_id": best_sub["id"],
                    "sub_issue_title": best_sub["title"],
                    "sla": best_sub["sla"],
                    "priority": prio,
                    "hazard_score": round(h_score, 4),
                    "ward": ward_str,
                    "state": "",
                    "city_or_pin": ward_str,
                    "landmark": "",
                    "pincode": extract_pincode(ward_str),
                    "location_label": ward_str,
                    "lat": lat,
                    "lng": lng,
                    "date": str(rec["date"]),
                    "status": str(rec["status"]),
                    "umap_x": float(rec["umap_x"]),
                    "umap_y": float(rec["umap_y"]),
                    "upvotes": 0,
                    "source": "reference",
                }
            )
        self.id_to_index = {
            rec["complaint_id"]: idx for idx, rec in enumerate(self.records)
        }

        self._apply_or_seed_live_state()

    def _apply_or_seed_live_state(self) -> None:
        if LIVE_STATE_PATH.exists():
            with open(LIVE_STATE_PATH, "r", encoding="utf-8") as f:
                state = json.load(f)
        else:
            state = {"status_overrides": {}, "upvotes": {}, "new_complaints": []}

        # Seed 18 realistic Pan-India live grievances if live queue is empty
        if not state.get("new_complaints") and SEED_LIVE_PATH.exists():
            with open(SEED_LIVE_PATH, "r", encoding="utf-8") as f:
                state["new_complaints"] = json.load(f)
            self.live_state = {
                "status_overrides": dict(state.get("status_overrides", {})),
                "resolution_notes": dict(state.get("resolution_notes", {})),
                "upvotes": dict(state.get("upvotes", {})),
                "new_complaints": list(state["new_complaints"]),
            }
            self._save_live_state_locked()
        else:
            self.live_state = {
                "status_overrides": dict(state.get("status_overrides", {})),
                "resolution_notes": dict(state.get("resolution_notes", {})),
                "upvotes": dict(state.get("upvotes", {})),
                "new_complaints": list(state.get("new_complaints", [])),
            }

        new_vecs: list[np.ndarray] = []
        base_seed_ts = datetime(2026, 12, 16, 12, 0, 0, tzinfo=IST)
        for seed_pos, item in enumerate(self.live_state["new_complaints"]):
            cid = str(item["complaint_id"])
            if cid in self.id_to_index:
                continue
            vec = l2_normalize(np.asarray(item["embedding"], dtype=np.float32))
            new_vecs.append(vec)
            idx = len(self.records)
            city = str(item.get("city_or_pin", ""))
            st = str(item.get("state", ""))
            ward = str(item.get("ward", ""))
            landmark = str(item.get("landmark", ""))
            loc_label = str(
                item.get("location_label")
                or format_location_label(st, city, ward, landmark)
            )
            created_at = str(
                item.get("created_at")
                or (base_seed_ts - timedelta(hours=seed_pos * 2)).isoformat()
            )
            lat = item.get("lat")
            lng = item.get("lng")
            if lat is None or lng is None:
                lat, lng = resolve_coordinates(
                    city_or_pin=city or ward,
                    state=st,
                    complaint_text=str(item["complaint_text"]),
                    seed_key=cid,
                )

            self.records.append(
                {
                    "complaint_id": cid,
                    "citizen_name": str(item.get("citizen_name", "Anonymous")),
                    "complaint_text": str(item["complaint_text"]),
                    "embed_text": str(item.get("embed_text", item["complaint_text"])),
                    "language": str(item.get("language", "en_hinglish")),
                    "department": str(item["department"]),
                    "sub_issue_id": str(item.get("sub_issue_id", "")),
                    "sub_issue_title": str(item.get("sub_issue_title", "")),
                    "sla": str(item.get("sla", "48 Hours")),
                    "priority": str(item.get("priority", "ROUTINE")),
                    "hazard_score": float(item.get("hazard_score", 0.5)),
                    "ward": ward or loc_label,
                    "state": st,
                    "city_or_pin": city,
                    "landmark": landmark,
                    "pincode": str(item.get("pincode") or "").strip()
                    or extract_pincode(city, ward, landmark, loc_label),
                    "location_label": loc_label,
                    "lat": float(lat),
                    "lng": float(lng),
                    "date": str(item["date"]),
                    "created_at": created_at,
                    "status": safe_normalize_status(str(item.get("status", "Open"))),
                    "resolution_note": str(item.get("resolution_note", "")),
                    "resolved_at": str(item.get("resolved_at", "")),
                    "umap_x": float(item.get("umap_x", 0.0)),
                    "umap_y": float(item.get("umap_y", 0.0)),
                    "upvotes": int(item.get("upvotes", 0)),
                    "source": "live",
                }
            )
            self.id_to_index[cid] = idx

        if new_vecs:
            self.embeddings = np.vstack([self.embeddings, np.vstack(new_vecs)]).astype(
                np.float32
            )

        for cid, status in self.live_state["status_overrides"].items():
            idx = self.id_to_index.get(cid)
            if idx is not None:
                self.records[idx]["status"] = safe_normalize_status(str(status))

        for cid, note in self.live_state.get("resolution_notes", {}).items():
            idx = self.id_to_index.get(cid)
            if idx is not None:
                self.records[idx]["resolution_note"] = str(note)

        for cid, count in self.live_state["upvotes"].items():
            idx = self.id_to_index.get(cid)
            if idx is not None:
                self.records[idx]["upvotes"] = int(count)

    def get_scope_indices(self, scope: Literal["live", "all"]) -> list[int]:
        if scope == "all":
            return list(range(len(self.records)))
        return [
            idx
            for idx, rec in enumerate(self.records)
            if rec.get("source") == "live"
        ]

    def _save_live_state_locked(self) -> None:
        tmp_path = LIVE_STATE_PATH.with_suffix(".tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(self.live_state, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, LIVE_STATE_PATH)


store = RadarStore()


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.load()
    yield


app = FastAPI(
    title="Samadhan Setu API",
    version="2.0.0",
    description="Pan-India multilingual civic grievance intelligence powered strictly by BharatGen param2-embedding.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_no_store_headers(request: Any, call_next: Any) -> Any:
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# ---------------------------------------------------------------------------
# Embedding Helper (Cache-first + Live Param2 HTTPX with instruction & fallback)
# ---------------------------------------------------------------------------
async def get_query_embedding(
    text: str,
    instruction: str | None = PARAM_SEARCH_INSTRUCTION,
    allow_cache: bool = True,
) -> tuple[np.ndarray, bool]:
    clean = text.strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Complaint text cannot be empty.")

    if allow_cache:
        cached_idx = store.demo_lookup.get(clean)
        if cached_idx is not None:
            return store.demo_cache_vecs[cached_idx].copy(), True

    if not store.api_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "PARAM_API_KEY is not configured or the live API window has closed. "
                "Please test with the pre-cached multilingual demo chips from GET /api/demo-chips."
            ),
        )

    headers = {
        "Authorization": f"Bearer {store.api_key}",
        "Content-Type": "application/json",
    }
    payload: dict[str, Any] = {"model": PARAM_MODEL, "input": [clean]}
    if instruction:
        payload["instruction"] = instruction

    last_error = ""
    async with httpx.AsyncClient(timeout=20.0) as client:
        for attempt in range(3):
            try:
                resp = await client.post(PARAM_API_URL, headers=headers, json=payload)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                if attempt < 2:
                    await asyncio.sleep(0.6 * (attempt + 1))
                    continue
                raise HTTPException(
                    status_code=503,
                    detail=(
                        "BharatGen param2-embedding API is currently unreachable. "
                        "Please test with the pre-cached multilingual demo chips from GET /api/demo-chips."
                    ),
                ) from exc

            if resp.status_code == 200:
                data = resp.json().get("data", [])
                if not data:
                    raise HTTPException(
                        status_code=502,
                        detail="BharatGen param2-embedding API returned an empty embedding payload.",
                    )
                vec = l2_normalize(np.asarray(data[0]["embedding"], dtype=np.float32))
                return vec, False

            # Safe fallback if endpoint rejects unrecognized `instruction` field
            if resp.status_code in (400, 422) and "instruction" in payload:
                payload.pop("instruction", None)
                continue

            if resp.status_code in (401, 402, 403, 429):
                raise HTTPException(
                    status_code=503,
                    detail=(
                        f"BharatGen param2-embedding API returned HTTP {resp.status_code} "
                        "(authentication or quota window exhausted). Please test with the "
                        "pre-cached multilingual demo chips from GET /api/demo-chips."
                    ),
                )

            last_error = f"HTTP {resp.status_code}: {resp.text[:200]}"
            if resp.status_code >= 500 and attempt < 2:
                await asyncio.sleep(0.6 * (attempt + 1))
                continue
            break

    raise HTTPException(
        status_code=503,
        detail=(
            f"BharatGen param2-embedding API error ({last_error}). "
            "Please test with the pre-cached multilingual demo chips from GET /api/demo-chips."
        ),
    )


# ---------------------------------------------------------------------------
# Cluster Computation Helper
# ---------------------------------------------------------------------------
def _cluster_group(
    embeddings_subset: np.ndarray,
    threshold: float,
) -> list[list[int]]:
    n = embeddings_subset.shape[0]
    if n < 2:
        return []
    sims = embeddings_subset @ embeddings_subset.T
    dist_matrix = np.clip(1.0 - sims, 0.0, 2.0)
    labels = AgglomerativeClustering(
        n_clusters=None,
        distance_threshold=1.0 - threshold,
        metric="precomputed",
        linkage="average",
    ).fit_predict(dist_matrix)

    groups: dict[int, list[int]] = {}
    for local_idx, label in enumerate(labels):
        groups.setdefault(int(label), []).append(local_idx)
    return [grp for grp in groups.values() if len(grp) >= 2]


def compute_surge_clusters(
    threshold: float,
    scope: Literal["live", "all"] = "live",
    geo_scope: Literal["pan_india", "local", "same_city", "same_pin"] = "pan_india",
    same_sub_issue: bool = False,
) -> list[ClusterSummary]:
    with store.lock:
        indices = store.get_scope_indices(scope)
        if len(indices) < 2:
            return []
        scoped_embeddings = store.embeddings[indices]
        scoped_records = [store.records[i] for i in indices]
        hazard_vecs = store.hazard_vecs

    def _sub_issue_key(rec: dict[str, Any]) -> tuple[str, str]:
        return (
            str(rec.get("department", "")),
            str(rec.get("sub_issue_id") or rec.get("sub_issue_title") or ""),
        )

    def _cluster_bucket(bucket_indices: list[int]) -> list[list[int]]:
        if len(bucket_indices) < 2:
            return []
        if same_sub_issue:
            sub_buckets: dict[tuple[str, str], list[int]] = {}
            for idx in bucket_indices:
                sub_buckets.setdefault(_sub_issue_key(scoped_records[idx]), []).append(
                    idx
                )
            grouped: list[list[int]] = []
            for sb in sub_buckets.values():
                if len(sb) < 2:
                    continue
                for grp in _cluster_group(scoped_embeddings[sb], threshold):
                    grouped.append([sb[g] for g in grp])
            return grouped
        return [
            [bucket_indices[g] for g in grp]
            for grp in _cluster_group(scoped_embeddings[bucket_indices], threshold)
        ]

    multi_groups: list[list[int]] = []
    if geo_scope in ("local", "same_city"):
        buckets: dict[str, list[int]] = {}
        for local_i, rec in enumerate(scoped_records):
            key = (
                rec.get("city_or_pin", "").strip().lower()
                or rec.get("location_label", "").strip().lower()
                or "pan-india"
            )
            buckets.setdefault(key, []).append(local_i)
        for bucket_indices in buckets.values():
            multi_groups.extend(_cluster_bucket(bucket_indices))
    elif geo_scope == "same_pin":
        pin_buckets: dict[str, list[int]] = {}
        for local_i, rec in enumerate(scoped_records):
            pin = get_record_pincode(rec)
            if not pin:
                continue
            pin_buckets.setdefault(pin, []).append(local_i)
        for bucket_indices in pin_buckets.values():
            multi_groups.extend(_cluster_bucket(bucket_indices))
    else:
        multi_groups = _cluster_bucket(list(range(len(scoped_records))))

    multi_groups.sort(key=len, reverse=True)

    summaries: list[ClusterSummary] = []
    for cluster_rank, grp in enumerate(multi_groups[:12], start=1):
        cluster_vecs = scoped_embeddings[grp]
        mean_vec = l2_normalize(cluster_vecs.mean(axis=0))
        medoid_local = int(np.argmax(cluster_vecs @ mean_vec))
        medoid_idx = grp[medoid_local]
        medoid_vec = scoped_embeddings[medoid_idx]

        dept_counts = Counter(scoped_records[i]["department"] for i in grp)
        sub_issue_counts = Counter(
            scoped_records[i].get("sub_issue_title", "")
            for i in grp
            if scoped_records[i].get("sub_issue_title")
        )
        loc_counts = Counter(scoped_records[i]["location_label"] for i in grp)
        lang_counts = Counter(scoped_records[i]["language"] for i in grp)
        grp_statuses = [scoped_records[i]["status"] for i in grp]
        pin_set = {
            p
            for p in (get_record_pincode(scoped_records[i]) for i in grp)
            if p is not None
        }
        cluster_pincode = next(iter(pin_set)) if len(pin_set) == 1 else None

        locations = [loc for loc, _ in loc_counts.most_common()]
        if len(locations) > 1:
            location_label = f"Multi-City ({len(locations)} locations)"
        else:
            location_label = locations[0] if locations else "Pan-India"

        max_hazard = float(np.max(hazard_vecs @ cluster_vecs.T))
        medoid_hazard = float(np.max(hazard_vecs @ medoid_vec))
        is_emergency = bool(
            max(max_hazard, medoid_hazard) >= EMERGENCY_CRITICAL_HAZARD
        )

        # Up to 5 member snippets (medoid first, then rest)
        ordered_grp = [medoid_idx] + [i for i in grp if i != medoid_idx]
        members = [
            ClusterMember(
                complaint_id=scoped_records[i]["complaint_id"],
                language=scoped_records[i]["language"],
                location=scoped_records[i]["location_label"],
                complaint_text=scoped_records[i]["complaint_text"],
            )
            for i in ordered_grp[:5]
        ]

        summaries.append(
            ClusterSummary(
                cluster_id=f"CLU-{cluster_rank:02d}",
                medoid_text=scoped_records[medoid_idx]["complaint_text"],
                department=dept_counts.most_common(1)[0][0],
                sub_issue=(
                    sub_issue_counts.most_common(1)[0][0]
                    if sub_issue_counts
                    else None
                ),
                top_ward=location_label,
                location_label=location_label,
                locations=locations,
                pincode=cluster_pincode,
                count=len(grp),
                languages=dict(lang_counts.most_common()),
                status=derive_group_status(grp_statuses),
                complaint_ids=[scoped_records[i]["complaint_id"] for i in grp],
                members=members,
                is_emergency=is_emergency,
            )
        )

    return summaries


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.api_route("/api/ping", methods=["GET", "HEAD"])
def ping() -> dict[str, Any]:
    with store.lock:
        total = len(store.records)
        live = len(store.get_scope_indices("live"))
    return {"status": "ok", "indexed_complaints": total, "live_complaints": live}


@app.get("/api/demo-chips")
def get_demo_chips() -> list[dict[str, Any]]:
    return store.demo_cache_meta


@app.get("/api/pincode/{pin}")
def lookup_pincode(pin: str) -> dict[str, Any]:
    clean_pin = pin.strip()
    if not PINCODE_LOOKUP_RE.match(clean_pin):
        raise HTTPException(
            status_code=400,
            detail="Invalid Indian PIN code. Must be 6 digits starting with 1-9.",
        )

    pins = PINCODE_STORE.get("pins", {})
    if not pins:
        raise HTTPException(
            status_code=503,
            detail="Offline India Post pincode directory is not loaded.",
        )

    entry = pins.get(clean_pin)
    if entry is None:
        raise HTTPException(
            status_code=404,
            detail=f"PIN code {clean_pin} not found in directory.",
        )

    dist_idx, state_idx, areas = entry
    districts = PINCODE_STORE.get("districts", [])
    states = PINCODE_STORE.get("states", [])
    district = (
        districts[dist_idx]
        if isinstance(dist_idx, int) and 0 <= dist_idx < len(districts)
        else ""
    )
    state = (
        states[state_idx]
        if isinstance(state_idx, int) and 0 <= state_idx < len(states)
        else ""
    )
    return {
        "found": True,
        "pincode": clean_pin,
        "district": district,
        "state": state,
        "areas": list(areas or []),
        "source": PINCODE_STORE.get("meta", {}).get(
            "source", "India Post All-India Pincode Directory"
        ),
    }


@app.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze_complaint(req: AnalyzeRequest) -> AnalyzeResponse:
    if not req.text.strip():
        raise HTTPException(
            status_code=400,
            detail="Please describe the grievance before continuing.",
        )

    submitted_pin = extract_pincode(
        req.pincode, req.city_or_pin, req.landmark, req.ward, req.text
    )
    if req.submit and not submitted_pin:
        raise HTTPException(
            status_code=400,
            detail="A valid 6-digit Indian PIN code is required to submit a grievance.",
        )

    q_vec, used_demo_cache = await get_query_embedding(req.text)

    dept_scores = store.dept_centroids @ q_vec
    ranked_dept_idx = np.argsort(-dept_scores)
    top_departments: list[DepartmentPrediction] = []
    for idx in ranked_dept_idx[:3]:
        name = store.dept_names[int(idx)]
        score = float(dept_scores[int(idx)])
        top_departments.append(
            DepartmentPrediction(
                department=name,
                code=store.dept_info[name]["code"],
                confidence=round(max(0.0, score) * 100.0, 2),
                score=round(score, 4),
            )
        )

    top_dept_score = float(dept_scores[int(ranked_dept_idx[0])])
    personal_score = (
        float(np.max(store.non_civic_vecs @ q_vec))
        if store.non_civic_vecs.size > 0
        else 0.0
    )
    is_out_of_scope = (
        top_dept_score < OUT_OF_SCOPE_THRESHOLD or personal_score > top_dept_score
    )

    if is_out_of_scope:
        winning_dept = "General Helpdesk (Manual Triage)"
        winning_code = "DEPT-TRIAGE"
        sub_issue_match: SubIssueMatch | None = None
        rejection_reason: str | None = (
            "This appears to be a personal or non-civic query rather than a public service grievance."
        )
    else:
        winning_dept = store.dept_names[int(ranked_dept_idx[0])]
        winning_code = store.dept_info[winning_dept]["code"]
        rejection_reason = None

        dept_sub_indices = [
            i
            for i, meta in enumerate(store.sub_issues_meta)
            if meta["department"] == winning_dept
        ]
        sub_scores = store.sub_issue_vecs[dept_sub_indices] @ q_vec
        best_local = int(np.argmax(sub_scores))
        best_sub_idx = dept_sub_indices[best_local]
        best_sub_meta = store.sub_issues_meta[best_sub_idx]
        sub_issue_match = SubIssueMatch(
            id=best_sub_meta["id"],
            title=best_sub_meta["title"],
            sla=best_sub_meta["sla"],
            confidence=round(max(0.0, float(sub_scores[best_local])) * 100.0, 2),
        )

    hazard_sims = store.hazard_vecs @ q_vec
    best_hazard_idx = int(np.argmax(hazard_sims))
    hazard_score = float(hazard_sims[best_hazard_idx])

    with store.lock:
        embeddings = store.embeddings
        records = list(store.records)

    true_sims = embeddings @ q_vec
    same_loc_mask = compute_same_location_mask(
        records=records,
        state=req.state,
        city_or_pin=req.city_or_pin,
        ward=req.ward,
    )
    ward_duplicates = int(np.sum((true_sims >= req.threshold) & same_loc_mask))
    national_duplicates = int(np.sum(true_sims >= req.threshold))

    if is_out_of_scope:
        priority: Literal["CRITICAL", "HIGH", "ROUTINE"] = "ROUTINE"
    elif hazard_score >= EMERGENCY_CRITICAL_HAZARD or ward_duplicates >= 4:
        priority = "CRITICAL"
    elif hazard_score >= EMERGENCY_HIGH_HAZARD or ward_duplicates >= 2:
        priority = "HIGH"
    else:
        priority = "ROUTINE"

    ranking_scores = true_sims + (same_loc_mask.astype(np.float32) * 0.03)
    candidate_idx = np.argsort(-ranking_scores)[:40]
    twins: list[TwinComplaint] = []
    seen_texts: set[str] = set()
    for idx in candidate_idx:
        rec = records[int(idx)]
        norm_text = re.sub(r"\s+", " ", rec["complaint_text"].strip().lower())
        if norm_text in seen_texts:
            continue
        seen_texts.add(norm_text)
        twins.append(
            TwinComplaint(
                complaint_id=rec["complaint_id"],
                complaint_text=rec["complaint_text"],
                language=rec["language"],
                department=rec["department"],
                ward=rec["location_label"],
                status=rec["status"],
                upvotes=int(rec.get("upvotes", 0)),
                similarity=round(max(0.0, float(true_sims[int(idx)])) * 100.0, 2),
                same_ward=bool(same_loc_mask[int(idx)]),
            )
        )
        if len(twins) >= 5:
            break

    submitted = False
    ticket_id: str | None = None
    submitted_created_at: str | None = None
    location_label = format_location_label(
        state=req.state,
        city_or_pin=req.city_or_pin,
        ward=req.ward,
        landmark=req.landmark,
    )
    if req.submit and not is_out_of_scope and sub_issue_match is not None:
        # Store unconditioned document embedding to match pre-indexed store embeddings
        doc_vec, _ = await get_query_embedding(
            req.text, instruction=None, allow_cache=True
        )
        with store.lock:
            new_seq = len(store.live_state["new_complaints"]) + 1
            now_ist = datetime.now(IST)
            today_str = now_ist.date().isoformat()
            created_at = now_ist.isoformat()
            submitted_created_at = created_at
            ticket_id = f"JV-{today_str.replace('-', '')}-{new_seq:04d}"
            while ticket_id in store.id_to_index:
                new_seq += 1
                ticket_id = f"JV-{today_str.replace('-', '')}-{new_seq:04d}"

            neighbor_idx = np.argsort(-(store.embeddings @ doc_vec))[:5]
            weights = np.maximum(store.embeddings[neighbor_idx] @ doc_vec, 1e-4)
            weights = weights / weights.sum()
            umap_x = float(
                sum(
                    store.records[int(i)]["umap_x"] * float(w)
                    for i, w in zip(neighbor_idx, weights)
                )
            )
            umap_y = float(
                sum(
                    store.records[int(i)]["umap_y"] * float(w)
                    for i, w in zip(neighbor_idx, weights)
                )
            )

            clean_text = req.text.strip()
            lang = detect_script_language(clean_text)
            lat, lng = resolve_coordinates(
                city_or_pin=req.city_or_pin or req.ward,
                state=req.state,
                complaint_text=clean_text,
                seed_key=ticket_id,
            )

            new_record = {
                "complaint_id": ticket_id,
                "citizen_name": req.citizen_name.strip() or "Anonymous",
                "complaint_text": clean_text,
                "embed_text": clean_text,
                "language": lang,
                "department": winning_dept,
                "sub_issue_id": sub_issue_match.id,
                "sub_issue_title": sub_issue_match.title,
                "sla": sub_issue_match.sla,
                "priority": priority,
                "hazard_score": round(hazard_score, 4),
                "ward": location_label,
                "state": req.state.strip(),
                "city_or_pin": req.city_or_pin.strip(),
                "landmark": req.landmark.strip(),
                "pincode": submitted_pin,
                "location_label": location_label,
                "lat": lat,
                "lng": lng,
                "date": today_str,
                "created_at": created_at,
                "status": "Open",
                "resolution_note": "",
                "umap_x": umap_x,
                "umap_y": umap_y,
                "upvotes": 0,
                "source": "live",
            }

            idx = len(store.records)
            store.records.append(new_record)
            store.id_to_index[ticket_id] = idx
            store.embeddings = np.vstack(
                [store.embeddings, doc_vec.reshape(1, -1)]
            ).astype(np.float32)

            persisted = dict(new_record)
            persisted["embedding"] = [float(x) for x in doc_vec.tolist()]
            store.live_state["new_complaints"].append(persisted)
            store._save_live_state_locked()
            submitted = True

    explainability = ExplainabilityPayload(
        top_departments=[
            ExplainabilityDeptScore(
                department=d.department,
                score=d.score,
            )
            for d in top_departments[:3]
        ],
        matched_hazard=(
            MatchedHazard(
                code=sub_issue_match.id if sub_issue_match else f"HAZ-{best_hazard_idx + 1:02d}",
                label=(
                    store.hazard_anchors[best_hazard_idx][:72]
                    if best_hazard_idx < len(store.hazard_anchors)
                    else "Critical Civic Safety Hazard"
                ),
                score=round(hazard_score, 4),
            )
            if (not is_out_of_scope and priority == "CRITICAL")
            else None
        ),
        out_of_scope_reason=(
            f"Non-Civic Query {personal_score * 100:.1f}% vs. Top Department {top_dept_score * 100:.1f}% (Civic Threshold 62.0%)."
            if is_out_of_scope
            else None
        ),
    )

    return AnalyzeResponse(
        department=winning_dept,
        department_code=winning_code,
        is_out_of_scope=is_out_of_scope,
        rejection_reason=rejection_reason,
        priority=priority,
        hazard_score=round(hazard_score, 4),
        personal_score=round(personal_score, 4),
        ward_duplicates=ward_duplicates,
        national_duplicates=national_duplicates,
        top_departments=top_departments,
        sub_issue=sub_issue_match,
        twins=twins,
        explainability=explainability,
        submitted=submitted,
        ticket_id=ticket_id,
        created_at=submitted_created_at,
        used_demo_cache=used_demo_cache,
    )


@app.post("/api/confirm-issue", response_model=ConfirmIssueResponse)
def confirm_issue(req: ConfirmIssueRequest) -> ConfirmIssueResponse:
    cid = req.complaint_id.strip()
    with store.lock:
        idx = store.id_to_index.get(cid)
        if idx is None:
            raise HTTPException(
                status_code=404, detail=f"Complaint '{cid}' not found."
            )
        current_upvotes = int(store.records[idx].get("upvotes", 0))
        if req.action == "remove":
            updated_upvotes = max(0, current_upvotes - 1)
        else:
            updated_upvotes = current_upvotes + 1

        store.records[idx]["upvotes"] = updated_upvotes
        store.live_state["upvotes"][cid] = updated_upvotes

        for item in store.live_state["new_complaints"]:
            if item["complaint_id"] == cid:
                item["upvotes"] = updated_upvotes
                break

        store._save_live_state_locked()

    return ConfirmIssueResponse(complaint_id=cid, upvotes=updated_upvotes)


@app.get("/api/clusters", response_model=list[ClusterSummary])
def get_clusters(
    threshold: float = Query(0.80, ge=0.70, le=0.95),
    scope: Literal["live", "all"] = Query("live"),
    geo_scope: Literal["pan_india", "local", "same_city", "same_pin"] = Query(
        "pan_india"
    ),
    same_sub_issue: bool = Query(False),
) -> list[ClusterSummary]:
    return compute_surge_clusters(
        threshold,
        scope=scope,
        geo_scope=geo_scope,
        same_sub_issue=same_sub_issue,
    )


@app.get("/api/urgent", response_model=list[UrgentTicket])
def get_urgent_queue(
    scope: Literal["live", "all"] = Query("live"),
    department: str = Query("All"),
    sort: Literal["urgency", "newest"] = Query("urgency"),
    pincode: str = Query(""),
) -> list[UrgentTicket]:
    dept_filter = department.strip()
    clean_pin = pincode.strip()
    if clean_pin and not PINCODE_LOOKUP_RE.match(clean_pin):
        raise HTTPException(
            status_code=400,
            detail="Invalid Indian PIN code filter. Must be 6 digits starting with 1-9.",
        )

    with store.lock:
        indices = store.get_scope_indices(scope)
        items = [store.records[i] for i in indices]

    if dept_filter and dept_filter.lower() != "all":
        items = [
            rec
            for rec in items
            if rec["department"].lower() == dept_filter.lower()
        ]

    if clean_pin:
        items = [
            rec
            for rec in items
            if get_record_pincode(rec) == clean_pin
        ]

    indexed = list(enumerate(items))
    if sort == "newest":
        indexed.sort(
            key=lambda pair: (
                _parse_ts_epoch(str(pair[1].get("created_at", ""))),
                pair[0],
            ),
            reverse=True,
        )
    else:
        indexed.sort(
            key=lambda pair: (
                PRIORITY_ORDER.get(pair[1].get("priority", "ROUTINE"), 2),
                -float(pair[1].get("hazard_score", 0.0)),
                -_parse_ts_epoch(str(pair[1].get("created_at", ""))),
                -pair[0],
            )
        )

    return [
        UrgentTicket(
            complaint_id=rec["complaint_id"],
            citizen_name=rec.get("citizen_name", "Anonymous"),
            complaint_text=rec["complaint_text"],
            language=rec["language"],
            department=rec["department"],
            sub_issue_id=rec.get("sub_issue_id", ""),
            sub_issue_title=rec.get("sub_issue_title", ""),
            sla=rec.get("sla", "48 Hours"),
            priority=rec.get("priority", "ROUTINE"),
            hazard_score=float(rec.get("hazard_score", 0.0)),
            state=rec.get("state", ""),
            city_or_pin=rec.get("city_or_pin", ""),
            landmark=rec.get("landmark", ""),
            pincode=get_record_pincode(rec),
            location_label=rec.get("location_label", rec["ward"]),
            status=rec["status"],
            date=rec["date"],
            created_at=str(rec.get("created_at", "")),
            upvotes=int(rec.get("upvotes", 0)),
            lat=float(rec.get("lat", 22.5)),
            lng=float(rec.get("lng", 79.0)),
        )
        for _, rec in indexed[:60]
    ]


@app.get("/api/department/{dept_name}", response_model=DepartmentDetailResponse)
def get_department_detail(
    dept_name: str,
    scope: Literal["live", "all"] = Query("live"),
) -> DepartmentDetailResponse:
    matched_name: str | None = None
    target = dept_name.strip().lower()
    for name, info in store.dept_info.items():
        if name.lower() == target or info["code"].lower() == target:
            matched_name = name
            break

    if matched_name is None:
        raise HTTPException(
            status_code=404, detail=f"Unknown department: '{dept_name}'."
        )

    dept_meta = store.dept_info[matched_name]
    dept_idx = store.dept_names.index(matched_name)
    dept_centroid = store.dept_centroids[dept_idx]

    with store.lock:
        scope_set = set(store.get_scope_indices(scope))
        indices = [
            i
            for i, rec in enumerate(store.records)
            if i in scope_set and rec["department"] == matched_name
        ]
        records_snapshot = [store.records[i] for i in indices]
        dept_vecs = (
            store.embeddings[indices]
            if indices
            else np.empty((0, 0), dtype=np.float32)
        )

    dept_sub_indices = [
        i
        for i, meta in enumerate(store.sub_issues_meta)
        if meta["department"] == matched_name
    ]

    total_tickets = len(records_snapshot)
    if total_tickets == 0:
        empty_breakdown = [
            SubIssueBreakdownItem(
                id=store.sub_issues_meta[s_i]["id"],
                title=store.sub_issues_meta[s_i]["title"],
                sla=store.sub_issues_meta[s_i]["sla"],
                ticket_count=0,
                percentage=0.0,
                issues=[],
                hotspots=[],
            )
            for s_i in dept_sub_indices
        ]
        return DepartmentDetailResponse(
            department=matched_name,
            code=dept_meta["code"],
            description=dept_meta["description"],
            total_tickets=0,
            emergency_count=0,
            routine_count=0,
            sub_issue_breakdown=empty_breakdown,
            ward_hotspots=[],
            top_medoids=[],
        )

    hazard_scores = (dept_vecs @ store.hazard_vecs.T).max(axis=1)
    emergency_count = int(np.sum(hazard_scores >= EMERGENCY_CRITICAL_HAZARD))
    routine_count = total_tickets - emergency_count

    sub_sims = dept_vecs @ store.sub_issue_vecs[dept_sub_indices].T
    best_sub_local = np.argmax(sub_sims, axis=1)

    grouped_by_sub: dict[int, list[dict[str, Any]]] = {
        pos: [] for pos in range(len(dept_sub_indices))
    }
    for rec_pos, local_sub_pos in enumerate(best_sub_local):
        grouped_by_sub[int(local_sub_pos)].append(records_snapshot[rec_pos])

    sub_issue_breakdown: list[SubIssueBreakdownItem] = []
    for local_pos, sub_idx in enumerate(dept_sub_indices):
        meta = store.sub_issues_meta[sub_idx]
        matched_recs = grouped_by_sub[local_pos]
        count = len(matched_recs)
        sub_loc_counts = Counter(rec["location_label"] for rec in matched_recs)
        sub_hotspots = [
            WardHotspot(ward=loc, count=cnt)
            for loc, cnt in sub_loc_counts.most_common(6)
        ]
        sub_tickets = [
            SubIssueCitizenTicket(
                complaint_id=rec["complaint_id"],
                citizen_name=rec.get("citizen_name", "Anonymous"),
                complaint_text=rec["complaint_text"],
                language=rec["language"],
                location_label=rec["location_label"],
                pincode=get_record_pincode(rec),
                priority=rec.get("priority", "ROUTINE"),
                status=rec["status"],
                created_at=str(rec.get("created_at", "")),
            )
            for rec in sorted(
                matched_recs,
                key=lambda r: PRIORITY_ORDER.get(r.get("priority", "ROUTINE"), 2),
            )[:25]
        ]
        sub_issue_breakdown.append(
            SubIssueBreakdownItem(
                id=meta["id"],
                title=meta["title"],
                sla=meta["sla"],
                ticket_count=count,
                percentage=round((count / total_tickets) * 100.0, 1),
                issues=sub_tickets,
                hotspots=sub_hotspots,
            )
        )

    loc_counts = Counter(rec["location_label"] for rec in records_snapshot)
    ward_hotspots = [
        WardHotspot(ward=loc, count=cnt) for loc, cnt in loc_counts.most_common(6)
    ]

    centroid_sims = dept_vecs @ dept_centroid
    top3_local = np.argsort(-centroid_sims)[:3]
    top_medoids: list[DepartmentMedoid] = []
    for local_i in top3_local:
        rec = records_snapshot[int(local_i)]
        top_medoids.append(
            DepartmentMedoid(
                complaint_id=rec["complaint_id"],
                complaint_text=rec["complaint_text"],
                language=rec["language"],
                ward=rec["location_label"],
                status=rec["status"],
                similarity=round(float(centroid_sims[int(local_i)]) * 100.0, 2),
                created_at=str(rec.get("created_at", "")),
            )
        )

    return DepartmentDetailResponse(
        department=matched_name,
        code=dept_meta["code"],
        description=dept_meta["description"],
        total_tickets=total_tickets,
        emergency_count=emergency_count,
        routine_count=routine_count,
        sub_issue_breakdown=sub_issue_breakdown,
        ward_hotspots=ward_hotspots,
        top_medoids=top_medoids,
    )


@app.post("/api/update-status", response_model=UpdateStatusResponse)
def update_status(req: UpdateStatusRequest) -> UpdateStatusResponse:
    canonical_status = normalize_status(req.status)
    updated_ids: list[str] = []
    not_found_ids: list[str] = []

    with store.lock:
        for raw_id in dict.fromkeys(r.strip() for r in req.complaint_ids if r.strip()):
            idx = store.id_to_index.get(raw_id)
            if idx is None:
                not_found_ids.append(raw_id)
                continue
            store.records[idx]["status"] = canonical_status
            store.live_state["status_overrides"][raw_id] = canonical_status
            if canonical_status in ("Open", "In Progress"):
                store.records[idx]["resolution_note"] = ""
                store.records[idx]["resolved_at"] = ""
                store.live_state.get("resolution_notes", {}).pop(raw_id, None)
            else:
                store.records[idx]["resolved_at"] = datetime.now(IST).isoformat()
            updated_ids.append(raw_id)

        if updated_ids:
            updated_set = set(updated_ids)
            for item in store.live_state["new_complaints"]:
                if item["complaint_id"] in updated_set:
                    item["status"] = canonical_status
                    if canonical_status in ("Open", "In Progress"):
                        item["resolution_note"] = ""
                        item["resolved_at"] = ""
                    else:
                        item["resolved_at"] = store.records[
                            store.id_to_index[item["complaint_id"]]
                        ].get("resolved_at", "")
            store._save_live_state_locked()

    if not updated_ids:
        raise HTTPException(
            status_code=404,
            detail=f"None of the provided complaint_ids were found: {not_found_ids}",
        )

    return UpdateStatusResponse(
        status=canonical_status,
        updated_count=len(updated_ids),
        updated_ids=updated_ids,
        not_found_ids=not_found_ids,
    )


def compute_live_kpis(scope: Literal["live", "all"] = "live") -> dict[str, Any]:
    with store.lock:
        indices = store.get_scope_indices(scope)
        records = [store.records[i] for i in indices]
        embeddings = (
            store.embeddings[indices]
            if indices
            else np.empty((0, 0), dtype=np.float32)
        )
        hazard_vecs = store.hazard_vecs
        dept_names = list(store.dept_names)

    total_complaints = len(records)
    languages_bridged = len({rec["language"] for rec in records})
    norm_statuses = [safe_normalize_status(str(rec.get("status", "Open"))) for rec in records]
    open_tickets = sum(1 for s in norm_statuses if s == "Open")
    in_progress_tickets = sum(1 for s in norm_statuses if s == "In Progress")
    resolved_tickets = sum(1 for s in norm_statuses if s == "Resolved")

    if total_complaints > 0:
        hazard_scores = (embeddings @ hazard_vecs.T).max(axis=1)
        is_crit_flags = [
            (rec.get("priority") == "CRITICAL")
            or (float(hazard_scores[i]) >= EMERGENCY_CRITICAL_HAZARD)
            for i, rec in enumerate(records)
        ]
        critical_total = sum(1 for flag in is_crit_flags if flag)
        critical_active = sum(
            1
            for flag, st in zip(is_crit_flags, norm_statuses)
            if flag and st != "Resolved"
        )
    else:
        critical_total = 0
        critical_active = 0

    dept_counter = Counter(rec["department"] for rec in records)
    department_counts = {name: int(dept_counter.get(name, 0)) for name in dept_names}

    active_surges = 0
    total_clusters = 0
    if total_complaints >= 2:
        sims = embeddings @ embeddings.T
        dist_matrix = np.clip(1.0 - sims, 0.0, 2.0)
        labels = AgglomerativeClustering(
            n_clusters=None,
            distance_threshold=0.20,
            metric="precomputed",
            linkage="average",
        ).fit_predict(dist_matrix)
        clusters_by_label: dict[int, list[int]] = {}
        for pos, lbl in enumerate(labels):
            clusters_by_label.setdefault(int(lbl), []).append(pos)
        for member_positions in clusters_by_label.values():
            if len(member_positions) >= 2:
                total_clusters += 1
                if any(norm_statuses[p] != "Resolved" for p in member_positions):
                    active_surges += 1

    return {
        "scope": scope,
        "total_complaints": total_complaints,
        "total_grievances": total_complaints,
        "open_tickets": open_tickets,
        "in_progress_tickets": in_progress_tickets,
        "resolved_tickets": resolved_tickets,
        "resolved_count": resolved_tickets,
        "critical_active": critical_active,
        "critical_total": critical_total,
        "critical_emergencies": critical_active,
        "active_surges": active_surges,
        "total_clusters": total_clusters,
        "languages_bridged": languages_bridged,
        "department_counts": department_counts,
    }


@app.patch("/api/tickets/status", response_model=TicketStatusPatchResponse)
def patch_tickets_status(req: TicketStatusPatchRequest) -> TicketStatusPatchResponse:
    canonical_status = normalize_status(req.status)
    note = req.resolution_note.strip()
    deduped_ids = list(dict.fromkeys(r.strip() for r in req.ticket_ids if r.strip()))
    if not deduped_ids:
        raise HTTPException(status_code=400, detail="At least one ticket_id is required.")

    updated_ids: list[str] = []
    missing_ids: list[str] = []
    updated_tickets: list[dict[str, Any]] = []
    now_iso = datetime.now(IST).isoformat() if canonical_status == "Resolved" else ""

    with store.lock:
        for cid in deduped_ids:
            idx = store.id_to_index.get(cid)
            if idx is None:
                missing_ids.append(cid)
                continue
            store.records[idx]["status"] = canonical_status
            store.live_state["status_overrides"][cid] = canonical_status

            if canonical_status == "Resolved":
                store.records[idx]["resolved_at"] = now_iso
                if note:
                    store.records[idx]["resolution_note"] = note
                    store.live_state.setdefault("resolution_notes", {})[cid] = note
            else:
                store.records[idx]["resolution_note"] = ""
                store.records[idx]["resolved_at"] = ""
                store.live_state.get("resolution_notes", {}).pop(cid, None)

            updated_ids.append(cid)
            updated_tickets.append(
                {
                    "complaint_id": cid,
                    "status": canonical_status,
                    "resolution_note": str(store.records[idx].get("resolution_note", "")),
                    "resolved_at": str(store.records[idx].get("resolved_at", "")),
                }
            )

        if updated_ids:
            updated_set = set(updated_ids)
            for item in store.live_state["new_complaints"]:
                cid = item["complaint_id"]
                if cid in updated_set:
                    item["status"] = canonical_status
                    if canonical_status == "Resolved":
                        item["resolved_at"] = now_iso
                        if note:
                            item["resolution_note"] = note
                    else:
                        item["resolution_note"] = ""
                        item["resolved_at"] = ""
            store._save_live_state_locked()

    if not updated_ids:
        raise HTTPException(
            status_code=404,
            detail="None of the provided ticket_ids were found.",
        )

    return TicketStatusPatchResponse(
        updated_count=len(updated_ids),
        status=canonical_status,
        ticket_ids=updated_ids,
        missing_ids=missing_ids,
        kpis=compute_live_kpis("live"),
        updated_tickets=updated_tickets,
    )


@app.get("/api/tickets/{ticket_id}", response_model=TicketDetailResponse)
def get_ticket_detail(ticket_id: str) -> TicketDetailResponse:
    cid = ticket_id.strip()
    with store.lock:
        idx = store.id_to_index.get(cid)
        if idx is None:
            raise HTTPException(
                status_code=404, detail=f"Ticket '{cid}' not found."
            )
        rec = store.records[idx]
        q_vec = store.embeddings[idx]
        live_indices = store.get_scope_indices("live")
        if idx in live_indices and len(live_indices) > 1:
            sims = store.embeddings[live_indices] @ q_vec
            cluster_size = int(np.sum(sims >= 0.80))
        else:
            cluster_size = 1

    return TicketDetailResponse(
        ticket_id=rec["complaint_id"],
        status=rec.get("status", "Open"),
        department=rec["department"],
        severity=rec.get("priority", "ROUTINE"),
        location=rec.get("location_label", rec["ward"]),
        pincode=get_record_pincode(rec),
        created_at=str(rec.get("created_at") or rec.get("date", "")),
        resolution_note=str(rec.get("resolution_note", "")),
        cluster_size=max(1, cluster_size),
    )


@app.get("/api/semantic-map")
def get_semantic_map(
    scope: Literal["live", "all"] = Query("live"),
    department: str = Query(""),
    state: str = Query(""),
    pincode: str = Query(""),
    status: str = Query(""),
) -> list[dict[str, Any]]:
    dept_filter = department.strip()
    state_filter = state.strip()
    pin_filter = pincode.strip()
    status_filter = status.strip()

    if pin_filter and not PINCODE_LOOKUP_RE.match(pin_filter):
        raise HTTPException(
            status_code=400,
            detail="Invalid Indian PIN code filter. Must be 6 digits starting with 1-9.",
        )

    norm_status_filter = ""
    if status_filter and status_filter.lower() not in ("all", "any"):
        norm_status_filter = normalize_status(status_filter)

    with store.lock:
        indices = store.get_scope_indices(scope)
        records_snapshot = [store.records[i] for i in indices]

    seen_pin_coords: dict[tuple[float, float], str] = {}
    results: list[dict[str, Any]] = []

    for rec in records_snapshot:
        rec_dept = str(rec.get("department", ""))
        rec_state = str(rec.get("state", ""))
        rec_pin = get_record_pincode(rec)
        rec_status = safe_normalize_status(str(rec.get("status", "Open")))

        if dept_filter and dept_filter.lower() not in ("all", "all departments"):
            if rec_dept.lower() != dept_filter.lower():
                continue
        if state_filter and state_filter.lower() not in ("all", "all india"):
            if rec_state.lower() != state_filter.lower():
                continue
        if pin_filter and rec_pin != pin_filter:
            continue
        if norm_status_filter and rec_status != norm_status_filter:
            continue

        raw_lat = float(rec.get("lat", 22.5))
        raw_lon = float(rec.get("lng", 79.0))
        coord_bucket = (round(raw_lat, 3), round(raw_lon, 3))
        if rec_pin:
            first_pin = seen_pin_coords.get(coord_bucket)
            if first_pin is None:
                seen_pin_coords[coord_bucket] = rec_pin
            elif first_pin != rec_pin:
                h = sum(ord(ch) * (idx + 1) for idx, ch in enumerate(rec_pin))
                raw_lat += ((h % 7) - 3) * 0.008
                raw_lon += (((h // 7) % 7) - 3) * 0.008

        clamped_lat = round(min(38.0, max(5.5, raw_lat)), 6)
        clamped_lon = round(min(99.0, max(66.0, raw_lon)), 6)

        cid = str(rec["complaint_id"])
        text = str(rec["complaint_text"])
        city = str(rec.get("city") or rec.get("city_or_pin") or "")
        locality = str(rec.get("locality") or rec.get("landmark") or "")
        location_label = str(rec.get("location_label") or rec.get("ward") or "")
        canonical_location = str(
            rec.get("location")
            or (f"{location_label} - {rec_pin}" if rec_pin and location_label else location_label)
        )
        sub_title = str(rec.get("sub_issue_title", ""))
        severity = str(rec.get("priority", "ROUTINE"))

        results.append(
            {
                "complaint_id": cid,
                "ticket_id": cid,
                "complaint_text": text,
                "text": text,
                "language": str(rec["language"]),
                "script_tag": str(rec["language"]),
                "department": rec_dept,
                "sub_issue_id": str(rec.get("sub_issue_id", "")),
                "sub_issue_title": sub_title,
                "sub_issue": sub_title,
                "sla": str(rec.get("sla", "48 Hours")),
                "priority": severity,
                "severity": severity,
                "ward": location_label,
                "state": rec_state,
                "city_or_pin": city,
                "city": city,
                "landmark": locality,
                "locality": locality,
                "pincode": rec_pin,
                "location_label": location_label,
                "location": canonical_location,
                "lat": clamped_lat,
                "lng": clamped_lon,
                "lon": clamped_lon,
                "status": rec_status,
                "resolution_note": str(rec.get("resolution_note", "")),
                "created_at": str(rec.get("created_at", "")),
                "umap_x": float(rec.get("umap_x", 0.0)),
                "umap_y": float(rec.get("umap_y", 0.0)),
            }
        )

    return results


@app.get("/api/stats")
def get_stats(
    scope: Literal["live", "all"] = Query("live"),
) -> dict[str, Any]:
    return compute_live_kpis(scope)
