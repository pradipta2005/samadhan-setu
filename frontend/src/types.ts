export type TabKey = "citizen" | "command" | "map";

export type DataScope = "live" | "all";

export type ClusterGeoScope = "pan_india" | "local" | "same_city" | "same_pin";

export type UrgentSortMode = "urgency" | "newest";

export type GrievanceStatus =
  | "Open"
  | "In Progress"
  | "Pending"
  | "Action Taken"
  | "Resolved";

export type PriorityLevel = "CRITICAL" | "HIGH" | "ROUTINE";

export interface PingResponse {
  status: string;
  indexed_complaints: number;
  live_complaints?: number;
}

export interface DemoChip {
  id: string;
  label: string;
  language: string;
  script: string;
  query_text: string;
  expected_department: string | null;
  is_spam: boolean;
  pincode?: string;
}

export interface PinLookupResult {
  found: boolean;
  pincode: string;
  district: string;
  state: string;
  areas: string[];
  source?: string;
}

export interface AnalyzeRequest {
  citizen_name: string;
  state: string;
  city_or_pin: string;
  landmark: string;
  pincode?: string;
  ward?: string;
  text: string;
  threshold: number;
  submit: boolean;
}

export interface DepartmentPrediction {
  department: string;
  code: string;
  confidence: number;
  score: number;
}

export interface SubIssueMatch {
  id: string;
  title: string;
  sla: string;
  confidence: number;
}

export interface TwinComplaint {
  complaint_id: string;
  complaint_text: string;
  language: string;
  department: string;
  ward: string;
  status: GrievanceStatus;
  upvotes: number;
  similarity: number;
  same_ward: boolean;
}

export interface ExplainabilityDeptScore {
  department: string;
  score: number;
}

export interface MatchedHazard {
  code: string;
  label: string;
  score: number;
}

export interface ExplainabilityPayload {
  top_departments: ExplainabilityDeptScore[];
  matched_hazard: MatchedHazard | null;
  out_of_scope_reason: string | null;
}

export interface AnalyzeResponse {
  department: string;
  department_code: string;
  is_out_of_scope: boolean;
  rejection_reason?: string | null;
  priority: PriorityLevel;
  hazard_score: number;
  personal_score?: number;
  ward_duplicates: number;
  national_duplicates?: number;
  top_departments: DepartmentPrediction[];
  sub_issue: SubIssueMatch | null;
  twins: TwinComplaint[];
  explainability?: ExplainabilityPayload | null;
  submitted: boolean;
  ticket_id: string | null;
  created_at?: string | null;
  used_demo_cache: boolean;
}

export interface ConfirmIssueResponse {
  complaint_id: string;
  upvotes: number;
  status: string;
}

export interface StatsResponse {
  scope?: DataScope;
  total_complaints: number;
  total_grievances?: number;
  open_tickets?: number;
  in_progress_tickets?: number;
  resolved_tickets?: number;
  languages_bridged: number;
  critical_emergencies: number;
  critical_active?: number;
  critical_total?: number;
  active_surges: number;
  total_clusters?: number;
  resolved_count: number;
  department_counts: Record<string, number>;
}

export interface ClusterMember {
  complaint_id: string;
  language: string;
  location: string;
  complaint_text: string;
}

export interface ClusterSummary {
  cluster_id: string;
  medoid_text: string;
  department: string;
  sub_issue?: string | null;
  top_ward: string;
  location_label: string;
  locations: string[];
  pincode?: string | null;
  count: number;
  languages: Record<string, number>;
  status: GrievanceStatus;
  complaint_ids: string[];
  members: ClusterMember[];
  is_emergency: boolean;
}

export interface WardHotspot {
  ward: string;
  count: number;
}

export interface SubIssueCitizenTicket {
  complaint_id: string;
  citizen_name: string;
  complaint_text: string;
  language: string;
  location_label: string;
  pincode?: string | null;
  priority: PriorityLevel;
  status: GrievanceStatus;
  created_at?: string;
}

export interface SubIssueBreakdownItem {
  id: string;
  title: string;
  sla: string;
  ticket_count: number;
  percentage: number;
  issues: SubIssueCitizenTicket[];
  hotspots: WardHotspot[];
}

export interface DepartmentMedoid {
  complaint_id: string;
  complaint_text: string;
  language: string;
  ward: string;
  status: GrievanceStatus;
  similarity: number;
  created_at?: string;
}

export interface DepartmentDetailResponse {
  department: string;
  code: string;
  description: string;
  total_tickets: number;
  emergency_count: number;
  routine_count: number;
  sub_issue_breakdown: SubIssueBreakdownItem[];
  ward_hotspots: WardHotspot[];
  top_medoids: DepartmentMedoid[];
}

export interface UrgentTicket {
  complaint_id: string;
  citizen_name: string;
  complaint_text: string;
  language: string;
  department: string;
  sub_issue_id: string;
  sub_issue_title: string;
  sla: string;
  priority: PriorityLevel;
  hazard_score: number;
  state: string;
  city_or_pin: string;
  landmark: string;
  pincode?: string | null;
  location_label: string;
  status: GrievanceStatus;
  date: string;
  created_at?: string;
  upvotes: number;
  lat: number;
  lng: number;
}

export interface UpdateStatusResponse {
  status: GrievanceStatus;
  updated_count: number;
  updated_ids: string[];
  not_found_ids: string[];
}

export interface TicketStatusPatchResponse {
  updated_count: number;
  status: "Open" | "In Progress" | "Resolved";
  ticket_ids: string[];
  missing_ids?: string[];
  kpis?: StatsResponse;
  updated_tickets?: Array<{
    complaint_id: string;
    status: "Open" | "In Progress" | "Resolved";
    resolution_note?: string;
    resolved_at?: string;
  }>;
}

export interface TicketDetailResponse {
  ticket_id: string;
  status: string;
  department: string;
  severity: string;
  location: string;
  pincode?: string | null;
  created_at: string;
  resolution_note: string;
  cluster_size: number;
}

export interface SemanticPoint {
  complaint_id: string;
  ticket_id?: string;
  complaint_text: string;
  text?: string;
  language: string;
  script_tag?: string;
  department: string;
  sub_issue_id?: string;
  sub_issue_title?: string;
  sub_issue?: string;
  sla?: string;
  priority?: PriorityLevel;
  severity?: PriorityLevel;
  ward: string;
  state?: string;
  city_or_pin?: string;
  city?: string;
  landmark?: string;
  locality?: string;
  pincode?: string | null;
  location_label?: string;
  location?: string;
  lat: number;
  lng: number;
  lon?: number;
  status: GrievanceStatus;
  resolution_note?: string;
  created_at?: string;
  umap_x: number;
  umap_y: number;
}
