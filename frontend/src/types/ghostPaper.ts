export type UserRole = 'admin' | 'trustee' | 'centre';

export type NavSection =
  | 'overview'
  | 'papers'
  | 'centres'
  | 'trustees'
  | 'releases'
  | 'offline'
  | 'investigation'
  | 'audit-logs'
  | 'settings';

export type ApprovalState = 'approved' | 'pending' | 'rejected';

export type ReleaseWindowState = 'scheduled' | 'active_window' | 'released' | 'locked';

export type CentreAuthStatus = 'verified' | 'unverified' | 'suspended';

export type CentreNetworkStatus = 'online' | 'offline';

export type PaperRetrievalStatus = 'not_retrieved' | 'authorized' | 'blocked';

export interface UserSession {
  id: string;
  name: string;
  role: UserRole;
  roleLabel: string;
  email: string;
  assignedTrusteeId?: string;
  assignedCentreId?: string;
  authenticatedAt: string;
  token: string;
}

export interface QuestionItem {
  id: string;
  topicId: string;
  prompt: string;
  difficulty: 'foundational' | 'applied' | 'analytical';
  createdAt: string;
  createdBy: string;
}

export interface QuestionTopic {
  id: string;
  code: string;
  name: string;
  description: string;
  questionCount: number;
  createdAt: string;
}

export interface QuestionPaper {
  id: string;
  releaseId: string | null;
  subject: string;
  examCode: string;
  totalQuestions: number;
  topicCount: number;
  durationMinutes: number;
  encryptionScheme: string;
  packageHash: string;
  createdAt: string;
  questionIds: string[];
  topicDistribution: Array<{
    topicId: string;
    topicName: string;
    count: number;
  }>;
}

export interface TrusteeProfile {
  id: string;
  trusteeNumber: string;
  name: string;
  email: string;
  title: string;
  keyFingerprint: string;
  createdAt: string;
}

export interface TrusteeApprovalRecord {
  trusteeId: string;
  trusteeNumber: string;
  name: string;
  title: string;
  status: ApprovalState;
  approvedAt: string | null;
  signatureFingerprint: string | null;
  comment: string | null;
}

export interface PaperRelease {
  id: string;
  paperId: string;
  subject: string;
  scheduledReleaseTime: string;
  windowState: ReleaseWindowState;
  requiredApprovals: number;
  totalTrustees: number;
  approvals: TrusteeApprovalRecord[];
  trustedTimeVerified: boolean;
  offlinePackageBytes: number;
  createdAt: string;
}

export interface ExaminationCentre {
  id: string;
  name: string;
  city: string;
  zone: string;
  authStatus: CentreAuthStatus;
  networkStatus: CentreNetworkStatus;
  assignedPaperId: string | null;
  assignedReleaseId: string | null;
  examinationSubject: string | null;
  retrievalStatus: PaperRetrievalStatus;
  lastSyncAt: string | null;
  credentialFingerprint: string;
  createdAt: string;
}

export type AuditCategory =
  | 'approval'
  | 'centre_auth'
  | 'retrieval'
  | 'offline_sync'
  | 'security_block'
  | 'system';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  category: AuditCategory;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  outcome: 'success' | 'blocked' | 'pending';
  details: string;
}

export interface SecurityCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface RetrievalEvaluationResult {
  authorized: boolean;
  code:
    | 'AUTHORIZED'
    | 'BLOCKED_OFFLINE'
    | 'BLOCKED_UNVERIFIED_CENTRE'
    | 'BLOCKED_INSUFFICIENT_QUORUM'
    | 'BLOCKED_TIME_WINDOW'
    | 'BLOCKED_PAPER_MISMATCH';
  reason: string;
  checks: SecurityCheckItem[];
}

export interface OfflinePayloadSegment {
  key: string;
  label: string;
  value: string;
  bytes: number;
}

export interface OfflinePayloadEvaluation {
  rawPayload: string;
  totalBytes: number;
  maxBytes: number;
  withinBudget: boolean;
  utilizationPercent: number;
  segments: OfflinePayloadSegment[];
}

export interface OfflineMetadataRecord {
  centreId: string;
  centreName: string;
  assignedPaperId: string | null;
  assignedReleaseId: string | null;
  examinationSubject: string | null;
  lastSyncAt: string;
  offlineReleaseStatus: 'waiting_for_release' | 'offline_token_cached' | 'synced';
  payloadEvaluation: OfflinePayloadEvaluation;
  paperAssignmentVerified: boolean;
}

export interface OfflineSyncQueueItem {
  id: string;
  centreId: string;
  eventType: 'heartbeat' | 'metadata_check' | 'blocked_attempt_report';
  createdAt: string;
  summary: string;
}

export interface SystemPolicySettings {
  quorumRequired: number;
  totalTrusteesTarget: number;
  maxOfflinePayloadBytes: number;
  offlineTolerancePercent: number;
  enforceTrustedTimeGate: boolean;
}

export interface DashboardSummary {
  totalCentres: number;
  onlineCentres: number;
  offlineCentres: number;
  verifiedCentres: number;
  registeredQuestions: number;
  topicCount: number;
  generatedPapers: number;
  activeTrustees: number;
  quorumRequired: number;
  pendingApprovalsCount: number;
  offlineTolerancePercent: number;
  maxOfflinePayloadBytes: number;
  zones: Array<{
    zone: string;
    total: number;
    online: number;
    offline: number;
    verified: number;
  }>;
}
