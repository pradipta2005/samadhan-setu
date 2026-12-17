import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChevronRight, RotateCcw, X } from "lucide-react";
import { api, normalizeTicketStatus } from "../api";
import {
  DEPARTMENT_COLORS,
  getLanguageLabel,
  INDIAN_STATES_AND_UTS,
} from "../constants";
import type { GrievanceStatus, PriorityLevel, SemanticPoint } from "../types";
import { formatIST } from "../utils/formatTime";

const INDIA_CENTER: [number, number] = [22.8, 82.8];
const INDIA_ZOOM = 5;
const INDIA_BOUNDS = L.latLngBounds([5.5, 66.0], [38.0, 99.0]);
const ALL_DEPARTMENTS = Object.keys(DEPARTMENT_COLORS);
const STATUS_OPTIONS: Array<"Open" | "In Progress" | "Resolved"> = [
  "Open",
  "In Progress",
  "Resolved",
];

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

interface PinHotspotGroup {
  key: string;
  pincode: string | null;
  city: string;
  state: string;
  lat: number;
  lon: number;
  points: SemanticPoint[];
  total: number;
  activeCritical: number;
  activeTotal: number;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
  departments: string[];
}

function getSeverityBadgeClass(severity?: PriorityLevel): string {
  if (severity === "CRITICAL") {
    return "border-red-200 bg-red-50/70 text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400";
  }
  if (severity === "HIGH") {
    return "border-amber-200 bg-amber-50/70 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400";
  }
  return "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300";
}

function getStatusBadgeClass(status: GrievanceStatus): string {
  const norm = normalizeTicketStatus(status);
  if (norm === "Resolved") {
    return "border-emerald-200 bg-emerald-50/70 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400";
  }
  if (norm === "In Progress") {
    return "border-amber-200 bg-amber-50/70 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-400";
  }
  return "border-slate-200 bg-white text-[#163C7A] dark:border-slate-700 dark:bg-[#111827] dark:text-[#60A5FA]";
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
  onStatusUpdated?: () => void;
}

export function SemanticMap({
  refreshSignal,
  isDark,
  onStatusUpdated,
}: SemanticMapProps) {
  const [livePoints, setLivePoints] = useState<SemanticPoint[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  const [selectedState, setSelectedState] = useState<string>("ALL");
  const [selectedDept, setSelectedDept] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [pinFilter, setPinFilter] = useState<string>("");
  const [selectedPinKey, setSelectedPinKey] = useState<string | null>(null);

  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const loadMapPoints = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoadingLive(true);
    try {
      const data = await api.getSemanticMap("live");
      setLivePoints(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load civic map."
      );
    } finally {
      if (!silent) setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    void loadMapPoints();
  }, [loadMapPoints, refreshSignal]);

  // Base state counts (unfiltered by state so dropdown shows real live counts)
  const stateCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of livePoints) {
      const st = p.state?.trim();
      if (st) map.set(st, (map.get(st) ?? 0) + 1);
    }
    return map;
  }, [livePoints]);

  const sortedStatesForDropdown = useMemo(
    () => [...INDIAN_STATES_AND_UTS].sort((a, b) => a.localeCompare(b)),
    []
  );

  // Points matching Department, Status, State, and PIN filters
  const filteredPoints = useMemo(() => {
    const cleanPin = pinFilter.trim();
    return livePoints.filter((p) => {
      if (selectedState !== "ALL" && (p.state || "") !== selectedState) {
        return false;
      }
      if (selectedDept !== "ALL" && p.department !== selectedDept) {
        return false;
      }
      const normStatus = normalizeTicketStatus(p.status);
      if (selectedStatus !== "ALL" && normStatus !== selectedStatus) {
        return false;
      }
      if (cleanPin && !(p.pincode || "").startsWith(cleanPin)) {
        return false;
      }
      return true;
    });
  }, [livePoints, selectedState, selectedDept, selectedStatus, pinFilter]);

  // Group filtered points by PIN code (falling back to city + state)
  const pinHotspots = useMemo<PinHotspotGroup[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        pincode: string | null;
        city: string;
        state: string;
        latSum: number;
        lonSum: number;
        points: SemanticPoint[];
        depts: Set<string>;
      }
    >();

    for (const p of filteredPoints) {
      const pin = (p.pincode || "").trim() || null;
      const city = (p.city || p.city_or_pin || "").trim();
      const state = (p.state || "").trim();
      const key = pin || `${city.toLowerCase()}::${state.toLowerCase()}`;
      const lon = p.lon ?? p.lng;

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          pincode: pin,
          city: city || (pin ? `PIN ${pin}` : "India"),
          state,
          latSum: 0,
          lonSum: 0,
          points: [],
          depts: new Set<string>(),
        };
        map.set(key, entry);
      }
      entry.points.push(p);
      entry.latSum += p.lat;
      entry.lonSum += lon;
      entry.depts.add(p.department);
    }

    return Array.from(map.values())
      .map((g) => {
        let activeCritical = 0;
        let openCount = 0;
        let inProgressCount = 0;
        let resolvedCount = 0;
        for (const pt of g.points) {
          const st = normalizeTicketStatus(pt.status);
          const sev = pt.severity ?? pt.priority ?? "ROUTINE";
          if (st === "Open") openCount += 1;
          else if (st === "In Progress") inProgressCount += 1;
          else resolvedCount += 1;

          if (sev === "CRITICAL" && st !== "Resolved") {
            activeCritical += 1;
          }
        }
        return {
          key: g.key,
          pincode: g.pincode,
          city: g.city,
          state: g.state,
          lat: g.latSum / g.points.length,
          lon: g.lonSum / g.points.length,
          points: g.points,
          total: g.points.length,
          activeCritical,
          activeTotal: openCount + inProgressCount,
          openCount,
          inProgressCount,
          resolvedCount,
          departments: Array.from(g.depts),
        };
      })
      .sort(
        (a, b) => b.activeCritical - a.activeCritical || b.total - a.total
      );
  }, [filteredPoints]);

  // Active Level-3 PIN group (if selected via marker, hotspot row, or exact 6-digit PIN filter)
  const activePinGroup = useMemo(() => {
    if (selectedPinKey) {
      return pinHotspots.find((g) => g.key === selectedPinKey) ?? null;
    }
    if (/^[1-9][0-9]{5}$/.test(pinFilter.trim())) {
      return pinHotspots.find((g) => g.pincode === pinFilter.trim()) ?? null;
    }
    return null;
  }, [pinHotspots, selectedPinKey, pinFilter]);

  // Summary metrics for Level 1 (All India) or Level 2 (State)
  const overviewStats = useMemo(() => {
    let activeCritical = 0;
    let openCount = 0;
    let inProgressCount = 0;
    let resolvedCount = 0;
    const deptCounts = new Map<string, number>();

    for (const p of filteredPoints) {
      const st = normalizeTicketStatus(p.status);
      const sev = p.severity ?? p.priority ?? "ROUTINE";
      if (st === "Open") openCount += 1;
      else if (st === "In Progress") inProgressCount += 1;
      else resolvedCount += 1;

      if (sev === "CRITICAL" && st !== "Resolved") activeCritical += 1;
      deptCounts.set(p.department, (deptCounts.get(p.department) ?? 0) + 1);
    }

    const total = filteredPoints.length;
    const topDepts = Array.from(deptCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([department, count]) => ({
        department,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }));

    const sortedIssues = [...filteredPoints].sort((a, b) => {
      const aResolved = normalizeTicketStatus(a.status) === "Resolved" ? 1 : 0;
      const bResolved = normalizeTicketStatus(b.status) === "Resolved" ? 1 : 0;
      if (aResolved !== bResolved) return aResolved - bResolved;
      const rank = (s?: PriorityLevel) =>
        s === "CRITICAL" ? 0 : s === "HIGH" ? 1 : 2;
      return rank(a.severity ?? a.priority) - rank(b.severity ?? b.priority);
    });

    return {
      total,
      activeCritical,
      openCount,
      inProgressCount,
      resolvedCount,
      topDepts,
      recentIssues: sortedIssues.slice(0, 8),
    };
  }, [filteredPoints]);

  // Initialize Leaflet strictly locked to India's bounds (Esri light gray minimal basemap)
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

      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Tiles &copy; Esri",
          minZoom: 4.5,
          maxZoom: 12,
        }
      ).addTo(map);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
        {
          minZoom: 4.5,
          maxZoom: 12,
        }
      ).addTo(map);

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
        markersLayerRef.current = null;
      }
    };
  }, []);

  // Fit bounds smoothly on Country -> State -> PIN transitions
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;
    map.invalidateSize();

    if (activePinGroup) {
      map.flyTo([activePinGroup.lat, activePinGroup.lon], 10, {
        duration: 0.55,
      });
      return;
    }

    if (selectedState !== "ALL") {
      if (pinHotspots.length > 0) {
        const bounds = L.latLngBounds(
          pinHotspots.map((g) => [g.lat, g.lon] as [number, number])
        );
        map.fitBounds(bounds, { padding: [48, 48], maxZoom: 8 });
      } else if (STATE_FALLBACK_CENTERS[selectedState]) {
        map.flyTo(STATE_FALLBACK_CENTERS[selectedState], 7, { duration: 0.55 });
      }
      return;
    }

    map.setView(INDIA_CENTER, INDIA_ZOOM);
  }, [activePinGroup, selectedState, pinHotspots]);

  // Render PIN hotspot markers with count badges & active-status coloring
  useEffect(() => {
    if (!markersLayerRef.current) return;
    leafletMapRef.current?.invalidateSize();
    const layer = markersLayerRef.current;
    layer.clearLayers();

    for (const group of pinHotspots) {
      if (!Number.isFinite(group.lat) || !Number.isFinite(group.lon)) continue;
      const isSelected = activePinGroup?.key === group.key;

      let fillColor = "#059669"; // All Resolved
      if (group.activeCritical > 0) {
        fillColor = "#DC2626"; // Active Critical
      } else if (group.activeTotal > 0) {
        fillColor = "#D97706"; // Unresolved High / Routine
      }

      const size = Math.min(34, 24 + Math.max(0, group.total - 1) * 3);
      const borderCol = isSelected
        ? "#163C7A"
        : isDark
          ? "#0B1120"
          : "#FFFFFF";
      const ringShadow = isSelected
        ? "0 0 0 3px rgba(22,60,122,0.35)"
        : "0 1px 4px rgba(15,23,42,0.28)";

      const icon = L.divIcon({
        className: "",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fillColor};border:2px solid ${borderCol};box-shadow:${ringShadow};color:#FFFFFF;font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer;">${group.total}</div>`,
      });

      const marker = L.marker([group.lat, group.lon], { icon });
      const pinTitle = group.pincode
        ? `PIN ${group.pincode} · ${group.city}, ${group.state}`
        : `${group.city}, ${group.state}`;
      const critText =
        group.activeCritical > 0
          ? ` (${group.activeCritical} active critical)`
          : group.activeTotal === 0
            ? " (all resolved)"
            : "";
      const tooltipHtml = `
        <div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;line-height:1.35;">
          <div style="font-weight:700;">${escapeHtml(pinTitle)}</div>
          <div>${group.total} ${group.total === 1 ? "report" : "reports"}${escapeHtml(critText)}</div>
        </div>
      `;
      marker.bindTooltip(tooltipHtml, { direction: "top", offset: [0, -10] });
      marker.on("click", () => {
        if (group.state) setSelectedState(group.state);
        setSelectedPinKey(group.key);
        if (group.pincode) setPinFilter(group.pincode);
      });
      marker.addTo(layer);
    }
  }, [pinHotspots, activePinGroup, isDark]);

  const handleTicketStatusChange = async (
    ticketId: string,
    nextStatus: "Open" | "In Progress" | "Resolved"
  ) => {
    const prevPoints = livePoints;
    setBusyTicketId(ticketId);
    setError(null);
    try {
      const res = await api.patchTicketStatus([ticketId], nextStatus);
      const updatedSet = new Set(res.ticket_ids);
      setLivePoints((prev) =>
        prev.map((p) =>
          updatedSet.has(p.complaint_id)
            ? {
                ...p,
                status: res.status,
                resolution_note:
                  res.status === "Resolved" ? p.resolution_note : "",
              }
            : p
        )
      );
      onStatusUpdated?.();
      await loadMapPoints(true);
    } catch (err) {
      setLivePoints(prevPoints);
      setError(
        err instanceof Error
          ? `Could not update ${ticketId}: ${err.message}`
          : `Could not update ${ticketId} — please try again.`
      );
    } finally {
      setBusyTicketId(null);
    }
  };

  const resetAllFilters = () => {
    setSelectedState("ALL");
    setSelectedDept("ALL");
    setSelectedStatus("ALL");
    setPinFilter("");
    setSelectedPinKey(null);
  };

  const hasActiveFilters =
    selectedState !== "ALL" ||
    selectedDept !== "ALL" ||
    selectedStatus !== "ALL" ||
    pinFilter.trim().length > 0 ||
    selectedPinKey !== null;

  const openPinDeepDive = (group: PinHotspotGroup) => {
    if (group.state) setSelectedState(group.state);
    setSelectedPinKey(group.key);
    if (group.pincode) setPinFilter(group.pincode);
  };

  const controlClass =
    "h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-medium text-slate-800 transition-colors focus:border-[#163C7A] focus:bg-white focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC] dark:focus:border-[#3B82F6]";

  return (
    <div className="space-y-4">
      {/* Unified Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter map by State or UT"
            value={selectedState}
            onChange={(e) => {
              setSelectedState(e.target.value);
              setSelectedPinKey(null);
              if (pinFilter) setPinFilter("");
            }}
            className={controlClass}
          >
            <option value="ALL">All India ({livePoints.length})</option>
            {sortedStatesForDropdown.map((st) => (
              <option key={st} value={st}>
                {st} ({stateCountMap.get(st) ?? 0})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter map by Department"
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className={controlClass}
          >
            <option value="ALL">All Departments (14)</option>
            {ALL_DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter map by Status"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className={controlClass}
          >
            <option value="ALL">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
          </select>

          <div className="relative flex items-center">
            <input
              type="text"
              aria-label="Filter map by PIN Code"
              inputMode="numeric"
              maxLength={6}
              value={pinFilter}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                setPinFilter(digits);
                if (digits.length < 6) setSelectedPinKey(null);
              }}
              placeholder="Filter PIN"
              className={`${controlClass} w-32 pr-7 font-mono tabular-nums`}
            />
            {pinFilter && (
              <button
                type="button"
                aria-label="Clear PIN filter"
                onClick={() => {
                  setPinFilter("");
                  setSelectedPinKey(null);
                }}
                className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X strokeWidth={1.75} className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            <RotateCcw strokeWidth={1.75} className="h-3 w-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Main Split View: Map Left (~65%), 3-Level Sidebar Right (~35%) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="relative z-0 isolate overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-2 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-8">
          {loadingLive && (
            <div className="absolute inset-2 z-10 flex items-center justify-center rounded-lg bg-slate-100/90 text-xs text-slate-500 dark:bg-[#0B1120]/90 dark:text-slate-400">
              Loading India Civic Map...
            </div>
          )}
          <div ref={mapDivRef} className="h-[580px] w-full rounded-lg" />

          <div className="pointer-events-auto absolute bottom-4 left-4 z-[450] flex flex-wrap items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
              Active Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
              Active Issue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
              All Resolved
            </span>
          </div>
        </div>

        <aside className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-4">
          {/* Breadcrumb Navigation */}
          <nav
            aria-label="Map drill-down breadcrumb"
            className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedState("ALL");
                setSelectedPinKey(null);
                setPinFilter("");
              }}
              className={`hover:text-[#163C7A] dark:hover:text-[#60A5FA] ${
                selectedState === "ALL" && !activePinGroup
                  ? "text-[#163C7A] dark:text-[#F8FAFC]"
                  : ""
              }`}
            >
              All India
            </button>
            {selectedState !== "ALL" && (
              <>
                <ChevronRight className="h-3 w-3 text-slate-400" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPinKey(null);
                    setPinFilter("");
                  }}
                  className={`hover:text-[#163C7A] dark:hover:text-[#60A5FA] ${
                    !activePinGroup
                      ? "text-[#163C7A] dark:text-[#F8FAFC]"
                      : ""
                  }`}
                >
                  {selectedState}
                </button>
              </>
            )}
            {activePinGroup && (
              <>
                <ChevronRight className="h-3 w-3 text-slate-400" />
                <span className="font-mono text-[#163C7A] dark:text-[#F8FAFC]">
                  {activePinGroup.pincode
                    ? `PIN ${activePinGroup.pincode}`
                    : activePinGroup.city}
                </span>
              </>
            )}
          </nav>

          {error && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activePinGroup ? (
            /* LEVEL 3: PIN CODE DEEP DIVE */
            <div className="space-y-4">
              <div className="border-b border-[#E2E8F0] pb-3 dark:border-[#1E293B]">
                <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                  {activePinGroup.pincode
                    ? `PIN ${activePinGroup.pincode}`
                    : activePinGroup.city}
                </h2>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {[activePinGroup.city, activePinGroup.state]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Approximate district-level pin position
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Open
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#163C7A] tabular-nums dark:text-[#F8FAFC]">
                    {activePinGroup.openCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    In Progress
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#D97706] tabular-nums">
                    {activePinGroup.inProgressCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Resolved
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#059669] tabular-nums">
                    {activePinGroup.resolvedCount}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Affected departments:{" "}
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {activePinGroup.departments.join(" · ")}
                </span>
              </p>

              <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
                {activePinGroup.points.map((pt) => {
                  const normStatus = normalizeTicketStatus(pt.status);
                  const sev = pt.severity ?? pt.priority ?? "ROUTINE";
                  const isBusy = busyTicketId === pt.complaint_id;
                  const locText =
                    pt.locality || pt.landmark || pt.location_label || "";
                  return (
                    <div
                      key={pt.complaint_id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1E293B] dark:bg-[#0B1120]"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                            {pt.complaint_id}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getSeverityBadgeClass(
                              sev
                            )}`}
                          >
                            {sev}
                          </span>
                        </div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                            normStatus
                          )}`}
                        >
                          {normStatus}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed break-words text-slate-800 dark:text-slate-200">
                        {pt.text || pt.complaint_text}
                      </p>

                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {pt.department}
                        {pt.sub_issue || pt.sub_issue_title
                          ? ` / ${pt.sub_issue || pt.sub_issue_title}`
                          : ""}
                        {" · "}
                        {getLanguageLabel(pt.language)}
                        {locText ? ` · ${locText}` : ""}
                        {pt.created_at ? ` · ${formatIST(pt.created_at)}` : ""}
                      </p>

                      {pt.resolution_note && normStatus === "Resolved" && (
                        <p className="mt-1.5 rounded border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-[10px] font-medium text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                          Note: {pt.resolution_note}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {STATUS_OPTIONS.map((opt) => {
                          const active = normStatus === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTicketStatusChange(
                                  pt.complaint_id,
                                  opt
                                )
                              }
                              className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                                active
                                  ? opt === "Resolved"
                                    ? "border-[#059669] bg-[#059669] text-white"
                                    : opt === "In Progress"
                                      ? "border-[#D97706] bg-[#D97706] text-white"
                                      : "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                  : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300"
                              } disabled:opacity-60`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* LEVEL 1 (ALL INDIA) OR LEVEL 2 (STATE OVERVIEW) */
            <div className="space-y-4">
              <div className="border-b border-[#E2E8F0] pb-3 dark:border-[#1E293B]">
                <h1 className="text-lg font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                  {selectedState === "ALL"
                    ? "All India Overview"
                    : selectedState}
                </h1>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {overviewStats.openCount} Open ·{" "}
                  {overviewStats.inProgressCount} In Progress ·{" "}
                  {overviewStats.resolvedCount} Resolved
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase dark:text-slate-400">
                    Total Reports
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#163C7A] tabular-nums dark:text-[#F8FAFC]">
                    {overviewStats.total}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase dark:text-slate-400">
                    Active Critical
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#DC2626] tabular-nums dark:text-red-400">
                    {overviewStats.activeCritical}
                  </p>
                </div>
              </div>

              {overviewStats.total === 0 ? (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    No matching grievances
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Adjust or reset your filters to inspect other areas.
                  </p>
                </div>
              ) : (
                <>
                  {/* Monochromatic Department Breakdown */}
                  <div>
                    <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      Department Breakdown
                    </h2>
                    <div className="space-y-2">
                      {overviewStats.topDepts.map((item) => (
                        <button
                          key={item.department}
                          type="button"
                          onClick={() => setSelectedDept(item.department)}
                          className="block w-full space-y-1 text-left transition hover:opacity-85"
                        >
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
                              style={{ width: `${item.pct}%` }}
                              className="h-full rounded-full bg-[#1E3A8A] transition-all duration-300 dark:bg-[#2563EB]"
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Postal Code Hotspots */}
                  <div>
                    <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      {selectedState === "ALL"
                        ? "Postal Code Hotspots"
                        : `PIN Codes in ${selectedState}`}
                    </h2>
                    <div className="max-h-[160px] space-y-1.5 overflow-y-auto pr-1">
                      {pinHotspots.map((group) => (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => openPinDeepDive(group)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-left text-xs transition hover:border-[#163C7A] hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-[#3B82F6] dark:hover:bg-[#111827]"
                        >
                          <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                            <span className="font-mono font-semibold text-[#163C7A] dark:text-[#60A5FA]">
                              {group.pincode
                                ? `PIN ${group.pincode}`
                                : group.city}
                            </span>
                            {" · "}
                            {group.city}, {group.state}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                            {group.total}
                            {group.activeCritical > 0 && (
                              <span className="ml-1 text-[#DC2626] dark:text-red-400">
                                ({group.activeCritical} crit)
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Recent Issues */}
                  <div>
                    <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      Recent Issues
                    </h2>
                    <div className="max-h-[180px] space-y-2 overflow-y-auto pr-1">
                      {overviewStats.recentIssues.map((pt) => {
                        const sev = pt.severity ?? pt.priority ?? "ROUTINE";
                        const st = normalizeTicketStatus(pt.status);
                        return (
                          <div
                            key={pt.complaint_id}
                            className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]"
                          >
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getSeverityBadgeClass(
                                  sev
                                )}`}
                              >
                                {sev}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                                  st
                                )}`}
                              >
                                {st}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-xs leading-snug break-words text-slate-800 dark:text-slate-200">
                              {pt.text || pt.complaint_text}
                            </p>
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                              {pt.department} · {getLanguageLabel(pt.language)}
                              {" · "}
                              {pt.location_label || pt.ward}
                              {pt.pincode ? ` · PIN ${pt.pincode}` : ""}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
