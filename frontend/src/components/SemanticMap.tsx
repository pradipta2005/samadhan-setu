import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { RotateCcw } from "lucide-react";
import { api } from "../api";
import {
  getDepartmentColor,
  getLanguageLabel,
  INDIAN_STATES_AND_UTS,
} from "../constants";
import type { PriorityLevel, SemanticPoint } from "../types";
import { detectScript } from "../utils/detectScript";
import { formatIST } from "../utils/formatTime";

const INDIA_CENTER: [number, number] = [22.8, 82.8];
const INDIA_ZOOM = 5;
const INDIA_BOUNDS = L.latLngBounds([5.5, 66.0], [38.0, 99.0]);

const STATE_FALLBACK_CENTERS: Record<string, [number, number]> = {
  "Andhra Pradesh": [15.9129, 79.74],
  "Arunachal Pradesh": [28.218, 94.7278],
  Assam: [26.2006, 92.9376],
  Bihar: [25.0961, 85.3131],
  Chhattisgarh: [21.2787, 81.8661],
  Goa: [15.2993, 74.124],
  Gujarat: [22.2587, 71.1924],
  Haryana: [29.0588, 76.0856],
  "Himachal Pradesh": [31.1048, 77.1734],
  Jharkhand: [23.6102, 85.2799],
  Karnataka: [15.3173, 75.7139],
  Kerala: [10.8505, 76.2711],
  "Madhya Pradesh": [22.9734, 78.6569],
  Maharashtra: [19.7515, 75.7139],
  Manipur: [24.6637, 93.9063],
  Meghalaya: [25.467, 91.3662],
  Mizoram: [23.1645, 92.9376],
  Nagaland: [26.1584, 94.5624],
  Odisha: [20.9517, 85.0985],
  Punjab: [31.1471, 75.3412],
  Rajasthan: [27.0238, 74.2179],
  Sikkim: [27.533, 88.5122],
  "Tamil Nadu": [11.1271, 78.6569],
  Telangana: [18.1124, 79.0193],
  Tripura: [23.9408, 91.9882],
  "Uttar Pradesh": [26.8467, 80.9462],
  Uttarakhand: [30.0668, 79.0193],
  "West Bengal": [22.9868, 87.855],
  "Andaman and Nicobar Islands": [11.7401, 92.6586],
  Chandigarh: [30.7333, 76.7794],
  "Dadra and Nagar Haveli and Daman and Diu": [20.3974, 72.8328],
  Delhi: [28.7041, 77.1025],
  "Jammu and Kashmir": [33.7782, 76.5762],
  Ladakh: [34.1526, 77.5771],
  Lakshadweep: [10.5667, 72.6417],
  Puducherry: [11.9416, 79.8083],
};

function getPriorityColor(priority?: PriorityLevel): string {
  if (priority === "CRITICAL") return "#DC2626";
  if (priority === "HIGH") return "#D97706";
  return "#059669";
}

function getPriorityBadgeClass(priority?: PriorityLevel): string {
  if (priority === "CRITICAL") {
    return "border-red-200 bg-red-50/70 text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400";
  }
  if (priority === "HIGH") {
    return "border-amber-200 bg-amber-50/70 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400";
  }
  return "border-emerald-200 bg-emerald-50/70 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface SemanticMapProps {
  refreshSignal: number;
  isDark: boolean;
}

export function SemanticMap({ refreshSignal, isDark }: SemanticMapProps) {
  const [livePoints, setLivePoints] = useState<SemanticPoint[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedState, setSelectedState] = useState<string>("ALL");

  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingLive(true);
    api
      .getSemanticMap("live")
      .then((data) => {
        if (active) {
          setLivePoints(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load civic map."
          );
        }
      })
      .finally(() => {
        if (active) setLoadingLive(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  // Precompute state stats for dropdown & minimal hover tooltips
  const stateStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        critical: number;
        deptCounts: Map<string, number>;
        latSum: number;
        lngSum: number;
      }
    >();
    for (const p of livePoints) {
      const st = p.state?.trim() || "Other";
      const entry = map.get(st) ?? {
        count: 0,
        critical: 0,
        deptCounts: new Map<string, number>(),
        latSum: 0,
        lngSum: 0,
      };
      entry.count += 1;
      if (p.priority === "CRITICAL") entry.critical += 1;
      entry.deptCounts.set(
        p.department,
        (entry.deptCounts.get(p.department) ?? 0) + 1
      );
      entry.latSum += p.lat;
      entry.lngSum += p.lng;
      map.set(st, entry);
    }
    return map;
  }, [livePoints]);

  const sortedStatesForDropdown = useMemo(() => {
    return [...INDIAN_STATES_AND_UTS].sort((a, b) => a.localeCompare(b));
  }, []);

  const scopedPoints = useMemo(() => {
    if (selectedState === "ALL") return livePoints;
    return livePoints.filter((p) => (p.state || "") === selectedState);
  }, [livePoints, selectedState]);

  const panelSummary = useMemo(() => {
    const total = scopedPoints.length;
    const critical = scopedPoints.filter((p) => p.priority === "CRITICAL").length;
    const deptCounts = new Map<string, number>();
    for (const p of scopedPoints) {
      deptCounts.set(p.department, (deptCounts.get(p.department) ?? 0) + 1);
    }
    const sortedDepts = Array.from(deptCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([department, count]) => ({
        department,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }));
    const topDepartment = sortedDepts[0]?.department ?? "—";
    const topDepts = sortedDepts.slice(0, 5);

    const priorityRank = (prio?: PriorityLevel) =>
      prio === "CRITICAL" ? 0 : prio === "HIGH" ? 1 : 2;
    const representative = [...scopedPoints]
      .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority))
      .slice(0, 5);

    return { total, critical, topDepartment, topDepts, representative };
  }, [scopedPoints]);

  const focusStateOnMap = (stateVal: string) => {
    setSelectedState(stateVal);
    const map = leafletMapRef.current;
    if (!map) return;

    if (stateVal === "ALL") {
      map.setView(INDIA_CENTER, INDIA_ZOOM);
      return;
    }

    const stInfo = stateStatsMap.get(stateVal);
    if (stInfo && stInfo.count > 0) {
      const avgLat = stInfo.latSum / stInfo.count;
      const avgLng = stInfo.lngSum / stInfo.count;
      if (Number.isFinite(avgLat) && Number.isFinite(avgLng)) {
        map.invalidateSize();
        map.flyTo([avgLat, avgLng], 7, { duration: 0.65 });
        return;
      }
    }

    const fallback = STATE_FALLBACK_CENTERS[stateVal];
    if (fallback) {
      map.invalidateSize();
      map.flyTo(fallback, 7, { duration: 0.65 });
    }
  };

  // Initialize Leaflet strictly locked to India's bounds
  useEffect(() => {
    if (!mapDivRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(mapDivRef.current, {
        center: INDIA_CENTER,
        zoom: INDIA_ZOOM,
        minZoom: 4.5,
        maxZoom: 12,
        maxBounds: INDIA_BOUNDS,
        maxBoundsViscosity: 1.0,
        zoomControl: true,
      });

      const tiles = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Tiles &copy; Esri",
          minZoom: 4.5,
          maxZoom: 12,
        }
      );
      tiles.addTo(map);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
        {
          minZoom: 4.5,
          maxZoom: 12,
        }
      ).addTo(map);
      tileLayerRef.current = tiles;

      markersLayerRef.current = L.layerGroup().addTo(map);
      leafletMapRef.current = map;
      window.setTimeout(() => {
        map.invalidateSize();
      }, 50);
    }

    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        tileLayerRef.current = null;
        markersLayerRef.current = null;
      }
    };
  }, []);

  // Render pins with minimal hover tooltips & click-to-sync state
  useEffect(() => {
    if (!markersLayerRef.current) return;
    leafletMapRef.current?.invalidateSize();
    const layer = markersLayerRef.current;
    layer.clearLayers();

    for (const p of livePoints) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      const isDimmed =
        selectedState !== "ALL" && (p.state || "") !== selectedState;
      const color = getPriorityColor(p.priority);

      const marker = L.circleMarker([p.lat, p.lng], {
        radius: isDimmed ? 5 : p.priority === "CRITICAL" ? 8 : 7,
        color: isDark ? "#0B1120" : "#FFFFFF",
        weight: isDimmed ? 1 : 2,
        fillColor: color,
        fillOpacity: isDimmed ? 0.25 : 0.92,
      });

      const stateName = p.state?.trim() || "India";
      const stInfo = stateStatsMap.get(stateName);
      let topDeptForState = p.department;
      if (stInfo && stInfo.deptCounts.size > 0) {
        topDeptForState = Array.from(stInfo.deptCounts.entries()).sort(
          (a, b) => b[1] - a[1]
        )[0][0];
      }
      const stateTotal = stInfo?.count ?? 1;

      const tooltipHtml = `
        <div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;line-height:1.35;">
          <div style="font-weight:700;">${escapeHtml(stateName)}</div>
          <div>Grievances: <strong>${stateTotal}</strong></div>
          <div>Top Dept: ${escapeHtml(topDeptForState)}</div>
        </div>
      `;
      marker.bindTooltip(tooltipHtml, { direction: "top", offset: [0, -6] });

      const loc = escapeHtml(p.location_label || p.ward || "India");
      const lang = escapeHtml(getLanguageLabel(p.language));
      const dept = escapeHtml(p.department);
      const subTitle = escapeHtml(p.sub_issue_title || "");
      const sla = escapeHtml(p.sla || "48 Hours");
      const prio = escapeHtml(p.priority || "ROUTINE");
      const text = escapeHtml(p.complaint_text);
      const cid = escapeHtml(p.complaint_id);
      const submittedIst = escapeHtml(formatIST(p.created_at));

      const titleColor = isDark ? "#60A5FA" : "#163C7A";
      const textColor = isDark ? "#F8FAFC" : "#0F172A";
      const mutedColor = isDark ? "#94A3B8" : "#475569";
      const borderColor = isDark ? "#1E293B" : "#E2E8F0";
      const badgeBg = isDark ? "#0B1120" : "#F1F5F9";

      const popupHtml = `
        <div style="min-width:220px;max-width:280px;font-family:'Plus Jakarta Sans',sans-serif;line-height:1.4;overflow-wrap:anywhere;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;">
            <span style="font-family:monospace;font-size:11px;color:${mutedColor};font-weight:700;">${cid}</span>
            <span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:${badgeBg};color:${titleColor};">${prio}</span>
          </div>
          <div style="font-size:12px;font-weight:700;color:${titleColor};margin-bottom:2px;">${dept}</div>
          ${subTitle ? `<div style="font-size:11px;color:${mutedColor};margin-bottom:6px;">${subTitle}</div>` : ""}
          <p style="font-size:12px;color:${textColor};margin:0 0 8px 0;">${text}</p>
          <div style="border-top:1px solid ${borderColor};padding-top:6px;font-size:11px;color:${mutedColor};display:flex;flex-direction:column;gap:2px;">
            <div><strong>Language:</strong> ${lang}</div>
            <div><strong>Location:</strong> ${loc}</div>
            <div><strong>SLA:</strong> ${sla}</div>
            ${submittedIst ? `<div><strong>Submitted:</strong> ${submittedIst}</div>` : ""}
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, { autoPanPadding: [24, 24] });
      marker.on("click", () => {
        if (p.state) {
          setSelectedState(p.state);
        }
      });
      marker.addTo(layer);
    }
  }, [livePoints, selectedState, stateStatsMap, isDark]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Column (~66%): Clean Interactive India Map + Bottom-Left Legend */}
      <div className="relative z-0 isolate overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-2 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-8">
        {loadingLive && (
          <div className="absolute inset-2 z-10 flex items-center justify-center rounded-lg bg-slate-100/90 text-xs text-slate-500 dark:bg-[#0B1120]/90 dark:text-slate-400">
            Loading India Civic Map...
          </div>
        )}
        <div ref={mapDivRef} className="h-[560px] w-full rounded-lg" />

        {/* Compact Horizontal Intensity Legend in Bottom-Left */}
        <div className="pointer-events-auto absolute bottom-4 left-4 z-[450] flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-200">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            Severity
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#059669]" />
            Low / Routine
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#D97706]" />
            Moderate / High
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
            Critical
          </span>
        </div>
      </div>

      {/* Right Column (~34%): Executive State Summary Panel */}
      <aside className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-4">
        {/* Header + State Selector Dropdown */}
        <div className="space-y-3 border-b border-[#E2E8F0] pb-4 dark:border-[#1E293B]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-[#F97316] uppercase">
                State Summary
              </p>
              <h1 className="mt-0.5 text-lg font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                {selectedState === "ALL" ? "All India Overview" : selectedState}
              </h1>
            </div>
            {selectedState !== "ALL" && (
              <button
                type="button"
                onClick={() => focusStateOnMap("ALL")}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
              >
                <RotateCcw strokeWidth={1.75} className="h-3 w-3" />
                <span>Reset to All India</span>
              </button>
            )}
          </div>

          <div>
            <label htmlFor="state-summary-select" className="sr-only">
              Select State or Union Territory
            </label>
            <select
              id="state-summary-select"
              value={selectedState}
              onChange={(e) => focusStateOnMap(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors focus:border-[#163C7A] focus:bg-white focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC] dark:focus:border-[#3B82F6]"
            >
              <option value="ALL">
                All India (Overview) — {livePoints.length}
              </option>
              {sortedStatesForDropdown.map((st) => {
                const count = stateStatsMap.get(st)?.count ?? 0;
                return (
                  <option key={st} value={st}>
                    {st} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Compact 3-Tile KPI Row */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
            <p className="text-[10px] font-semibold text-slate-500 uppercase dark:text-slate-400">
              Grievances
            </p>
            <p className="mt-1 text-lg font-bold text-[#163C7A] tabular-nums dark:text-[#F8FAFC]">
              {panelSummary.total}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
            <p className="text-[10px] font-semibold text-slate-500 uppercase dark:text-slate-400">
              Critical
            </p>
            <p className="mt-1 text-lg font-bold text-[#DC2626] tabular-nums dark:text-red-400">
              {panelSummary.critical}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
            <p className="text-[10px] font-semibold text-slate-500 uppercase dark:text-slate-400">
              Top Dept
            </p>
            <p
              title={panelSummary.topDepartment}
              className="mt-1 truncate text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              {panelSummary.topDepartment}
            </p>
          </div>
        </div>

        {panelSummary.total === 0 ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center dark:border-[#1E293B] dark:bg-[#0B1120]">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              No live grievances recorded for {selectedState}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Submit a report from Citizen Portal or select another state.
            </p>
          </div>
        ) : (
          <>
            {/* Top Department Breakdown */}
            <div>
              <h2 className="mb-2.5 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Department Breakdown
              </h2>
              <div className="space-y-2">
                {panelSummary.topDepts.map((item) => (
                  <div key={item.department} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {item.department}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:text-slate-400">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{
                          width: `${item.pct}%`,
                          backgroundColor: getDepartmentColor(item.department),
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Representative Grievances */}
            <div>
              <h2 className="mb-2.5 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Recent Grievances
              </h2>
              <div className="max-h-[210px] space-y-2 overflow-y-auto pr-1">
                {panelSummary.representative.map((pt) => {
                  const script = detectScript(pt.complaint_text);
                  const isIndic = script !== "Latin/English";
                  return (
                    <div
                      key={pt.complaint_id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPriorityBadgeClass(
                            pt.priority
                          )}`}
                        >
                          {pt.priority ?? "ROUTINE"}
                        </span>
                        <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]">
                          {getLanguageLabel(pt.language)}
                        </span>
                        {isIndic && (
                          <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                            Regional
                          </span>
                        )}
                      </div>
                      <p className="line-clamp-2 text-xs leading-snug break-words text-slate-800 dark:text-slate-200">
                        {pt.complaint_text}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                        {pt.location_label || pt.ward}
                        {pt.created_at
                          ? ` · ${formatIST(pt.created_at)}`
                          : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
