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
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import {
  DEPARTMENT_COLORS,
  getDepartmentColor,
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

const STATUS_OPTIONS: GrievanceStatus[] = ["Pending", "Action Taken", "Resolved"];
const ALL_DEPARTMENTS = Object.keys(DEPARTMENT_COLORS);

const THRESHOLD_PRESETS = [
  { label: "Broad Theme", value: 0.72 },
  { label: "Balanced", value: 0.8 },
  { label: "Strict Match", value: 0.88 },
] as const;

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
  const [urgentDept, setUrgentDept] = useState<string>("All");
  const [urgentPriority, setUrgentPriority] = useState<string>("ALL");
  const [sortMode, setSortMode] = useState<UrgentSortMode>("urgency");

  const [clusters, setClusters] = useState<ClusterSummary[]>([]);
  const [threshold, setThreshold] = useState<number>(0.8);
  const [debouncedThreshold, setDebouncedThreshold] = useState<number>(0.8);
  const [geoScope, setGeoScope] = useState<ClusterGeoScope>("pan_india");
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

  const loadUrgent = useCallback(async () => {
    setLoadingUrgent(true);
    try {
      const data = await api.getUrgentQueue("live", urgentDept, sortMode);
      setUrgentTickets(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load triage queue."
      );
    } finally {
      setLoadingUrgent(false);
    }
  }, [urgentDept, sortMode]);

  const loadClusters = useCallback(
    async (th: number, gs: ClusterGeoScope) => {
      setLoadingClusters(true);
      try {
        const data = await api.getClusters(th, "live", gs);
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
  }, [loadStats, refreshSignal]);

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
    void loadClusters(debouncedThreshold, geoScope);
  }, [debouncedThreshold, geoScope, loadClusters, refreshSignal]);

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
    setBusyTicketId(complaintId);
    setError(null);
    try {
      await api.updateStatus([complaintId], nextStatus);
      setUrgentTickets((prev) =>
        prev.map((t) =>
          t.complaint_id === complaintId ? { ...t, status: nextStatus } : t
        )
      );
      setDeptDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sub_issue_breakdown: prev.sub_issue_breakdown.map((sub) => ({
            ...sub,
            issues: sub.issues.map((iss) =>
              iss.complaint_id === complaintId
                ? { ...iss, status: nextStatus }
                : iss
            ),
          })),
        };
      });
      await loadStats();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update ticket status."
      );
    } finally {
      setBusyTicketId(null);
    }
  };

  const handleClusterStatusUpdate = async (
    cluster: ClusterSummary,
    nextStatus: "Open" | "In Progress" | "Resolved"
  ) => {
    setUpdatingClusterId(cluster.cluster_id);
    setError(null);
    setClusterBanner(null);
    try {
      const note =
        nextStatus === "Resolved"
          ? `Resolved via ${cluster.cluster_id} (${cluster.department}) surge cluster.`
          : "";
      const res = await api.patchTicketStatus(
        cluster.complaint_ids,
        nextStatus,
        note
      );
      setClusters((prev) =>
        prev.map((c) =>
          c.cluster_id === cluster.cluster_id ? { ...c, status: nextStatus } : c
        )
      );
      if (nextStatus === "Resolved") {
        setClusterBanner(
          `Resolved ${res.updated_count} linked complaints across languages in 1 action.`
        );
      } else {
        setClusterBanner(
          `Updated ${res.updated_count} linked complaints to "${nextStatus}".`
        );
      }
      await Promise.all([loadStats(), loadUrgent()]);
      if (selectedDept && selectedDept === cluster.department) {
        const refreshed = await api.getDepartmentDetail(selectedDept, "live");
        setDeptDetail(refreshed);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update cluster status."
      );
    } finally {
      setUpdatingClusterId(null);
    }
  };

  // Apply priority filter and pin lastSubmittedTicketId at the very top
  const filteredUrgentTickets = useMemo(() => {
    const base =
      urgentPriority === "ALL"
        ? urgentTickets
        : urgentTickets.filter((t) => t.priority === urgentPriority);

    if (!lastSubmittedTicketId) return base;
    const pinned = base.find((t) => t.complaint_id === lastSubmittedTicketId);
    if (!pinned) return base;
    return [pinned, ...base.filter((t) => t.complaint_id !== lastSubmittedTicketId)];
  }, [urgentTickets, urgentPriority, lastSubmittedTicketId]);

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
      sub: "Live citizen queue",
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
      value: stats ? stats.critical_emergencies.toLocaleString() : "—",
      sub: "Immediate dispatch signals",
      icon: AlertOctagon,
      dot: "bg-[#DC2626]",
    },
    {
      label: "Active Surges",
      value: stats ? stats.active_surges.toLocaleString() : "—",
      sub: "Duplicate clusters",
      icon: Flame,
      dot: "bg-[#D97706]",
    },
    {
      label: "Resolved Tickets",
      value: stats ? stats.resolved_count.toLocaleString() : "—",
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
      badge: stats ? stats.critical_emergencies : 0,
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
      badge: clusters.length,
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#1E293B] sm:px-5">
          <div className="flex items-center gap-1 overflow-x-auto">
            {workspaceTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceTab(tab.id)}
                  className={`relative flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold tracking-tight transition-colors sm:text-sm ${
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
                      className="absolute right-2 -bottom-2.5 left-2 h-0.5 rounded-full bg-[#163C7A] dark:bg-[#3B82F6]"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <span className="hidden text-xs text-slate-400 dark:text-slate-500 sm:inline">
            Live citizen grievances only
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
                      const locParts = [ticket.location_label, ticket.landmark]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <div
                          key={ticket.complaint_id}
                          className={`flex flex-col justify-between rounded-lg border p-4 transition ${
                            isJustSubmitted
                              ? "border-[#F97316] bg-orange-50/30 dark:border-[#F97316]/80 dark:bg-orange-950/20"
                              : "border-[#E2E8F0] bg-[#F8FAFC]/50 hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A]"
                          }`}
                        >
                          <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isJustSubmitted && (
                                  <span className="rounded border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#F97316] uppercase dark:border-orange-800 dark:bg-orange-950/60">
                                    Just Submitted
                                  </span>
                                )}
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
                                <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]">
                                  {getLanguageLabel(ticket.language)}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                  <Clock
                                    strokeWidth={1.75}
                                    className="h-3 w-3 text-[#163C7A] dark:text-[#60A5FA]"
                                  />
                                  SLA: {ticket.sla}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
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
                                const active = ticket.status === statusOpt;
                                const activeClass =
                                  statusOpt === "Resolved"
                                    ? "border-[#059669] bg-[#059669] text-white"
                                    : statusOpt === "Action Taken"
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
                  <div className="h-[390px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={departmentChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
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
                          dataKey="shortName"
                          width={180}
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
                              : "rgba(22, 60, 122, 0.04)",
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
                          labelFormatter={(_, payload) =>
                            payload?.[0]?.payload?.department ?? ""
                          }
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
                          {departmentChartData.map((item) => (
                            <Cell
                              key={item.department}
                              fill={
                                selectedDept === item.department
                                  ? "#F97316"
                                  : getDepartmentColor(item.department)
                              }
                            />
                          ))}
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
                <div className="mb-4 flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                      Duplicate Surge Clusters
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Related citizen reports grouped across languages. Expand any
                      cluster to inspect its merged complaints.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* Pan-India vs Same City Toggle */}
                    <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <button
                        type="button"
                        onClick={() => setGeoScope("pan_india")}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          geoScope === "pan_india"
                            ? "bg-white text-[#163C7A] ring-1 ring-[#E2E8F0] dark:bg-[#111827] dark:text-[#F8FAFC] dark:ring-[#1E293B]"
                            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        Pan-India
                      </button>
                      <button
                        type="button"
                        onClick={() => setGeoScope("local")}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          geoScope === "local"
                            ? "bg-white text-[#163C7A] ring-1 ring-[#E2E8F0] dark:bg-[#111827] dark:text-[#F8FAFC] dark:ring-[#1E293B]"
                            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        Same City
                      </button>
                    </div>

                    {/* Preset Buttons + Threshold Slider */}
                    <div className="flex flex-col gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {THRESHOLD_PRESETS.map((preset) => {
                          const isPresetActive =
                            Math.abs(threshold - preset.value) < 0.005;
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => setThreshold(preset.value)}
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
                                isPresetActive
                                  ? "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                  : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300"
                              }`}
                            >
                              {preset.label} ({preset.value.toFixed(2)})
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <SlidersHorizontal
                          strokeWidth={1.75}
                          className="h-3.5 w-3.5 text-[#163C7A] dark:text-[#60A5FA]"
                        />
                        <input
                          type="range"
                          aria-label="Similarity Threshold"
                          min={0.7}
                          max={0.95}
                          step={0.01}
                          value={threshold}
                          onChange={(e) =>
                            setThreshold(parseFloat(e.target.value))
                          }
                          className="civic-slider w-40 flex-1 cursor-pointer"
                        />
                        <span className="font-mono text-xs font-bold text-[#F97316] tabular-nums">
                          {threshold.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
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

                {loadingClusters ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {[1, 2].map((n) => (
                      <div
                        key={n}
                        className="h-44 animate-pulse rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1E293B] dark:bg-[#0B1120]"
                      />
                    ))}
                  </div>
                ) : clusters.length === 0 ? (
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-400">
                    No duplicate clusters found at threshold{" "}
                    <span className="font-mono tabular-nums">
                      {threshold.toFixed(2)}
                    </span>{" "}
                    ({geoScope === "local" ? "Same City" : "Pan-India"}). Try
                    selecting Broad Theme (0.72).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {clusters.map((cluster) => {
                      const isUpdating =
                        updatingClusterId === cluster.cluster_id;
                      const isExpanded = Boolean(
                        expandedClusters[cluster.cluster_id]
                      );
                      return (
                        <div
                          key={cluster.cluster_id}
                          className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/50 p-4 transition hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A]"
                        >
                          <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-[#163C7A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums dark:bg-[#2563EB]">
                                  {cluster.cluster_id}
                                </span>
                                <span className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-[#F97316] tabular-nums dark:border-orange-900/60 dark:bg-orange-950/40">
                                  {cluster.count} reports
                                </span>
                                {cluster.is_emergency && (
                                  <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                                    Emergency
                                  </span>
                                )}
                                {Object.keys(cluster.languages).length > 1 && (
                                  <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                                    Cross-Lingual Match
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  void openDepartmentDrawer(cluster.department)
                                }
                                className="text-xs font-semibold text-[#163C7A] underline-offset-2 hover:text-[#F97316] hover:underline dark:text-[#60A5FA]"
                              >
                                {cluster.department}
                              </button>
                            </div>

                            <p className="text-sm font-semibold leading-snug text-slate-900 dark:text-[#F8FAFC]">
                              {cluster.medoid_text}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                                <MapPin
                                  strokeWidth={1.75}
                                  className="h-3 w-3 text-[#F97316]"
                                />
                                {cluster.location_label || cluster.top_ward}
                              </span>
                              {Object.entries(cluster.languages).map(
                                ([lang, count]) => (
                                  <span
                                    key={lang}
                                    className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300"
                                  >
                                    {getLanguageLabel(lang)}: {count}
                                  </span>
                                )
                              )}
                            </div>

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
                                                Cross-Lingual Match •{" "}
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
                                                      iss.status === statusOpt;
                                                    const activeClass =
                                                      statusOpt === "Resolved"
                                                        ? "border-[#059669] bg-[#059669] text-white"
                                                        : statusOpt ===
                                                            "Action Taken"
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
