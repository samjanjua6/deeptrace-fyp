export type RiskTier = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ActionDirective =
  | "STRAIGHT_THROUGH_APPROVAL"
  | "MANUAL_SUPERVISOR_REVIEW"
  | "ENHANCED_DUE_DILIGENCE"
  | "IMMEDIATE_REJECTION"
  | "MANDATORY_STR_AND_ACCOUNT_FREEZE"
  | "ENHANCED_TRANSACTION_MONITORING"
  | "SECONDARY_SCAN"
  | "HUMAN_REVIEW"
  | "ESCALATION_REQUIRED"
  | (string & {});

export const RECOMMENDATION_MAP: Record<string, string> = {
  IMMEDIATE_REJECTION: "Reject and send to the fraud team",
  MANDATORY_STR_AND_ACCOUNT_FREEZE: "Send to compliance for a freeze and suspicious-transaction review",
  ENHANCED_TRANSACTION_MONITORING: "Ask compliance for extra checks on the customer",
  ESCALATION_REQUIRED: "Send to a senior reviewer",
  HUMAN_REVIEW: "Have a person review it",
  SECONDARY_SCAN: "Confirm the statement with the branch",
  STRAIGHT_THROUGH_APPROVAL: "Continue with your normal approval checks",
  MANUAL_SUPERVISOR_REVIEW: "Have a person review it",
  ENHANCED_DUE_DILIGENCE: "Ask compliance for extra checks on the customer",
};

export function formatRecommendation(directive?: string | null, _tier?: string | null): string {
  if (!directive) return "Have a person review it";
  const norm = directive.trim().toUpperCase();
  if (RECOMMENDATION_MAP[norm]) {
    return RECOMMENDATION_MAP[norm];
  }
  if (norm.includes("REJECT")) return "Reject and send to the fraud team";
  if (norm.includes("FREEZE") || norm.includes("STR")) return "Send to compliance for a freeze and suspicious-transaction review";
  if (norm.includes("MONITOR") || norm.includes("EDD")) return "Ask compliance for extra checks on the customer";
  if (norm.includes("APPROV") || norm.includes("STRAIGHT")) return "Continue with your normal approval checks";
  if (norm === "PROCESSING") return "Still being checked";
  if (norm === "PENDING_ASSESSMENT") return "Not checked yet";
  const cleaned = norm.replace(/_/g, " ").toLowerCase();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export type PipelineStatus =
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type FindingSeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface BoundingBox {
  id: string;
  evidenceItemId: string;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  xPts?: number;
  yPts?: number;
  widthPts?: number;
  heightPts?: number;
  label?: string;
  color?: string;
  source?: string;
  createdAt?: string;
}

export type AnchorType =
  | "DOCUMENT_METADATA"
  | "TABLE_ROW"
  | "PAGE_REGION"
  | "DOCUMENT_HEADER"
  | "MULTI_PAGE_SPAN"
  | "STATEMENT_SUMMARY"
  | "LEDGER_TERMINAL";

export interface EvidenceAnchor {
  id?: string;
  type: AnchorType | string;
  pageNumber?: number | null;
  pageEnd?: number | null;
  rowNumber?: number | null;
  label: string;
  bboxId?: string;
}

export interface EvidenceEndpoint {
  role: "stated" | "derived";
  page: number;
  bbox: [number, number, number, number]; // [x0, y0, x1, y1] in PDF points
  label: string;
  relation: "intra_page" | "cross_page";
}

/** Extra values that a rule recorded. Each rule fills in its own part. */
export interface TechnicalDetails {
  anchor_type?: string;
  anchors?: { label?: string; pageNumber?: number }[];
  endpoints?: { label?: string; page?: number }[];
  row_number?: number;
  raw_iban?: string;
  iban?: string;
  bank_name?: string;
  candidate_name?: string;
  account_title?: string;
  cnic?: string;
  red_flags?: NarrationRedFlag[];
  font_detected?: string;
  expected_font?: string;
  [key: string]: unknown;
}

export interface EvidenceItem {
  id: string;
  documentId: string;
  pipelineStageId?: string;
  ruleId: string;
  category: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  pageNumber?: number;
  rowNumber?: number;
  anchorType?: "DOCUMENT_METADATA" | "PAGE_REGION" | "DOCUMENT_HEADER" | "LEDGER_ROW" | "MULTI_PAGE_SPAN" | string;
  anchors?: EvidenceAnchor[];
  expectedValue?: string;
  actualValue?: string;
  discrepancy?: string;
  riskPoints: number;
  isDeterministic?: boolean;
  technicalDetails?: TechnicalDetails;
  pattern?: string;
  multiplier?: number;
  ruleVersion?: number;
  endpoints?: EvidenceEndpoint[];
  corroboration?: { shared_factor?: number; [key: string]: unknown };
  boundingBoxes?: BoundingBox[];
  createdAt: string;
}

export interface RiskSignal {
  id: string;
  category: string;
  ruleId: string;
  severity: FindingSeverity;
  rawPoints: number;
  weightedPoints: number;
  riskContribution: number;
  isDeterministic: boolean;
}

export type AuthenticityTier = "VERIFIED_AUTHENTIC" | "SUSPECT_DOCUMENT" | "FORGERY_DETECTED";
export type TransactionRiskTier = "CLEAN" | "MONITORED" | "HIGH_AML_RISK" | "CRITICAL_PROSCRIBED";

export interface RiskAssessment {
  id: string;
  investigationId: string;
  overallScore: number;
  riskTier: RiskTier;
  actionDirective: ActionDirective;
  recommendedAction?: string;
  confidenceScore: number;
  isDeterministicOverride: boolean;
  overriddenById?: string;
  overriddenScore?: number;
  overriddenTier?: RiskTier;
  overrideReason?: string;
  overriddenAt?: string;
  computedAt: string;
  riskSignals: RiskSignal[];
  authenticityScore?: number;
  tamperScore?: number;
  authenticityTier?: AuthenticityTier | string;
  transactionRiskScore?: number;
  transactionRiskTier?: TransactionRiskTier | string;
  fusionParameters?: Record<string, unknown>;
}


export interface DocumentPage {
  id: string;
  documentId: string;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  widthPts: number;
  heightPts: number;
  imageStoragePath: string;
  thumbnailStoragePath?: string;
  renderedImageUrl: string;
}

export interface Document {
  id: string;
  investigationId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  sha256Hash: string;
  md5Hash?: string;
  documentType: string;
  pageCount: number;
  processingStatus: string;
  uploadedAt: string;
  pages?: DocumentPage[];
}

export interface MatchedEntity {
  list_type: string;
  entity_name: string;
  candidate_name: string;
  match_score: number;
  match_type: string;
  category?: string;
  role?: string;
  public_office?: string;
  statutory_reference?: string;
  action_directive: string;
  risk_points: number;
  severity: string;
  unsc_id?: string;
}

export interface NarrationRedFlag {
  row_number?: number;
  page_number?: number;
  narration: string;
  matched_term: string;
  category: string;
  description: string;
  amount?: string | number;
  date?: string;
}

export interface AmlCddScreeningData {
  overall_status?: "PROSCRIBED_MATCH" | "SANCTIONS_MATCH" | "PEP_DETECTED" | "HIGH_RISK_NARRATION" | "CLEARED";
  account_title?: string | null;
  cnic?: string | null;
  nacta_match?: boolean;
  unsc_match?: boolean;
  pep_detected?: boolean;
  high_risk_narration_count?: number;
  matched_entities?: MatchedEntity[];
  narration_red_flags?: NarrationRedFlag[];
}

/** What the statement check stores: the table that was read and the results for it. */
export interface FinancialData {
  rows?: LedgerRow[];
  stated_opening?: number | null;
  stated_closing?: number | null;
  implied_closing?: number | null;
  closing_discrepancy?: number | null;
  reconciled?: boolean;
  iban?: {
    raw_iban?: string;
    bank_name?: string;
    is_valid?: boolean;
    account_number?: string;
    check_digits?: string;
    bank_code?: string;
  } | null;
  aml_cdd_screening?: AmlCddScreeningData | null;
  [key: string]: unknown;
}

/** The kind of document that the first step recognised. */
export interface DocumentClassification {
  documents?: { subtype?: string; confidence?: number }[];
}

export interface PipelineStage {
  id: string;
  stageType: string;
  stageOrder: number;
  status: PipelineStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  errorMessage?: string;
  outputPayload?: FinancialData;
}

export interface PipelineRun {
  id: string;
  investigationId: string;
  status: PipelineStatus;
  stagesCount: number;
  stages: PipelineStage[];
  parameters?: { stage_0_classification?: DocumentClassification; [key: string]: unknown };
  startedAt?: string;
  completedAt?: string;
}

export interface LedgerRow {
  date: string;
  particulars: string;
  debit?: number;
  credit?: number;
  expectedBalance: number;
  recordedBalance: number;
  discrepancy: number;
  isTampered: boolean;
  /** The pages before this row are missing from the file, so its balance could not be checked */
  afterGap?: boolean;
  pageNumber?: number;
  rowType?: string;
  rawLine?: string;
  fontDiscrepancy?: RowTypographyDiscrepancy;
}

export interface RowTypographyDiscrepancy {
  hasAnomaly: boolean;
  fontFamily?: string;
  expectedFont?: string;
  baselineOffsetPts?: number;
  ruleId?: string;
  severity?: FindingSeverity;
  description?: string;
  evidenceItemId?: string;
}

export interface Investigation {
  id: string;
  caseNumber: string;
  title: string;
  notes?: string;
  status: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  documents?: Document[];
  pipelineRuns?: PipelineRun[];
  riskAssessment?: RiskAssessment;
}

export interface RFC3161Seal {
  status: string;
  verified: boolean;
  tsa_provider: string;
  is_pakistan_accredited?: boolean;
  gen_time: string;
  serial_number: string;
  digest_algorithm?: string;
  message_imprint?: string;
  token_storage_path?: string;
  token_b64?: string;
  legal_framework?: string;
  is_offline_local_seal?: boolean;
}

export interface CustodyMetadata {
  rfc3161?: RFC3161Seal;
  [key: string]: unknown;
}

export interface CustodyEvent {
  id: string;
  investigationId: string;
  eventType: string;
  description?: string;
  sha256Hash?: string;
  actor: string;
  ipAddress?: string;
  payload?: CustodyMetadata;
  metadata?: CustodyMetadata;
  timestamp: string;
}

export interface AgentMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  tokensIn?: number;
  tokensOut?: number;
  sequenceOrder: number;
  createdAt: string;
  evidenceReferences?: string[];
}

export interface AskResponse {
  answer: string;
  agentSessionId: string;
  evidenceReferences: string[];
  tokensUsed: number;
}

export interface AgentSessionInfo {
  id: string;
  agentRole: string;
  modelProvider?: string | null;
  modelName?: string | null;
  totalTokensIn: number;
  totalTokensOut: number;
  totalCostUsd: number;
  status: string;
  startedAt: string;
  completedAt?: string | null;
}

export interface AskHistoryResponse {
  sessionId?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  status?: string;
  messages: AgentMessage[];
}











export type OrgUserRole = "OWNER" | "ADMIN" | "ANALYST" | "VIEWER";

export interface OrgMemberItem {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: OrgUserRole;
  is_active: boolean;
  mfa_enabled: boolean;
  failed_login_count: number;
  is_locked: boolean;
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface InviteUserPayload {
  email: string;
  first_name: string;
  last_name: string;
  role: OrgUserRole;
  temp_password?: string;
}

export interface InviteUserResponse {
  user: OrgMemberItem;
  temp_password: string;
  login_url: string;
  dispatch_memo: string;
}

export interface UpdateRolePayload {
  role: OrgUserRole;
}

export interface UpdateStatusPayload {
  is_active: boolean;
}

export interface UserActionResponse {
  success: boolean;
  message: string;
}

// ── Executive Fraud Analytics & Risk Command Center ──────────────────────────

export interface ScannedDocumentsMetric {
  month_to_date: number;
  monthly_limit: number;
  quota_usage_percentage: number;
  remaining_capacity: number;
  total_lifetime: number;
  days_until_renewal: number;
  tier: string;
}

export interface TamperingDetectionMetric {
  rate_percentage: number;
  critical_count: number;
  high_count: number;
  elevated_count: number;
  moderate_count: number;
  low_count: number;
  total_evaluated: number;
  risk_status: string;
}

export interface FinancialExposureMetric {
  total_prevented_pkr: number;
  total_prevented_formatted: string;
  total_prevented_short: string;
  flagged_cases_count: number;
  average_inflation_pkr: number;
  largest_single_inflation_pkr: number;
}

export interface VerificationLatencyMetric {
  p50_ms: number;
  p95_ms: number;
  p50_formatted: string;
  p95_formatted: string;
  deterministic_p50_ms: number;
  deterministic_formatted: string;
  multi_page_ocr_p95_ms: number;
  multi_page_ocr_formatted: string;
  stage_latencies: Record<string, number>;
}

export interface CriticalAlertItem {
  id: string;
  case_number: string;
  title: string;
  document_type: string;
  risk_score: number | null;
  risk_tier: string;
  action_directive: string;
  prevented_rupees: number | null;
  prevented_rupees_formatted: string | null;
  client_reference: string | null;
  created_at: string;
}

export interface DashboardMetrics {
  organization_id: string;
  organization_name: string;
  tenant_slug: string;
  total_scanned: ScannedDocumentsMetric;
  tampering_detection: TamperingDetectionMetric;
  financial_exposure: FinancialExposureMetric;
  verification_latency: VerificationLatencyMetric;
  recent_critical_alerts: CriticalAlertItem[];
  document_type_distribution: Record<string, number>;
  generated_at: string;
}
