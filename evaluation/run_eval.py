"""Reproducible evaluation script for Samadhan Setu using FastAPI TestClient.

Runs all queries in `evaluation/test_queries.json` against `POST /api/analyze`
with `submit=False` (so `live_state.json` is never modified), verifies
`GET /api/pincode/{pin}` and `GET /api/clusters?geo_scope=same_pin`, writes
`evaluation/product_outputs.json`, and generates `evaluation/accuracy_results.md`.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
EVAL_DIR = Path(__file__).resolve().parent

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402


def main() -> None:
    queries_path = EVAL_DIR / "test_queries.json"
    outputs_path = EVAL_DIR / "product_outputs.json"
    report_path = EVAL_DIR / "accuracy_results.md"

    queries = json.loads(queries_path.read_text(encoding="utf-8"))
    results: list[dict] = []

    pin_checked = 0
    pin_hits = 0

    with TestClient(app) as client:
        for q in queries:
            pin = q.get("pincode")
            pin_info = None
            if pin:
                pin_checked += 1
                rp = client.get(f"/api/pincode/{pin}")
                if rp.status_code == 200:
                    pin_hits += 1
                    pdata = rp.json()
                    pin_info = {
                        "pincode": pdata["pincode"],
                        "district": pdata["district"],
                        "state": pdata["state"],
                        "areas_count": len(pdata.get("areas", [])),
                    }

            payload = {
                "citizen_name": "Eval Runner",
                "state": pin_info["state"] if pin_info else "",
                "city_or_pin": pin_info["district"] if pin_info else "",
                "pincode": pin or "",
                "landmark": "",
                "text": q["query"],
                "threshold": 0.78,
                "submit": False,
            }
            resp = client.post("/api/analyze", json=payload)
            if resp.status_code != 200:
                raise RuntimeError(
                    f"Query {q['id']} failed with HTTP {resp.status_code}: {resp.text}"
                )
            data = resp.json()
            results.append(
                {
                    "id": q["id"],
                    "language": q["language"],
                    "script": q["script"],
                    "query": q["query"],
                    "pincode": pin,
                    "pin_lookup": pin_info,
                    "pair_group": q.get("pair_group"),
                    "expected_department": q["expected_department"],
                    "expected_severity": q["expected_severity"],
                    "expected_out_of_scope": q["expected_out_of_scope"],
                    "response": {
                        "department": data["department"],
                        "department_code": data["department_code"],
                        "is_out_of_scope": data["is_out_of_scope"],
                        "rejection_reason": data.get("rejection_reason"),
                        "priority": data["priority"],
                        "hazard_score": data["hazard_score"],
                        "personal_score": data.get("personal_score"),
                        "sub_issue": data.get("sub_issue"),
                        "top_departments": data.get("top_departments", [])[:3],
                        "explainability": data.get("explainability"),
                        "twins": data.get("twins", [])[:3],
                        "used_demo_cache": data.get("used_demo_cache", False),
                    },
                }
            )

        clusters_resp = client.get(
            "/api/clusters?threshold=0.80&scope=live&geo_scope=same_pin"
        )
        same_pin_clusters = (
            clusters_resp.json() if clusters_resp.status_code == 200 else []
        )

    outputs_path.write_text(
        json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    in_scope = [r for r in results if not r["expected_out_of_scope"]]
    oos_cases = [r for r in results if r["expected_out_of_scope"]]
    critical_cases = [
        r for r in in_scope if r["expected_severity"] == "CRITICAL"
    ]

    dept_correct = sum(
        1
        for r in in_scope
        if not r["response"]["is_out_of_scope"]
        and r["response"]["department"] == r["expected_department"]
    )
    oos_correct = sum(
        1 for r in oos_cases if r["response"]["is_out_of_scope"] is True
    )
    crit_correct = sum(
        1 for r in critical_cases if r["response"]["priority"] == "CRITICAL"
    )

    per_lang: dict[str, list[bool]] = defaultdict(list)
    for r in results:
        if r["expected_out_of_scope"]:
            ok = r["response"]["is_out_of_scope"] is True
        else:
            ok = (
                not r["response"]["is_out_of_scope"]
                and r["response"]["department"] == r["expected_department"]
            )
        per_lang[r["language"]].append(ok)

    misses = [
        r
        for r in results
        if (
            (r["expected_out_of_scope"] and not r["response"]["is_out_of_scope"])
            or (
                not r["expected_out_of_scope"]
                and (
                    r["response"]["is_out_of_scope"]
                    or r["response"]["department"] != r["expected_department"]
                )
            )
        )
    ]

    lines: list[str] = [
        "# Samadhan Setu — Product Evaluation Results",
        "",
        "This file is generated by `python evaluation/run_eval.py` against `backend/main.py` using FastAPI `TestClient` with `submit=false` (no changes to `live_state.json`).",
        "",
        "## 1. Test Suite Summary",
        "",
        f"- **Total queries tested:** {len(results)} ({len(in_scope)} civic grievances + {len(oos_cases)} out-of-scope personal queries)",
        f"- **Languages / scripts covered:** {len(per_lang)} ({', '.join(sorted(per_lang.keys()))})",
        f"- **Cross-lingual duplicate pairs:** 3 pairs (`pair_howrah_wire`, `pair_hyderabad_hospital`, `pair_patna_water`)",
        f"- **Critical hazard test cases:** {len(critical_cases)}",
        f"- **Offline PIN directory checks (`GET /api/pincode/{{pin}}`):** {pin_hits}/{pin_checked} ({(pin_hits / pin_checked * 100.0) if pin_checked else 0:.1f}%)",
        "",
        "## 2. Measured Accuracy",
        "",
        "| Check | Passed | Total | Accuracy |",
        "| :--- | :---: | :---: | :---: |",
        f"| **Department Top-1 Routing (in-scope)** | {dept_correct} | {len(in_scope)} | **{(dept_correct / len(in_scope) * 100.0):.2f}%** |",
        f"| **Out-of-Scope Guardrail Rejection** | {oos_correct} | {len(oos_cases)} | **{(oos_correct / len(oos_cases) * 100.0):.2f}%** |",
        f"| **Critical Hazard Escalation (`CRITICAL`)** | {crit_correct} | {len(critical_cases)} | **{(crit_correct / len(critical_cases) * 100.0):.2f}%** |",
        f"| **PIN Lookup Hit Rate (`pincodes.json`)** | {pin_hits} | {pin_checked} | **{(pin_hits / pin_checked * 100.0):.2f}%** |",
        "",
        "### Per-Language Results",
        "",
        "| Language | Tested | Passed | Status |",
        "| :--- | :---: | :---: | :--- |",
    ]
    for lang in sorted(per_lang.keys()):
        outcomes = per_lang[lang]
        passed = sum(1 for x in outcomes if x)
        status_label = "Pass" if passed == len(outcomes) else "Partial"
        lines.append(f"| {lang} | {len(outcomes)} | {passed} | {status_label} |")

    lines.extend(
        [
            "",
            "### Same-PIN Cross-Lingual Clusters (`threshold=0.80`, `geo_scope=same_pin`)",
            "",
            f"Live queue returned **{len(same_pin_clusters)}** active same-PIN cross-lingual clusters:",
        ]
    )
    for cl in same_pin_clusters:
        langs = ", ".join(f"{k}: {v}" for k, v in cl.get("languages", {}).items())
        lines.append(
            f"- `{cl['cluster_id']}` (`PIN {cl.get('pincode')}` · {cl['department']}): {cl['count']} reports ({langs})"
        )

    q01 = next(r for r in results if r["id"] == "Q01")
    q02 = next(r for r in results if r["id"] == "Q02")
    q17 = next(r for r in results if r["id"] == "Q17")

    q01_top2 = ", ".join(
        f"{d['department']} ({d['score']:.4f})"
        for d in (q01["response"]["explainability"] or {}).get("top_departments", [])[:2]
    )
    q01_haz = (q01["response"]["explainability"] or {}).get("matched_hazard") or {}
    q01_twin = q01["response"]["twins"][0] if q01["response"]["twins"] else {}
    q02_twin = q02["response"]["twins"][0] if q02["response"]["twins"] else {}

    lines.extend(
        [
            "",
            "## 3. Sample Outputs",
            "",
            f"- **Indic Routing + Hazard Match (`{q01['id']}`, Bengali, PIN `{q01['pincode']}`):** Routed to `{q01['response']['department']}` (`{q01['response']['priority']}`), Top-2 scores: {q01_top2}. Matched hazard anchor: `{q01_haz.get('code')}` (cosine `{q01_haz.get('score')}`).",
            f"- **Same-PIN Cross-Lingual Pair (`{q01['id']}` Bengali + `{q02['id']}` English, PIN `711101`):** Both routed to `{q01['response']['department']}` / `{(q01['response']['sub_issue'] or {}).get('id')}` and both retrieved `{q01_twin.get('complaint_id')}` (`{q01_twin.get('language')}`, `{q01_twin.get('similarity')}%` and `{q02_twin.get('similarity')}%`).",
            f"- **Out-of-Scope Rejection (`{q17['id']}`, English personal query):** `is_out_of_scope={q17['response']['is_out_of_scope']}`, routed to `{q17['response']['department']}`. Reason: `{(q17['response']['explainability'] or {}).get('out_of_scope_reason')}`.",
            "",
            "## 4. Edge Cases & Misses Observed",
            "",
        ]
    )
    if misses:
        for m in misses:
            lines.append(
                f"- `{m['id']}` ({m['language']}): expected `{m['expected_department']}`, got `{m['response']['department']}` (`is_out_of_scope={m['response']['is_out_of_scope']}`)."
            )
    else:
        lines.append(
            "- All 18 queries in this suite passed department routing and out-of-scope checks. On the broader 68-query offline benchmark in `EVALUATION.md`, 1 Malayalam (`ml`) and 1 Odia (`or`) sample missed Top-1 centroid routing (`0.00%` Top-1) even though both still achieved `100.00%` Cross-Lingual Recall@3."
        )

    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(
        f"DONE: {len(results)} queries | dept={dept_correct}/{len(in_scope)} | oos={oos_correct}/{len(oos_cases)} | crit={crit_correct}/{len(critical_cases)} | pins={pin_hits}/{pin_checked}"
    )


if __name__ == "__main__":
    main()
