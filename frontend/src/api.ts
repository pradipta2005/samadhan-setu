import type {
  AnalyzeRequest,
  AnalyzeResponse,
  ClusterGeoScope,
  ClusterSummary,
  ConfirmIssueResponse,
  DataScope,
  DemoChip,
  DepartmentDetailResponse,
  GrievanceStatus,
  PingResponse,
  SemanticPoint,
  StatsResponse,
  TicketDetailResponse,
  TicketStatusPatchResponse,
  UpdateStatusResponse,
  UrgentSortMode,
  UrgentTicket,
} from "./types";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data?.detail) {
        detail = data.detail;
      }
    } catch {
      // Ignore parse error on non-JSON error body
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export const api = {
  ping: () => requestJson<PingResponse>("/api/ping"),
  getDemoChips: () => requestJson<DemoChip[]>("/api/demo-chips"),
  analyze: (payload: AnalyzeRequest) =>
    requestJson<AnalyzeResponse>("/api/analyze", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  confirmIssue: (complaintId: string, action: "add" | "remove" = "add") =>
    requestJson<ConfirmIssueResponse>("/api/confirm-issue", {
      method: "POST",
      body: JSON.stringify({ complaint_id: complaintId, action }),
    }),
  getStats: (scope: DataScope = "live") =>
    requestJson<StatsResponse>(`/api/stats?scope=${scope}`),
  getClusters: (
    threshold: number,
    scope: DataScope = "live",
    geoScope: ClusterGeoScope = "pan_india"
  ) =>
    requestJson<ClusterSummary[]>(
      `/api/clusters?threshold=${threshold.toFixed(2)}&scope=${scope}&geo_scope=${geoScope}`
    ),
  getUrgentQueue: (
    scope: DataScope = "live",
    department: string = "All",
    sort: UrgentSortMode = "urgency"
  ) =>
    requestJson<UrgentTicket[]>(
      `/api/urgent?scope=${scope}&department=${encodeURIComponent(department)}&sort=${sort}`
    ),
  getDepartmentDetail: (deptName: string, scope: DataScope = "live") =>
    requestJson<DepartmentDetailResponse>(
      `/api/department/${encodeURIComponent(deptName)}?scope=${scope}`
    ),
  updateStatus: (complaintIds: string[], status: GrievanceStatus) =>
    requestJson<UpdateStatusResponse>("/api/update-status", {
      method: "POST",
      body: JSON.stringify({ complaint_ids: complaintIds, status }),
    }),
  patchTicketStatus: (
    ticketIds: string[],
    status: "Open" | "In Progress" | "Resolved",
    resolutionNote: string = ""
  ) =>
    requestJson<TicketStatusPatchResponse>("/api/tickets/status", {
      method: "PATCH",
      body: JSON.stringify({
        ticket_ids: ticketIds,
        status,
        resolution_note: resolutionNote,
      }),
    }),
  getTicketDetail: (ticketId: string) =>
    requestJson<TicketDetailResponse>(
      `/api/tickets/${encodeURIComponent(ticketId.trim())}`
    ),
  getSemanticMap: (scope: DataScope = "live") =>
    requestJson<SemanticPoint[]>(`/api/semantic-map?scope=${scope}`),
};
