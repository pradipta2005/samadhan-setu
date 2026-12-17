import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertOctagon,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  Flame,
  Languages,
  MapPin,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, normalizeTicketStatus } from "../api";
import {
  DEPARTMENT_COLORS,
  getLanguageLabel,
} from "../constants";
import type {
  ClusterGeoScope,
  ClusterSummary,
  DepartmentDetailResponse,
  GrievanceStatus,
  PriorityLevel,
  StatsResponse,
  UrgentSortMode,
  UrgentTicket,
} from "../types";
import { isCrossLingualMatch } from "../utils/detectScript";
import { formatIST } from "../utils/formatTime";

type CommandWorkspaceTab = "triage" | "workload" | "surges";

const STATUS_OPTIONS: GrievanceStatus[] = ["Open", "In Progress", "Resolved"];
const ALL_DEPARTMENTS = Object.keys(DEPARTMENT_COLORS);

const THRESHOLD_PRESETS = [
  { label: "Broad", value: 0.72, title: "Cosine similarity >= 0.72" },
  { label: "Balanced", value: 0.8, title: "Cosine similarity >= 0.80" },
  { label: "Strict", value: 0.88, title: "Cosine similarity >= 0.88" },
] as const;

function deriveGroupStatus(
  statuses: string[]
): "Open" | "In Progress" | "Resolved" {
  if (statuses.length === 0) return "Open";
  const normed = statuses.map((s) => normalizeTicketStatus(s));
  if (normed.every((s) => s === "Resolved")) return "Resolved";
  if (normed.every((s) => s === "Open")) return "Open";
  return "In Progress";
}

function getPriorityDot(priority: PriorityLevel): string {
  if (priority === "CRITICAL") return "bg-[#DC2626]";
  if (priority === "HIGH") return "bg-[#D97706]";
  return "bg-[#059669]";
}

function getPriorityBadgeClass(priority: PriorityLevel): string {
  if (priority === "CRITICAL") {
    return "border-red-200 bg-red-50/70 text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400";
  }
  if (priority === "HIGH") {
    return "border-amber-200 bg-amber-50/70 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400";
  }
  return "border-emerald-200 bg-emerald-50/70 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400";
}

function getUrgencyLeftBorder(priority: PriorityLevel): string {
  if (priority === "CRITICAL") return "border-l-4 border-l-red-600";
  if (priority === "HIGH") return "border-l-4 border-l-amber-500";
  return "border-l-4 border-l-slate-300 dark:border-l-slate-700";
}

interface CommandCenterProps {
  refreshSignal: number;
  isDark: boolean;
  lastSubmittedTicketId?: string | null;
}

export function CommandCenter({
  refreshSignal,
  isDark,
  lastSubmittedTicketId = null,
}: CommandCenterProps) {
  const [workspaceTab, setWorkspaceTab] =
    useState<CommandWorkspaceTab>("triage");

  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [urgentTickets, setUrgentTickets] = useState<UrgentTicket[]>([]);
  const [allLiveTickets, setAllLiveTickets] = useState<UrgentTicket[]>([]);
  const [urgentDept, setUrgentDept] = useState<string>("All");
  const [urgentPriority, setUrgentPriority] = useState<string>("ALL");
  const [urgentPin, setUrgentPin] = useState<string>("");
  const [sortMode, setSortMode] = useState<UrgentSortMode>("urgency");

  const [clusters, setClusters] = useState<ClusterSummary[]>([]);
  const [surgeGroupBy, setSurgeGroupBy] = useState<
    "similarity" | "pincode" | "issue_type"
  >("similarity");
  const [surgeDeptFilter, setSurgeDeptFilter] = useState<string>("All");
  const [expandedPinGroups, setExpandedPinGroups] = useState<
    Record<string, boolean>
  >({});
  const [expandedIssueGroups, setExpandedIssueGroups] = useState<
    Record<string, boolean>
  >({});
  const [threshold, setThreshold] = useState<number>(0.8);
  const [debouncedThreshold, setDebouncedThreshold] = useState<number>(0.8);
  const [geoScope, setGeoScope] = useState<ClusterGeoScope>("pan_india");
  const [sameSubIssue, setSameSubIssue] = useState(false);
  const [expandedClusters, setExpandedClusters] = useState<
    Record<string, boolean>
  >({});

  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingUrgent, setLoadingUrgent] = useState(true);
  const [loadingClusters, setLoadingClusters] = useState(true);
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);
  const [updatingClusterId, setUpdatingClusterId] = useState<string | null>(
    null
  );
  const [clusterBanner, setClusterBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [deptDetail, setDeptDetail] =
    useState<DepartmentDetailResponse | null>(null);
  const [loadingDept, setLoadingDept] = useState(false);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await api.getStats("live");
      setStats(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load KPI stats."
      );
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadAllLiveTickets = useCallback(async () => {
    try {
      const data = await api.getUrgentQueue("live", "All", "urgency", "");
      setAllLiveTickets(data);
    } catch {
      // Non-blocking: Priority Triage handles error reporting
    }
  }, []);

  const loadUrgent = useCallback(async () => {
    setLoadingUrgent(true);
    try {
      const exactPin = /^[1-9][0-9]{5}$/.test(urgentPin.trim())
        ? urgentPin.trim()
        : "";
      const data = await api.getUrgentQueue(
        "live",
        urgentDept,
        sortMode,
        exactPin
      );
      setUrgentTickets(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load triage queue."
      );
    } finally {
      setLoadingUrgent(false);
    }
  }, [urgentDept, sortMode, urgentPin]);

  const loadClusters = useCallback(
    async (th: number, gs: ClusterGeoScope, ssi: boolean) => {
      setLoadingClusters(true);
      try {
        const data = await api.getClusters(th, "live", gs, ssi);
        setClusters(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load surge clusters."
        );
      } finally {
        setLoadingClusters(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadStats();
    void loadAllLiveTickets();
  }, [loadStats, loadAllLiveTickets, refreshSignal]);

  useEffect(() => {
    void loadUrgent();
  }, [loadUrgent, refreshSignal]);

  useEffect(() => {
    if (lastSubmittedTicketId) {
      setWorkspaceTab("triage");
    }
  }, [lastSubmittedTicketId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedThreshold(threshold);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [threshold]);

  useEffect(() => {
    void loadClusters(debouncedThreshold, geoScope, sameSubIssue);
  }, [debouncedThreshold, geoScope, sameSubIssue, loadClusters, refreshSignal]);

  const openDepartmentDrawer = async (deptName: string) => {
    setSelectedDept(deptName);
    setActiveSubId(null);
    setLoadingDept(true);
    setDeptDetail(null);
    try {
      const detail = await api.getDepartmentDetail(deptName, "live");
      setDeptDetail(detail);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load department details."
      );
    } finally {
      setLoadingDept(false);
    }
  };

  const handleSingleTicketStatus = async (
    complaintId: string,
    nextStatus: GrievanceStatus
  ) => {
    const canonicalNext = normalizeTicketStatus(nextStatus);
    const prevUrgent = urgentTickets;
    const prevAll = allLiveTickets;
    const prevClusters = clusters;
    const prevDept = deptDetail;
    const prevStats = stats;

    setBusyTicketId(complaintId);
    setError(null);
    try {
      const res = await api.patchTicketStatus([complaintId], canonicalNext);
      const updatedSet = new Set(res.ticket_ids);
      setUrgentTickets((prev) =>
        prev.map((t) =>
          updatedSet.has(t.complaint_id) ? { ...t, status: res.status } : t
        )
      );
      setAllLiveTickets((prev) =>
        prev.map((t) =>
          updatedSet.has(t.complaint_id) ? { ...t, status: res.status } : t
        )
      );
      setClusters((prev) =>
        prev.map((c) => {
          if (!c.complaint_ids.some((id) => updatedSet.has(id))) return c;
          const nextStatuses = c.complaint_ids.map((id) => {
            if (updatedSet.has(id)) return res.status;
            const found = allLiveTickets.find((t) => t.complaint_id === id);
            return found ? found.status : c.status;
          });
          return { ...c, status: deriveGroupStatus(nextStatuses) };
        })
      );
      setDeptDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sub_issue_breakdown: prev.sub_issue_breakdown.map((sub) => ({
            ...sub,
            issues: sub.issues.map((iss) =>
              updatedSet.has(iss.complaint_id)
                ? { ...iss, status: res.status }
                : iss
            ),
          })),
        };
      });
      if (res.kpis) {
        setStats(res.kpis);
      }
      setClusterBanner(
        res.status === "Resolved"
          ? `Marked ${complaintId} as Resolved.`
          : `Moved ${complaintId} to ${res.status}.`
      );
      await Promise.all([
        loadStats(),
        loadUrgent(),
        loadAllLiveTickets(),
        loadClusters(debouncedThreshold, geoScope, sameSubIssue),
      ]);
    } catch (err) {
      setUrgentTickets(prevUrgent);
      setAllLiveTickets(prevAll);
      setClusters(prevClusters);
      setDeptDetail(prevDept);
      setStats(prevStats);
      setError(
        err instanceof Error
          ? `Could not update status for ${complaintId}: ${err.message}`
          : `Could not update status for ${complaintId} — please try again.`
      );
    } finally {
      setBusyTicketId(null);
    }
  };

  const handleBatchGroupStatus = async (
    lockKey: string,
    ticketIds: string[],
    nextStatus: "Open" | "In Progress" | "Resolved",
    note: string,
    departmentToRefresh?: string
  ) => {
    const prevUrgent = urgentTickets;
    const prevAll = allLiveTickets;
    const prevClusters = clusters;
    const prevDept = deptDetail;
    const prevStats = stats;

    setUpdatingClusterId(lockKey);
    setError(null);
    setClusterBanner(null);
    try {
      const res = await api.patchTicketStatus(ticketIds, nextStatus, note);
      const updatedSet = new Set(res.ticket_ids);
      setUrgentTickets((prev) =>
        prev.map((t) =>
          updatedSet.has(t.complaint_id) ? { ...t, status: res.status } : t
        )
      );
      setAllLiveTickets((prev) =>
        prev.map((t) =>
          updatedSet.has(t.complaint_id) ? { ...t, status: res.status } : t
        )
      );
      setClusters((prev) =>
        prev.map((c) =>
          c.complaint_ids.some((id) => updatedSet.has(id))
            ? { ...c, status: res.status }
            : c
        )
      );
      setDeptDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sub_issue_breakdown: prev.sub_issue_breakdown.map((sub) => ({
            ...sub,
            issues: sub.issues.map((iss) =>
              updatedSet.has(iss.complaint_id)
                ? { ...iss, status: res.status }
                : iss
            ),
          })),
        };
      });
      if (res.kpis) {
        setStats(res.kpis);
      }
      setClusterBanner(
        res.status === "Resolved"
          ? `Marked ${res.updated_count} linked ${res.updated_count === 1 ? "report" : "reports"} as Resolved.`
          : `Moved ${res.updated_count} linked ${res.updated_count === 1 ? "report" : "reports"} to ${res.status}.`
      );
      await Promise.all([
        loadStats(),
        loadUrgent(),
        loadAllLiveTickets(),
        loadClusters(debouncedThreshold, geoScope, sameSubIssue),
      ]);
      if (selectedDept && selectedDept === departmentToRefresh) {
        const refreshed = await api.getDepartmentDetail(selectedDept, "live");
        setDeptDetail(refreshed);
      }
    } catch (err) {
      setUrgentTickets(prevUrgent);
      setAllLiveTickets(prevAll);
      setClusters(prevClusters);
      setDeptDetail(prevDept);
      setStats(prevStats);
      setError(
        err instanceof Error
          ? err.message
          : "Could not update group status — please try again."
      );
    } finally {
      setUpdatingClusterId(null);
    }
  };

  const handleClusterStatusUpdate = async (
    cluster: ClusterSummary,
    nextStatus: "Open" | "In Progress" | "Resolved"
  ) => {
    const note =
      nextStatus === "Resolved"
        ? `Resolved via ${cluster.cluster_id} (${cluster.department}) surge cluster.`
        : "";
    await handleBatchGroupStatus(
      cluster.cluster_id,
      cluster.complaint_ids,
      nextStatus,
      note,
      cluster.department
    );
  };

  const jumpToPinInTriage = (pin: string) => {
    const clean = pin.replace(/\D/g, "").slice(0, 6);
    if (!clean) return;
    setUrgentDept("All");
    setUrgentPriority("ALL");
    setUrgentPin(clean);
    setSelectedDept(null);
    setWorkspaceTab("triage");
  };

  // Apply priority + PIN filter and pin lastSubmittedTicketId at the very top
  const filteredUrgentTickets = useMemo(() => {
    const pinPrefix = urgentPin.trim();
    const base = urgentTickets.filter((t) => {
      if (urgentPriority !== "ALL" && t.priority !== urgentPriority) {
        return false;
      }
      if (pinPrefix && !(t.pincode || "").startsWith(pinPrefix)) {
        return false;
      }
      return true;
    });

    if (!lastSubmittedTicketId) return base;
    const pinned = base.find((t) => t.complaint_id === lastSubmittedTicketId);
    if (!pinned) return base;
    return [pinned, ...base.filter((t) => t.complaint_id !== lastSubmittedTicketId)];
  }, [urgentTickets, urgentPriority, urgentPin, lastSubmittedTicketId]);

  const filteredSimilarityClusters = useMemo(() => {
    if (surgeDeptFilter === "All") return clusters;
    return clusters.filter((c) => c.department === surgeDeptFilter);
  }, [clusters, surgeDeptFilter]);

  const pinGroupedSurges = useMemo(() => {
    const groups = new Map<
      string,
      {
        pincode: string;
        locationLabel: string;
        tickets: UrgentTicket[];
        criticalCount: number;
        departments: Set<string>;
        subIssues: Set<string>;
        languages: Record<string, number>;
        uniformDeptSubIssue: boolean;
      }
    >();

    for (const t of allLiveTickets) {
      if (surgeDeptFilter !== "All" && t.department !== surgeDeptFilter) {
        continue;
      }
      const pin = (t.pincode || "").trim();
      if (!/^[1-9][0-9]{5}$/.test(pin)) continue;

      let g = groups.get(pin);
      if (!g) {
        g = {
          pincode: pin,
          locationLabel: t.location_label || `PIN ${pin}`,
          tickets: [],
          criticalCount: 0,
          departments: new Set<string>(),
          subIssues: new Set<string>(),
          languages: {},
          uniformDeptSubIssue: true,
        };
        groups.set(pin, g);
      }
      g.tickets.push(t);
      if (t.priority === "CRITICAL") g.criticalCount += 1;
      g.departments.add(t.department);
      if (t.sub_issue_id || t.sub_issue_title) {
        g.subIssues.add(`${t.department}::${t.sub_issue_id || t.sub_issue_title}`);
      }
      g.languages[t.language] = (g.languages[t.language] || 0) + 1;
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        uniformDeptSubIssue:
          g.departments.size === 1 && g.subIssues.size <= 1,
      }))
      .sort(
        (a, b) =>
          b.tickets.length - a.tickets.length ||
          b.criticalCount - a.criticalCount
      );
  }, [allLiveTickets, surgeDeptFilter]);

  const issueTypeGroupedSurges = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        department: string;
        subIssue: string;
        tickets: UrgentTicket[];
        criticalCount: number;
        pincodes: string[];
        languages: Record<string, number>;
      }
    >();

    for (const t of allLiveTickets) {
      if (surgeDeptFilter !== "All" && t.department !== surgeDeptFilter) {
        continue;
      }
      const subTitle = t.sub_issue_title || t.sub_issue_id || "General";
      const key = `${t.department}::${subTitle}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          department: t.department,
          subIssue: subTitle,
          tickets: [],
          criticalCount: 0,
          pincodes: [],
          languages: {},
        };
        groups.set(key, g);
      }
      g.tickets.push(t);
      if (t.priority === "CRITICAL") g.criticalCount += 1;
      if (t.pincode && !g.pincodes.includes(t.pincode)) {
        g.pincodes.push(t.pincode);
      }
      g.languages[t.language] = (g.languages[t.language] || 0) + 1;
    }

    return Array.from(groups.values()).sort(
      (a, b) =>
        b.tickets.length - a.tickets.length ||
        b.criticalCount - a.criticalCount
    );
  }, [allLiveTickets, surgeDeptFilter]);

  const departmentChartData = useMemo(() => {
    if (!stats) return [];
    return Object.entries(stats.department_counts)
      .map(([department, count]) => ({
        department,
        shortName:
          department.length > 24 ? `${department.slice(0, 22)}…` : department,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [stats]);

  const activeSubIssue = useMemo(() => {
    if (!deptDetail || !activeSubId) return null;
    return (
      deptDetail.sub_issue_breakdown.find((s) => s.id === activeSubId) ?? null
    );
  }, [deptDetail, activeSubId]);

  const displayedHotspots = activeSubIssue
    ? activeSubIssue.hotspots
    : deptDetail?.ward_hotspots ?? [];

  const kpis = [
    {
      label: "Total Grievances",
      value: stats ? stats.total_complaints.toLocaleString() : "—",
      sub:
        stats?.open_tickets != null
          ? `${stats.open_tickets} open · ${stats.in_progress_tickets ?? 0} in progress`
          : "Live citizen queue",
      icon: Activity,
      dot: "bg-[#163C7A] dark:bg-[#3B82F6]",
    },
    {
      label: "Languages Bridged",
      value: "22+",
      sub: stats
        ? `${stats.languages_bridged} active script tags`
        : "Scheduled Indian scripts",
      icon: Languages,
      dot: "bg-[#F97316]",
    },
    {
      label: "Critical Emergencies",
      value: stats
        ? (stats.critical_active ?? stats.critical_emergencies).toLocaleString()
        : "—",
      sub: "Unresolved critical signals",
      icon: AlertOctagon,
      dot: "bg-[#DC2626]",
    },
    {
      label: "Active Surges",
      value: stats ? stats.active_surges.toLocaleString() : "—",
      sub: "Unresolved duplicate clusters",
      icon: Flame,
      dot: "bg-[#D97706]",
    },
    {
      label: "Resolved Tickets",
      value: stats
        ? (stats.resolved_tickets ?? stats.resolved_count).toLocaleString()
        : "—",
      sub: "Closed grievances",
      icon: CheckCircle2,
      dot: "bg-[#059669]",
    },
  ];

  const workspaceTabs: Array<{
    id: CommandWorkspaceTab;
    label: string;
    icon: typeof ShieldAlert;
    badge: string | number;
    badgeTone: string;
  }> = [
    {
      id: "triage",
      label: "Priority Triage",
      icon: ShieldAlert,
      badge: stats ? (stats.critical_active ?? stats.critical_emergencies) : 0,
      badgeTone:
        "border-red-200 bg-red-50 text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400",
    },
    {
      id: "workload",
      label: "Department Workload",
      icon: BarChart3,
      badge: 14,
      badgeTone:
        "border-[#E2E8F0] bg-[#F8FAFC] text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA]",
    },
    {
      id: "surges",
      label: "Duplicate Surges",
      icon: Flame,
      badge: stats ? stats.active_surges : clusters.length,
      badgeTone:
        "border-orange-200 bg-orange-50 text-[#F97316] dark:border-orange-900/60 dark:bg-orange-950/40",
    },
  ];

  const selectClass =
    "rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] py-1.5 text-xs font-semibold text-slate-700 transition-colors focus:border-[#163C7A] focus:bg-white focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC] dark:focus:border-[#3B82F6] dark:focus:bg-[#0B1120]";

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Compact 5-KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3.5 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className={`h-1.5 w-1.5 rounded-full ${kpi.dot}`} />
                  {kpi.label}
                </span>
                <Icon
                  strokeWidth={1.75}
                  className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                />
              </div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {loadingStats && !stats ? (
                  <div className="h-7 w-14 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  kpi.value
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {kpi.sub}
              </p>
            </div>
          );
        })}
      </div>

      {/* 3-Tab Command Workspace */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-4 pt-2.5 dark:border-[#1E293B] sm:px-5">
          <div className="flex flex-wrap items-center gap-1 overflow-visible">
            {workspaceTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceTab(tab.id)}
                  className={`relative flex shrink-0 items-center gap-2 px-3.5 pt-1.5 pb-3 text-xs font-semibold tracking-tight transition-colors sm:text-sm ${
                    isActive
                      ? "text-[#163C7A] dark:text-[#F8FAFC]"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon
                    strokeWidth={1.75}
                    className={`h-4 w-4 ${
                      isActive
                        ? "text-[#F97316]"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${tab.badgeTone}`}
                  >
                    {tab.badge}
                  </span>
                  {isActive && (
                    <motion.span
                      layoutId="commandWorkspaceUnderline"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-[#163C7A] dark:bg-[#3B82F6]"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <span className="hidden pb-2 text-xs text-slate-400 dark:text-slate-500 sm:inline">
            Live reports
          </span>
        </div>

        {/* Active Workspace Content */}
        <div className="p-5">
          <AnimatePresence mode="wait">
            {workspaceTab === "triage" && (
              <motion.div
                key="ws-triage"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                      Urgent &amp; Emergency Triage Queue
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Filter by department, urgency level, or sort order.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex items-center">
                      <Filter
                        strokeWidth={1.75}
                        className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400"
                      />
                      <select
                        aria-label="Filter Urgent Queue by Department"
                        value={urgentDept}
                        onChange={(e) => setUrgentDept(e.target.value)}
                        className={`${selectClass} pr-3 pl-8`}
                      >
                        <option value="All">All Departments (14)</option>
                        {ALL_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>

                    <select
                      aria-label="Filter Urgent Queue by Urgency"
                      value={urgentPriority}
                      onChange={(e) => setUrgentPriority(e.target.value)}
                      className={`${selectClass} px-3`}
                    >
                      <option value="ALL">All Priorities</option>
                      <option value="CRITICAL">Critical</option>
                      <option value="HIGH">High</option>
                      <option value="ROUTINE">Routine</option>
                    </select>

                    {/* PIN Filter */}
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        aria-label="Filter Urgent Queue by PIN"
                        inputMode="numeric"
                        maxLength={6}
                        value={urgentPin}
                        onChange={(e) =>
                          setUrgentPin(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="Filter by PIN"
                        className={`${selectClass} w-32 px-2.5 pr-7 font-mono text-xs tabular-nums`}
                      />
                      {urgentPin && (
                        <button
                          type="button"
                          aria-label="Clear PIN filter"
                          onClick={() => setUrgentPin("")}
                          className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <X strokeWidth={1.75} className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Sort Toggle */}
                    <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <button
                        type="button"
                        onClick={() => setSortMode("urgency")}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          sortMode === "urgency"
                            ? "bg-white text-[#163C7A] ring-1 ring-[#E2E8F0] dark:bg-[#111827] dark:text-[#F8FAFC] dark:ring-[#1E293B]"
                            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        Sort: Urgency
                      </button>
                      <button
                        type="button"
                        onClick={() => setSortMode("newest")}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          sortMode === "newest"
                            ? "bg-white text-[#163C7A] ring-1 ring-[#E2E8F0] dark:bg-[#111827] dark:text-[#F8FAFC] dark:ring-[#1E293B]"
                            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        Newest First
                      </button>
                    </div>
                  </div>
                </div>

                {urgentPin && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs dark:border-[#1E293B] dark:bg-[#0B1120]">
                    <span className="font-medium text-slate-700 tabular-nums dark:text-slate-300">
                      Showing {filteredUrgentTickets.length}{" "}
                      {filteredUrgentTickets.length === 1 ? "report" : "reports"}{" "}
                      in PIN {urgentPin}
                      {filteredUrgentTickets[0]?.location_label
                        ? ` · ${filteredUrgentTickets[0].location_label}`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setUrgentPin("")}
                      className="font-semibold text-[#163C7A] hover:underline dark:text-[#60A5FA]"
                    >
                      Clear PIN filter
                    </button>
                  </div>
                )}

                {loadingUrgent ? (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-36 animate-pulse rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1E293B] dark:bg-[#0B1120]"
                      />
                    ))}
                  </div>
                ) : filteredUrgentTickets.length === 0 ? (
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center dark:border-[#1E293B] dark:bg-[#0B1120]">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      No matching grievances
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      No tickets found for{" "}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {urgentDept === "All" ? "All Departments" : urgentDept}
                      </span>{" "}
                      with{" "}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {urgentPriority === "ALL"
                          ? "All Priorities"
                          : urgentPriority}
                      </span>
                      .
                    </p>
                  </div>
                ) : (
                  <div className="grid max-h-[460px] grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
                    {filteredUrgentTickets.map((ticket) => {
                      const isBusy = busyTicketId === ticket.complaint_id;
                      const isJustSubmitted =
                        lastSubmittedTicketId === ticket.complaint_id;
                      const locParts = [
                        ticket.landmark,
                        ticket.location_label,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <div
                          key={ticket.complaint_id}
                          className={`flex flex-col justify-between rounded-lg border p-5 transition ${
                            isJustSubmitted
                              ? "border-[#F97316] border-l-4 border-l-[#F97316] bg-orange-50/30 dark:border-[#F97316]/80 dark:bg-orange-950/20"
                              : `border-[#E2E8F0] ${getUrgencyLeftBorder(
                                  ticket.priority
                                )} bg-[#F8FAFC]/50 hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A]`
                          }`}
                        >
                          <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${getPriorityBadgeClass(
                                    ticket.priority
                                  )}`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${getPriorityDot(
                                      ticket.priority
                                    )}`}
                                  />
                                  {ticket.priority}
                                </span>
                                <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                                  {getLanguageLabel(ticket.language)} · SLA: {ticket.sla}
                                  {isJustSubmitted ? " · Just Submitted" : ""}
                                </span>
                              </div>
                              <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                {ticket.complaint_id}
                              </span>
                            </div>

                            <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  void openDepartmentDrawer(ticket.department)
                                }
                                className="font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                              >
                                {ticket.department}
                              </button>
                              {ticket.sub_issue_title && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-600">
                                    /
                                  </span>
                                  <span className="font-medium text-slate-600 dark:text-slate-400">
                                    {ticket.sub_issue_title}
                                  </span>
                                </>
                              )}
                            </div>

                            <p className="text-sm leading-snug break-words text-slate-900 dark:text-[#F8FAFC]">
                              {ticket.complaint_text}
                            </p>

                            <div className="mt-2.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <MapPin
                                strokeWidth={1.75}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]"
                              />
                              <span className="min-w-0 break-words font-medium text-slate-700 dark:text-slate-300">
                                {locParts}
                                {ticket.pincode && (
                                  <>
                                    {" · "}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        jumpToPinInTriage(ticket.pincode!)
                                      }
                                      className="font-mono font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                    >
                                      PIN {ticket.pincode}
                                    </button>
                                  </>
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5 dark:border-[#1E293B]">
                            <div className="min-w-0 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              <span className="font-medium break-words text-slate-600 dark:text-slate-300">
                                {ticket.citizen_name}
                              </span>
                              {ticket.created_at && (
                                <span>
                                  {" "}
                                  · Submitted · {formatIST(ticket.created_at)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {STATUS_OPTIONS.map((statusOpt) => {
                                const active =
                                  normalizeTicketStatus(ticket.status) ===
                                  statusOpt;
                                const activeClass =
                                  statusOpt === "Resolved"
                                    ? "border-[#059669] bg-[#059669] text-white"
                                    : statusOpt === "In Progress"
                                      ? "border-[#D97706] bg-[#D97706] text-white"
                                      : "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]";
                                return (
                                  <button
                                    key={statusOpt}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleSingleTicketStatus(
                                        ticket.complaint_id,
                                        statusOpt
                                      )
                                    }
                                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
                                      active
                                        ? activeClass
                                        : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300 dark:hover:border-slate-600"
                                    } disabled:opacity-60`}
                                  >
                                    {statusOpt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {workspaceTab === "workload" && (
              <motion.div
                key="ws-workload"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                      Department Workload (14 Departments)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any department bar to inspect clickable sub-issues,
                      dynamic city hotspots, and citizen reports.
                    </p>
                  </div>
                </div>

                {loadingStats && !stats ? (
                  <div className="h-[390px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                ) : (
                  <div className="h-[410px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={departmentChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 44, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                          stroke={isDark ? "#1E293B" : "#E2E8F0"}
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{
                            fontSize: 11,
                            fill: isDark ? "#94A3B8" : "#64748B",
                          }}
                          axisLine={{ stroke: isDark ? "#1E293B" : "#E2E8F0" }}
                        />
                        <YAxis
                          type="category"
                          dataKey="department"
                          width={230}
                          tick={{
                            fontSize: 11,
                            fill: isDark ? "#E2E8F0" : "#334155",
                            fontWeight: 500,
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{
                            fill: isDark
                              ? "rgba(59, 130, 246, 0.08)"
                              : "rgba(30, 58, 138, 0.05)",
                          }}
                          contentStyle={{
                            borderRadius: "8px",
                            border: `1px solid ${isDark ? "#1E293B" : "#E2E8F0"}`,
                            backgroundColor: isDark ? "#111827" : "#FFFFFF",
                            color: isDark ? "#F8FAFC" : "#0F172A",
                            boxShadow: "none",
                            fontSize: "12px",
                          }}
                          itemStyle={{
                            color: isDark ? "#F8FAFC" : "#0F172A",
                          }}
                          labelStyle={{
                            color: isDark ? "#94A3B8" : "#475569",
                            fontWeight: 600,
                          }}
                          formatter={(value: number) => [
                            `${value} complaints`,
                            "Volume",
                          ]}
                        />
                        <Bar
                          dataKey="count"
                          radius={[0, 4, 4, 0]}
                          barSize={17}
                          className="cursor-pointer"
                          onClick={(entry) => {
                            if (entry?.department) {
                              void openDepartmentDrawer(
                                String(entry.department)
                              );
                            }
                          }}
                        >
                          {departmentChartData.map((item, idx) => (
                            <Cell
                              key={item.department}
                              fill={
                                selectedDept === item.department
                                  ? "#3B82F6"
                                  : idx === 0
                                    ? "#EA580C"
                                    : isDark
                                      ? "#2563EB"
                                      : "#1E3A8A"
                              }
                            />
                          ))}
                          <LabelList
                            dataKey="count"
                            position="right"
                            style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              fill: isDark ? "#CBD5E1" : "#334155",
                            }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </motion.div>
            )}

            {workspaceTab === "surges" && (
              <motion.div
                key="ws-surges"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <div className="mb-4 flex flex-col gap-3">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                      Grouped Reports
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Group reports by semantic similarity, 6-digit PIN code, or
                      complaint type.
                    </p>
                  </div>

                  {/* Row 1: Group By + Department Filter */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex h-9 items-center rounded-md border border-slate-200/80 bg-slate-100 p-0.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      {(
                        [
                          { id: "similarity", label: "Similarity" },
                          { id: "pincode", label: "PIN Code" },
                          { id: "issue_type", label: "Issue Type" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSurgeGroupBy(opt.id)}
                          className={`inline-flex h-full items-center rounded-[5px] px-3 text-sm transition ${
                            surgeGroupBy === opt.id
                              ? "bg-white font-medium text-slate-900 shadow-xs dark:bg-[#111827] dark:text-[#F8FAFC]"
                              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="Filter Grouped Reports by Department"
                      value={surgeDeptFilter}
                      onChange={(e) => setSurgeDeptFilter(e.target.value)}
                      className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition focus:border-[#163C7A] focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-200 dark:focus:border-[#3B82F6]"
                    >
                      <option value="All">All Departments (14)</option>
                      {ALL_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Row 2: Similarity Controls */}
                  {surgeGroupBy === "similarity" && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-slate-100 pt-2.5 dark:border-[#1E293B]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Scope
                        </span>
                        <div className="inline-flex h-8 items-center rounded-md border border-slate-200/80 bg-slate-100 p-0.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                          {(
                            [
                              {
                                id: "pan_india",
                                label: "Pan-India",
                                active: geoScope === "pan_india",
                              },
                              {
                                id: "same_city",
                                label: "Same City",
                                active:
                                  geoScope === "same_city" ||
                                  geoScope === "local",
                              },
                              {
                                id: "same_pin",
                                label: "Same PIN",
                                active: geoScope === "same_pin",
                              },
                            ] as const
                          ).map((scopeOpt) => (
                            <button
                              key={scopeOpt.id}
                              type="button"
                              onClick={() => setGeoScope(scopeOpt.id)}
                              className={`inline-flex h-full items-center rounded-[5px] px-2.5 text-xs transition ${
                                scopeOpt.active
                                  ? "bg-white font-medium text-slate-900 shadow-xs dark:bg-[#111827] dark:text-[#F8FAFC]"
                                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                              }`}
                            >
                              {scopeOpt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Match
                        </span>
                        <div className="inline-flex h-8 items-center rounded-md border border-slate-200/80 bg-slate-100 p-0.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                          {THRESHOLD_PRESETS.map((preset) => {
                            const isPresetActive =
                              Math.abs(threshold - preset.value) < 0.005;
                            return (
                              <button
                                key={preset.value}
                                type="button"
                                title={preset.title}
                                onClick={() => setThreshold(preset.value)}
                                className={`inline-flex h-full items-center rounded-[5px] px-2.5 text-xs transition ${
                                  isPresetActive
                                    ? "bg-white font-medium text-slate-900 shadow-xs dark:bg-[#111827] dark:text-[#F8FAFC]"
                                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 select-none sm:ml-auto dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={sameSubIssue}
                          onChange={(e) => setSameSubIssue(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-800 dark:border-slate-600 dark:accent-[#3B82F6]"
                        />
                        <span>Exact sub-issue</span>
                      </label>
                    </div>
                  )}
                </div>

                {clusterBanner && (
                  <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                      <span>{clusterBanner}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setClusterBanner(null)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      aria-label="Dismiss banner"
                    >
                      <X strokeWidth={1.75} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {surgeGroupBy === "pincode" ? (
                  pinGroupedSurges.length === 0 ? (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-400">
                      No live complaints with a 6-digit PIN code match this
                      filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {pinGroupedSurges.map((group) => {
                        const isExpanded = Boolean(
                          expandedPinGroups[group.pincode]
                        );
                        const groupStatus = deriveGroupStatus(
                          group.tickets.map((t) => t.status)
                        );
                        const allResolved = groupStatus === "Resolved";
                        const isGroupBusy =
                          updatingClusterId === `PIN-${group.pincode}`;
                        return (
                          <div
                            key={group.pincode}
                            className={`flex flex-col justify-between rounded-xl border border-[#E2E8F0] p-5 transition hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A] ${
                              group.criticalCount > 0
                                ? "border-l-4 border-l-red-600 bg-[#F8FAFC]/50"
                                : "border-l-4 border-l-slate-300 bg-[#F8FAFC]/50 dark:border-l-slate-700"
                            }`}
                          >
                            <div>
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      jumpToPinInTriage(group.pincode)
                                    }
                                    className="rounded bg-[#163C7A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums hover:bg-[#F97316] dark:bg-[#2563EB]"
                                  >
                                    PIN {group.pincode}
                                  </button>
                                  {group.criticalCount > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                                      {group.criticalCount} Critical
                                    </span>
                                  )}
                                  <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                                    {group.tickets.length}{" "}
                                    {group.tickets.length === 1
                                      ? "report"
                                      : "reports"}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToPinInTriage(group.pincode)
                                  }
                                  className="text-xs font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                >
                                  View in Triage →
                                </button>
                              </div>

                              <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                PIN {group.pincode} · {group.locationLabel}
                              </p>

                              <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                {group.departments.size}{" "}
                                {group.departments.size === 1
                                  ? "department"
                                  : "departments"}{" "}
                                · {group.subIssues.size}{" "}
                                {group.subIssues.size === 1
                                  ? "issue type"
                                  : "issue types"}{" "}
                                ·{" "}
                                {Object.entries(group.languages)
                                  .map(
                                    ([lang, count]) =>
                                      `${getLanguageLabel(lang)}: ${count}`
                                  )
                                  .join(" · ")}
                              </p>

                              <div className="mt-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPinGroups((prev) => ({
                                      ...prev,
                                      [group.pincode]: !isExpanded,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#163C7A] hover:text-[#F97316] dark:text-[#60A5FA]"
                                >
                                  {isExpanded ? (
                                    <ChevronDown
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  ) : (
                                    <ChevronRight
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  )}
                                  {isExpanded
                                    ? "Hide reports"
                                    : `Show ${group.tickets.length} ${
                                        group.tickets.length === 1
                                          ? "report"
                                          : "reports"
                                      }`}
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-2 border-t border-[#E2E8F0] pt-2 dark:border-[#1E293B]">
                                    {group.tickets.map((t) => {
                                      const isBusy =
                                        busyTicketId === t.complaint_id;
                                      return (
                                        <div
                                          key={t.complaint_id}
                                          className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs dark:border-[#1E293B] dark:bg-[#111827]"
                                        >
                                          <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                                              {t.complaint_id} ·{" "}
                                              {t.department}
                                              {t.sub_issue_title
                                                ? ` / ${t.sub_issue_title}`
                                                : ""}
                                            </span>
                                            <span className="text-slate-500 dark:text-slate-400">
                                              {getLanguageLabel(t.language)}
                                            </span>
                                          </div>
                                          <p className="leading-relaxed text-slate-800 dark:text-slate-200">
                                            {t.complaint_text}
                                          </p>
                                          <div className="mt-2 flex flex-wrap items-center gap-1">
                                            {STATUS_OPTIONS.map((statusOpt) => {
                                              const active =
                                                normalizeTicketStatus(
                                                  t.status
                                                ) === statusOpt;
                                              return (
                                                <button
                                                  key={statusOpt}
                                                  type="button"
                                                  disabled={isBusy}
                                                  onClick={() =>
                                                    void handleSingleTicketStatus(
                                                      t.complaint_id,
                                                      statusOpt
                                                    )
                                                  }
                                                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                                                    active
                                                      ? statusOpt === "Resolved"
                                                        ? "border-[#059669] bg-[#059669] text-white"
                                                        : statusOpt ===
                                                            "In Progress"
                                                          ? "border-[#D97706] bg-[#D97706] text-white"
                                                          : "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                                      : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300"
                                                  } disabled:opacity-60`}
                                                >
                                                  {statusOpt}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            {group.uniformDeptSubIssue &&
                              group.tickets.length > 1 && (
                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 dark:border-[#1E293B]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                      Status:
                                    </span>
                                    <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                      {groupStatus}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isGroupBusy}
                                      onClick={() =>
                                        void handleBatchGroupStatus(
                                          `PIN-${group.pincode}`,
                                          group.tickets.map(
                                            (t) => t.complaint_id
                                          ),
                                          allResolved ? "Open" : "In Progress",
                                          ""
                                        )
                                      }
                                      className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300 disabled:opacity-60"
                                    >
                                      {allResolved ? "Reopen" : "In Progress"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isGroupBusy || allResolved}
                                      onClick={() =>
                                        void handleBatchGroupStatus(
                                          `PIN-${group.pincode}`,
                                          group.tickets.map(
                                            (t) => t.complaint_id
                                          ),
                                          "Resolved",
                                          `Resolved PIN ${group.pincode} uniform issue group.`
                                        )
                                      }
                                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                                        allResolved
                                          ? "border-[#059669] bg-[#059669] text-white"
                                          : "border-[#059669] bg-emerald-50 text-[#059669] hover:bg-[#059669] hover:text-white dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400"
                                      } disabled:opacity-60`}
                                    >
                                      {allResolved
                                        ? "Group Resolved"
                                        : "Mark Group Resolved"}
                                    </button>
                                  </div>
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : surgeGroupBy === "issue_type" ? (
                  issueTypeGroupedSurges.length === 0 ? (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-400">
                      No live complaints match this department filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {issueTypeGroupedSurges.map((group) => {
                        const isExpanded = Boolean(
                          expandedIssueGroups[group.key]
                        );
                        return (
                          <div
                            key={group.key}
                            className={`flex flex-col justify-between rounded-xl border border-[#E2E8F0] p-5 transition hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A] ${
                              group.criticalCount > 0
                                ? "border-l-4 border-l-red-600 bg-[#F8FAFC]/50"
                                : "border-l-4 border-l-slate-300 bg-[#F8FAFC]/50 dark:border-l-slate-700"
                            }`}
                          >
                            <div>
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {group.criticalCount > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                                      {group.criticalCount} Critical
                                    </span>
                                  )}
                                  <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                                    {group.tickets.length}{" "}
                                    {group.tickets.length === 1
                                      ? "report"
                                      : "reports"}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openDepartmentDrawer(group.department)
                                  }
                                  className="text-xs font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                >
                                  {group.department}
                                </button>
                              </div>

                              <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                {group.department} / {group.subIssue}
                              </p>

                              {group.pincodes.length > 0 && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    PINs:
                                  </span>
                                  {group.pincodes.map((pin) => (
                                    <button
                                      key={pin}
                                      type="button"
                                      onClick={() => jumpToPinInTriage(pin)}
                                      className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#163C7A] hover:border-[#F97316] hover:text-[#F97316] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]"
                                    >
                                      {pin}
                                    </button>
                                  ))}
                                </div>
                              )}

                              <p className="mt-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                {Object.entries(group.languages)
                                  .map(
                                    ([lang, count]) =>
                                      `${getLanguageLabel(lang)}: ${count}`
                                  )
                                  .join(" · ")}
                              </p>

                              <div className="mt-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIssueGroups((prev) => ({
                                      ...prev,
                                      [group.key]: !isExpanded,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#163C7A] hover:text-[#F97316] dark:text-[#60A5FA]"
                                >
                                  {isExpanded ? (
                                    <ChevronDown
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  ) : (
                                    <ChevronRight
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  )}
                                  {isExpanded
                                    ? "Hide reports"
                                    : `Show ${group.tickets.length} ${
                                        group.tickets.length === 1
                                          ? "report"
                                          : "reports"
                                      }`}
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-2 border-t border-[#E2E8F0] pt-2 dark:border-[#1E293B]">
                                    {group.tickets.map((t) => {
                                      const isBusy =
                                        busyTicketId === t.complaint_id;
                                      return (
                                        <div
                                          key={t.complaint_id}
                                          className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs dark:border-[#1E293B] dark:bg-[#111827]"
                                        >
                                          <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                                              {t.complaint_id} ·{" "}
                                              {t.location_label}
                                              {t.pincode
                                                ? ` · PIN ${t.pincode}`
                                                : ""}
                                            </span>
                                            <span className="text-slate-500 dark:text-slate-400">
                                              {getLanguageLabel(t.language)}
                                            </span>
                                          </div>
                                          <p className="leading-relaxed text-slate-800 dark:text-slate-200">
                                            {t.complaint_text}
                                          </p>
                                          <div className="mt-2 flex flex-wrap items-center gap-1">
                                            {STATUS_OPTIONS.map((statusOpt) => {
                                              const active =
                                                normalizeTicketStatus(
                                                  t.status
                                                ) === statusOpt;
                                              return (
                                                <button
                                                  key={statusOpt}
                                                  type="button"
                                                  disabled={isBusy}
                                                  onClick={() =>
                                                    void handleSingleTicketStatus(
                                                      t.complaint_id,
                                                      statusOpt
                                                    )
                                                  }
                                                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                                                    active
                                                      ? statusOpt === "Resolved"
                                                        ? "border-[#059669] bg-[#059669] text-white"
                                                        : statusOpt ===
                                                            "In Progress"
                                                          ? "border-[#D97706] bg-[#D97706] text-white"
                                                          : "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                                      : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300"
                                                  } disabled:opacity-60`}
                                                >
                                                  {statusOpt}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : loadingClusters ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {[1, 2].map((n) => (
                      <div
                        key={n}
                        className="h-44 animate-pulse rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1E293B] dark:bg-[#0B1120]"
                      />
                    ))}
                  </div>
                ) : filteredSimilarityClusters.length === 0 ? (
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-400">
                    {geoScope === "same_pin" ? (
                      <>
                        No duplicate surges found within the same 6-digit PIN
                        code yet. Submit two similar reports with the same PIN
                        to test.
                      </>
                    ) : (
                      <>
                        No duplicate clusters found at threshold{" "}
                        <span className="font-mono tabular-nums">
                          {threshold.toFixed(2)}
                        </span>{" "}
                        (
                        {geoScope === "local" || geoScope === "same_city"
                          ? "Same City"
                          : "Pan-India"}
                        ). Try selecting Broad Theme (0.72).
                      </>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {filteredSimilarityClusters.map((cluster) => {
                      const isUpdating =
                        updatingClusterId === cluster.cluster_id;
                      const isExpanded = Boolean(
                        expandedClusters[cluster.cluster_id]
                      );
                      return (
                        <div
                          key={cluster.cluster_id}
                          className={`flex flex-col justify-between rounded-xl border border-[#E2E8F0] p-5 transition hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A] ${
                            cluster.is_emergency
                              ? "border-l-4 border-l-red-600 bg-[#F8FAFC]/50"
                              : "border-l-4 border-l-slate-300 bg-[#F8FAFC]/50 dark:border-l-slate-700"
                          }`}
                        >
                          <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-[#163C7A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums dark:bg-[#2563EB]">
                                  {cluster.cluster_id}
                                </span>
                                {cluster.is_emergency && (
                                  <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                                    Emergency
                                  </span>
                                )}
                                <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                                  {cluster.count} reports
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openDepartmentDrawer(cluster.department)
                                  }
                                  className="text-xs font-semibold text-[#163C7A] underline-offset-2 hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                >
                                  {cluster.department}
                                </button>
                                {sameSubIssue && cluster.sub_issue && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400">
                                    · {cluster.sub_issue}
                                  </span>
                                )}
                              </div>
                            </div>

                            <p className="text-sm font-semibold leading-snug text-slate-900 dark:text-[#F8FAFC]">
                              {cluster.medoid_text}
                            </p>

                            <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                              <MapPin
                                strokeWidth={1.75}
                                className="h-3.5 w-3.5 shrink-0 text-[#F97316]"
                              />
                              {cluster.pincode && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      jumpToPinInTriage(cluster.pincode!)
                                    }
                                    className="font-mono font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                  >
                                    PIN {cluster.pincode}
                                  </button>
                                  <span>·</span>
                                </>
                              )}
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {cluster.location_label || cluster.top_ward}
                              </span>
                              <span>·</span>
                              <span>
                                {Object.entries(cluster.languages)
                                  .map(
                                    ([lang, count]) =>
                                      `${getLanguageLabel(lang)}: ${count}`
                                  )
                                  .join(" · ")}
                              </span>
                            </p>

                            {/* Expandable Merged Reports */}
                            {cluster.members && cluster.members.length > 0 && (
                              <div className="mt-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedClusters((prev) => ({
                                      ...prev,
                                      [cluster.cluster_id]: !isExpanded,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#163C7A] hover:text-[#F97316] dark:text-[#60A5FA]"
                                >
                                  {isExpanded ? (
                                    <ChevronDown
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  ) : (
                                    <ChevronRight
                                      strokeWidth={1.75}
                                      className="h-3.5 w-3.5"
                                    />
                                  )}
                                  <span>
                                    {isExpanded
                                      ? "Hide merged reports"
                                      : `Show ${cluster.count} merged reports`}
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-1.5 border-l-2 border-[#E2E8F0] pl-3 dark:border-[#1E293B]">
                                    {cluster.members.map((member) => {
                                      const crossLingual = isCrossLingualMatch(
                                        cluster.medoid_text,
                                        member.complaint_text,
                                        member.language
                                      );
                                      return (
                                        <div
                                          key={member.complaint_id}
                                          className="rounded-md border border-[#E2E8F0] bg-white p-2 text-xs dark:border-[#1E293B] dark:bg-[#111827]"
                                        >
                                          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                                            {crossLingual.isCrossLingual && (
                                              <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                                                Matched from{" "}
                                                {crossLingual.label}
                                              </span>
                                            )}
                                            <span className="font-semibold text-[#163C7A] dark:text-[#60A5FA]">
                                              {getLanguageLabel(member.language)}
                                            </span>
                                            <span className="text-slate-400">
                                              ·
                                            </span>
                                            <span className="text-slate-500 dark:text-slate-400">
                                              {member.location}
                                            </span>
                                          </div>
                                          <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                                            {member.complaint_text}
                                          </p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 dark:border-[#1E293B]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Status:
                              </span>
                              <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                {cluster.status}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() =>
                                  void handleClusterStatusUpdate(
                                    cluster,
                                    cluster.status === "Resolved"
                                      ? "Open"
                                      : "In Progress"
                                  )
                                }
                                className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300 disabled:opacity-60"
                              >
                                {cluster.status === "Resolved"
                                  ? "Reopen"
                                  : "In Progress"}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isUpdating || cluster.status === "Resolved"
                                }
                                onClick={() =>
                                  void handleClusterStatusUpdate(
                                    cluster,
                                    "Resolved"
                                  )
                                }
                                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  cluster.status === "Resolved"
                                    ? "border-[#059669] bg-[#059669] text-white"
                                    : "border-[#059669] bg-emerald-50 text-[#059669] hover:bg-[#059669] hover:text-white dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400 dark:hover:bg-[#059669] dark:hover:text-white"
                                } disabled:opacity-60`}
                              >
                                {cluster.status === "Resolved"
                                  ? "Cluster Resolved"
                                  : "Mark Cluster Resolved"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Slide-Over Deep-Dive Drawer */}
      <AnimatePresence>
        {selectedDept && (
          <>
            <motion.div
              key="drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedDept(null)}
              className="fixed inset-0 z-40 bg-slate-900/35 dark:bg-black/60"
            />
            <motion.aside
              key="drawer-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 36 }}
              className="fixed top-0 right-0 z-50 flex h-full w-full max-w-xl flex-col border-l border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]"
              aria-label="Department Deep Dive Drawer"
            >
              <div className="flex items-start justify-between border-b border-[#E2E8F0] px-6 py-5 dark:border-[#1E293B]">
                <div>
                  <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs font-semibold text-[#163C7A] tabular-nums dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA]">
                    {deptDetail?.code ?? "LOADING"}
                  </span>
                  <h3 className="mt-1.5 text-xl font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                    {selectedDept}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDept(null)}
                  className="rounded-lg border border-[#E2E8F0] p-1.5 text-slate-500 transition hover:bg-[#F8FAFC] hover:text-slate-800 dark:border-[#1E293B] dark:text-slate-400 dark:hover:bg-[#0B1120] dark:hover:text-white"
                  aria-label="Close drawer"
                >
                  <X strokeWidth={1.75} className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto p-6">
                {loadingDept || !deptDetail ? (
                  <div className="space-y-4">
                    <div className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="h-44 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                  </div>
                ) : (
                  <>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {deptDetail.description}
                    </p>

                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold tabular-nums">
                        <span className="text-[#DC2626] dark:text-red-400">
                          Emergency: {deptDetail.emergency_count}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          Total: {deptDetail.total_tickets}
                        </span>
                        <span className="text-[#059669] dark:text-emerald-400">
                          Routine: {deptDetail.routine_count}
                        </span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          style={{
                            width: `${
                              deptDetail.total_tickets
                                ? (deptDetail.emergency_count /
                                    deptDetail.total_tickets) *
                                  100
                                : 0
                            }%`,
                          }}
                          className="h-full bg-[#DC2626]"
                        />
                        <div
                          style={{
                            width: `${
                              deptDetail.total_tickets
                                ? (deptDetail.routine_count /
                                    deptDetail.total_tickets) *
                                  100
                                : 0
                            }%`,
                          }}
                          className="h-full bg-[#059669]"
                        />
                      </div>
                    </div>

                    {/* Clickable Sub-Issues */}
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h4 className="text-sm font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                          Sub-Issue Breakdown &amp; SLAs
                        </h4>
                        {activeSubId && (
                          <button
                            type="button"
                            onClick={() => setActiveSubId(null)}
                            className="text-xs font-semibold text-[#F97316] hover:underline"
                          >
                            Reset to All Sub-Issues
                          </button>
                        )}
                      </div>
                      <div className="space-y-2">
                        {deptDetail.sub_issue_breakdown.map((sub) => {
                          const isSelected = activeSubId === sub.id;
                          return (
                            <div
                              key={sub.id}
                              className={`rounded-lg border transition ${
                                isSelected
                                  ? "border-[#163C7A] bg-[#F8FAFC] dark:border-[#3B82F6] dark:bg-[#0B1120]"
                                  : "border-[#E2E8F0] bg-white hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:hover:border-slate-700"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveSubId(isSelected ? null : sub.id)
                                }
                                className="flex w-full items-start justify-between gap-2 p-3 text-left"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] font-bold text-[#F97316] tabular-nums">
                                      {sub.id}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                      {sub.title}
                                    </span>
                                  </div>
                                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    <Clock
                                      strokeWidth={1.75}
                                      className="h-3 w-3"
                                    />
                                    SLA: {sub.sla}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-semibold text-[#163C7A] tabular-nums dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA]">
                                    {sub.ticket_count} ({sub.percentage}%)
                                  </span>
                                  {isSelected ? (
                                    <ChevronDown
                                      strokeWidth={1.75}
                                      className="h-4 w-4 text-[#163C7A] dark:text-[#60A5FA]"
                                    />
                                  ) : (
                                    <ChevronRight
                                      strokeWidth={1.75}
                                      className="h-4 w-4 text-slate-400"
                                    />
                                  )}
                                </div>
                              </button>

                              {isSelected && (
                                <div className="border-t border-[#E2E8F0] bg-white p-3 dark:border-[#1E293B] dark:bg-[#111827]">
                                  <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                    Citizen Issues ({sub.issues.length})
                                  </p>
                                  {sub.issues.length === 0 ? (
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                      No citizen issues currently under this
                                      sub-issue.
                                    </p>
                                  ) : (
                                    <div className="space-y-2">
                                      {sub.issues.map((iss) => {
                                        const isBusy =
                                          busyTicketId === iss.complaint_id;
                                        return (
                                          <div
                                            key={iss.complaint_id}
                                            className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:border-[#1E293B] dark:bg-[#0B1120]"
                                          >
                                            <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                              <span
                                                className={`h-1.5 w-1.5 rounded-full ${getPriorityDot(
                                                  iss.priority
                                                )}`}
                                              />
                                              <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                                                {iss.complaint_id}
                                              </span>
                                              <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]">
                                                {getLanguageLabel(iss.language)}
                                              </span>
                                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                                {iss.location_label}
                                                {iss.pincode && (
                                                  <>
                                                    {" · "}
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        jumpToPinInTriage(
                                                          iss.pincode!
                                                        )
                                                      }
                                                      className="font-mono font-semibold text-[#163C7A] hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                                                    >
                                                      PIN {iss.pincode}
                                                    </button>
                                                  </>
                                                )}
                                              </span>
                                            </div>
                                            <p className="text-xs leading-relaxed break-words text-slate-800 dark:text-slate-200">
                                              {iss.complaint_text}
                                            </p>
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                              <span className="min-w-0 break-words text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                                {iss.citizen_name}
                                                {iss.created_at
                                                  ? ` · Submitted · ${formatIST(iss.created_at)}`
                                                  : ""}
                                              </span>
                                              <div className="flex items-center gap-1">
                                                {STATUS_OPTIONS.map(
                                                  (statusOpt) => {
                                                    const active =
                                                      normalizeTicketStatus(
                                                        iss.status
                                                      ) === statusOpt;
                                                    const activeClass =
                                                        statusOpt === "Resolved"
                                                          ? "border-[#059669] bg-[#059669] text-white"
                                                          : statusOpt ===
                                                              "In Progress"
                                                            ? "border-[#D97706] bg-[#D97706] text-white"
                                                            : "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]";
                                                    return (
                                                      <button
                                                        key={statusOpt}
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() =>
                                                          void handleSingleTicketStatus(
                                                            iss.complaint_id,
                                                            statusOpt
                                                          )
                                                        }
                                                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                                                          active
                                                            ? activeClass
                                                            : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300"
                                                        } disabled:opacity-60`}
                                                      >
                                                        {statusOpt}
                                                      </button>
                                                    );
                                                  }
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Dynamic Location Hotspots */}
                    <div>
                      <h4 className="mb-3 text-sm font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                        Location Hotspots{" "}
                        {activeSubIssue ? `· ${activeSubIssue.id}` : ""}
                      </h4>
                      {displayedHotspots.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No location hotspots recorded for this selection.
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2.5">
                          {displayedHotspots.map((spot) => (
                            <div
                              key={spot.ward}
                              className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs dark:border-[#1E293B] dark:bg-[#0B1120]"
                            >
                              <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                                {spot.ward}
                              </span>
                              <span className="ml-2 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono font-bold text-[#F97316] tabular-nums dark:border-[#1E293B] dark:bg-[#111827]">
                                {spot.count}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {deptDetail.top_medoids.length > 0 && (
                      <div>
                        <h4 className="mb-3 text-sm font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                          Representative Citizen Complaints
                        </h4>
                        <div className="space-y-2.5">
                          {deptDetail.top_medoids.map((medoid) => (
                            <div
                              key={medoid.complaint_id}
                              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1E293B] dark:bg-[#0B1120]"
                            >
                              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                                  {medoid.complaint_id}
                                </span>
                                <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]">
                                  {getLanguageLabel(medoid.language)}
                                </span>
                                <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                  {medoid.ward}
                                </span>
                              </div>
                              <p className="text-xs leading-relaxed break-words text-slate-800 dark:text-slate-200">
                                {medoid.complaint_text}
                              </p>
                              {medoid.created_at && (
                                <p className="mt-1.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                  Submitted · {formatIST(medoid.created_at)}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
