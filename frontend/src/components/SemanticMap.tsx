import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { RotateCcw } from "lucide-react";
import { api } from "../api";
import {
  getDepartmentColor,
  getLanguageColor,
  getLanguageLabel,
} from "../constants";
import type { PriorityLevel, SemanticPoint } from "../types";
import { formatIST } from "../utils/formatTime";

type IndiaColorMode = "department" | "priority" | "language";

const INDIA_CENTER: [number, number] = [22.5, 79.0];
const INDIA_ZOOM = 5;
const INDIA_BOUNDS = L.latLngBounds([6.0, 67.5], [37.5, 98.0]);

function getPriorityColor(priority?: PriorityLevel): string {
  if (priority === "CRITICAL") return "#DC2626";
  if (priority === "HIGH") return "#D97706";
  return "#059669";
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

  const [indiaColorMode, setIndiaColorMode] =
    useState<IndiaColorMode>("department");
  const [filterState, setFilterState] = useState<string>("ALL");
  const [filterDept, setFilterDept] = useState<string>("ALL");
  const [filterPriority, setFilterPriority] = useState<string>("ALL");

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

  const indiaStates = useMemo(() => {
    return Array.from(
      new Set(
        livePoints.map((p) => p.state).filter((s): s is string => Boolean(s))
      )
    ).sort();
  }, [livePoints]);

  const indiaDepartments = useMemo(() => {
    return Array.from(new Set(livePoints.map((p) => p.department))).sort();
  }, [livePoints]);

  const filteredIndiaPoints = useMemo(() => {
    return livePoints.filter((p) => {
      if (filterState !== "ALL" && p.state !== filterState) return false;
      if (filterDept !== "ALL" && p.department !== filterDept) return false;
      if (
        filterPriority !== "ALL" &&
        (p.priority ?? "ROUTINE") !== filterPriority
      ) {
        return false;
      }
      return true;
    });
  }, [livePoints, filterState, filterDept, filterPriority]);

  const legendItems = useMemo(() => {
    if (indiaColorMode === "priority") {
      return [
        { key: "CRITICAL", label: "Critical", color: "#DC2626" },
        { key: "HIGH", label: "High", color: "#D97706" },
        { key: "ROUTINE", label: "Routine", color: "#059669" },
      ];
    }

    const source = filteredIndiaPoints.length > 0 ? filteredIndiaPoints : livePoints;
    const counts = new Map<string, number>();
    for (const p of source) {
      const key = indiaColorMode === "language" ? p.language : p.department;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        label: indiaColorMode === "language" ? getLanguageLabel(key) : key,
        color:
          indiaColorMode === "language"
            ? getLanguageColor(key)
            : getDepartmentColor(key),
        count,
      }));
  }, [filteredIndiaPoints, livePoints, indiaColorMode]);

  const stateSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        state: string;
        count: number;
        critical: number;
        latSum: number;
        lngSum: number;
      }
    >();
    for (const p of livePoints) {
      const st = p.state || "Other";
      const entry = map.get(st) ?? {
        state: st,
        count: 0,
        critical: 0,
        latSum: 0,
        lngSum: 0,
      };
      entry.count += 1;
      if (p.priority === "CRITICAL") entry.critical += 1;
      entry.latSum += p.lat;
      entry.lngSum += p.lng;
      map.set(st, entry);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgLat: item.latSum / item.count,
        avgLng: item.lngSum / item.count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [livePoints]);

  // Initialize Leaflet strictly locked to India's bounds
  useEffect(() => {
    if (!mapDivRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(mapDivRef.current, {
        center: INDIA_CENTER,
        zoom: INDIA_ZOOM,
        minZoom: 4,
        maxZoom: 12,
        maxBounds: INDIA_BOUNDS,
        maxBoundsViscosity: 1.0,
        zoomControl: true,
      });

      map.fitBounds(INDIA_BOUNDS, { padding: [10, 10] });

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

  // Initialize Leaflet tile layer once (dark mode styled via CSS tile-pane filter)
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map || tileLayerRef.current) return;

    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      minZoom: 4,
      maxZoom: 12,
    });
    tiles.addTo(map);
    tileLayerRef.current = tiles;
  }, []);

  // Sync markers and theme-aware popups
  useEffect(() => {
    if (!markersLayerRef.current) return;
    leafletMapRef.current?.invalidateSize();
    const layer = markersLayerRef.current;
    layer.clearLayers();

    for (const p of filteredIndiaPoints) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      const color =
        indiaColorMode === "priority"
          ? getPriorityColor(p.priority)
          : indiaColorMode === "language"
            ? getLanguageColor(p.language)
            : getDepartmentColor(p.department);

      const marker = L.circleMarker([p.lat, p.lng], {
        radius: p.priority === "CRITICAL" ? 8 : 7,
        color: isDark ? "#0B1120" : "#FFFFFF",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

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
        <div style="min-width:230px;max-width:290px;font-family:'Plus Jakarta Sans',sans-serif;line-height:1.4;overflow-wrap:anywhere;">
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
      marker.addTo(layer);
    }
  }, [filteredIndiaPoints, indiaColorMode, isDark]);

  const handleStateClick = (state: string, lat: number, lng: number) => {
    setFilterState(state);
    if (
      leafletMapRef.current &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    ) {
      leafletMapRef.current.invalidateSize();
      leafletMapRef.current.flyTo([lat, lng], 7, { duration: 0.7 });
    }
  };

  const handleResetIndiaView = () => {
    setFilterState("ALL");
    setFilterDept("ALL");
    setFilterPriority("ALL");
    if (leafletMapRef.current) {
      leafletMapRef.current.fitBounds(INDIA_BOUNDS, { padding: [10, 10] });
    }
  };

  const selectClass =
    "rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors focus:border-[#163C7A] focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC] dark:focus:border-[#3B82F6]";

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-4 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:flex-row lg:items-center">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
            Interactive India Civic Map
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
            Showing {filteredIndiaPoints.length.toLocaleString()} live citizen
            grievances across Indian states and regional languages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 dark:border-[#1E293B] dark:bg-[#0B1120]">
            {(
              [
                { id: "department", label: "Department" },
                { id: "priority", label: "Priority" },
                { id: "language", label: "Language" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setIndiaColorMode(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  indiaColorMode === opt.id
                    ? "bg-white text-[#163C7A] ring-1 ring-[#E2E8F0] dark:bg-[#111827] dark:text-[#F8FAFC] dark:ring-[#1E293B]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by State"
            value={filterState}
            onChange={(e) => {
              const val = e.target.value;
              setFilterState(val);
              const found = stateSummary.find((s) => s.state === val);
              if (found && leafletMapRef.current) {
                leafletMapRef.current.flyTo([found.avgLat, found.avgLng], 7, {
                  duration: 0.7,
                });
              } else if (val === "ALL" && leafletMapRef.current) {
                leafletMapRef.current.fitBounds(INDIA_BOUNDS, {
                  padding: [10, 10],
                });
              }
            }}
            className={selectClass}
          >
            <option value="ALL">All States &amp; UTs</option>
            {indiaStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Department"
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className={selectClass}
          >
            <option value="ALL">All Departments</option>
            {indiaDepartments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Priority"
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className={selectClass}
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="ROUTINE">Routine</option>
          </select>

          <button
            type="button"
            onClick={handleResetIndiaView}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            <RotateCcw strokeWidth={1.75} className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Map + Dynamic Legend + State Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-9">
          <div className="relative z-0 isolate overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-2 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
            {loadingLive && (
              <div className="absolute inset-2 z-10 flex items-center justify-center rounded-lg bg-slate-100/90 text-xs text-slate-500 dark:bg-[#0B1120]/90 dark:text-slate-400">
                Loading India Civic Map...
              </div>
            )}
            <div ref={mapDivRef} className="h-[460px] w-full rounded-lg" />
          </div>

          {/* Always-Visible Dynamic Map Legend */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3.5 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Map Legend · Colored by{" "}
                {indiaColorMode === "department"
                  ? "Department"
                  : indiaColorMode === "priority"
                    ? "Priority"
                    : "Language"}
              </h2>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {legendItems.length} categories
              </span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {legendItems.map((item) => (
                <div
                  key={item.key}
                  className="inline-flex items-center gap-2 text-xs"
                >
                  <span
                    style={{ backgroundColor: item.color }}
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/20"
                  />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="rounded-xl border border-[#E2E8F0] bg-white p-4 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              State Summary
            </h2>
            <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
              {stateSummary.length} states
            </span>
          </div>
          <div className="max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
            {stateSummary.map((item) => {
              const selected = filterState === item.state;
              return (
                <button
                  key={item.state}
                  type="button"
                  onClick={() =>
                    handleStateClick(item.state, item.avgLat, item.avgLng)
                  }
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? "border-[#163C7A] bg-[#F8FAFC] text-[#163C7A] dark:border-[#3B82F6] dark:bg-[#0B1120] dark:text-[#60A5FA]"
                      : "border-transparent hover:border-[#E2E8F0] hover:bg-[#F8FAFC] dark:hover:border-[#1E293B] dark:hover:bg-[#0B1120]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {item.state}
                    </div>
                    {item.critical > 0 && (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-[#DC2626] tabular-nums dark:text-red-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                        {item.critical} critical
                      </div>
                    )}
                  </div>
                  <span className="ml-2 shrink-0 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#163C7A] tabular-nums dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA]">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
