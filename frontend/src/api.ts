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
  PinLookupResult,
  SemanticPoint,
  StatsResponse,
  TicketDetailResponse,
  TicketStatusPatchResponse,
  UpdateStatusResponse,
  UrgentSortMode,
  UrgentTicket,
} from "./types";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

const pincodeCache = new Map<string, PinLookupResult>();

export async function lookupPincode(
  pin: string,
  signal?: AbortSignal
): Promise<PinLookupResult> {
  const cleanPin = pin.trim();
  const cached = pincodeCache.get(cleanPin);
  if (cached) {
    return cached;
  }

  const res = await fetch(
    `${API_BASE}/api/pincode/${encodeURIComponent(cleanPin)}`,
    { signal }
  );

  if (res.status === 404) {
    const notFound: PinLookupResult = {
      found: false,
      pincode: cleanPin,
      district: "",
      state: "",
      areas: [],
    };
    pincodeCache.set(cleanPin, notFound);
    return notFound;
  }

  if (!res.ok) {
    let detail = `PIN lookup failed (${res.status})`;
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

  const result = (await res.json()) as PinLookupResult;
  pincodeCache.set(cleanPin, result);
  return result;
}

export function normalizeTicketStatus(
  raw?: string | null
): "Open" | "In Progress" | "Resolved" {
  const key = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (key === "resolved" || key === "closed") return "Resolved";
  if (
    key === "in progress" ||
    key === "in_progress" ||
    key === "action taken" ||
    key === "action_taken"
  ) {
    return "In Progress";
  }
  return "Open";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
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
  lookupPincode,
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
    geoScope: ClusterGeoScope = "pan_india",
    sameSubIssue: boolean = false
  ) =>
    requestJson<ClusterSummary[]>(
      `/api/clusters?threshold=${threshold.toFixed(2)}&scope=${scope}&geo_scope=${geoScope}&same_sub_issue=${sameSubIssue}`
    ),
  getUrgentQueue: (
    scope: DataScope = "live",
    department: string = "All",
    sort: UrgentSortMode = "urgency",
    pincode: string = ""
  ) =>
    requestJson<UrgentTicket[]>(
      `/api/urgent?scope=${scope}&department=${encodeURIComponent(department)}&sort=${sort}${
        pincode ? `&pincode=${encodeURIComponent(pincode)}` : ""
      }`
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
  getSemanticMap: (
    scope: DataScope = "live",
    filters?: {
      department?: string;
      state?: string;
      pincode?: string;
      status?: string;
    }
  ) => {
    const params = new URLSearchParams({ scope });
    if (filters?.department && filters.department !== "ALL") {
      params.set("department", filters.department);
    }
    if (filters?.state && filters.state !== "ALL") {
      params.set("state", filters.state);
    }
    if (filters?.pincode) {
      params.set("pincode", filters.pincode);
    }
    if (filters?.status && filters.status !== "ALL") {
      params.set("status", filters.status);
    }
    return requestJson<SemanticPoint[]>(
      `/api/semantic-map?${params.toString()}`
    );
  },
};
