export type UserRole = 'admin' | 'trustee' | 'centre';
export type InstitutionType = 'College' | 'University' | 'Institute';

export interface SecureUser {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  trustee_id: number | null;
  centre_id: string | null;
  institution_name?: string | null;
  institution_type?: InstitutionType | null;
}

export interface SecurePaper {
  paper_id: string;
  centre_id: string;
  institution_name?: string | null;
  institution_type?: InstitutionType | null;
  subject_code?: string;
  subject: string;
  release_time: string;
  status: 'LOCKED' | 'RELEASED';
  approval_count: number;
  approved_by_me?: boolean;
}

export interface GeneratedPaper {
  paper_id: string;
  question_count: number;
  total_marks: number;
  sha256: string;
}

export interface VtuSubject {
  code: string;
  name: string;
  branch: string;
  scheme: string;
  credits: number;
  category: string;
}

export interface VtuModelPaper {
  paper_id: string;
  subject_code: string;
  subject_name: string;
  branch: string;
  scheme: string;
  source: string;
  question_count: number;
  total_marks: number;
  sha256: string;
}

export interface HelplineConfig {
  institution_title: string;
  phone: string;
  email: string;
  hours: string;
  notes: string;
  updated_at: string | null;
  updated_by: string | null;
}

export interface SystemStatusResponse {
  project: string;
  status: string;
  mode: string;
  centres: number;
  institution_centres?: number;
  question_bank: number;
  generated_papers: number;
  required_approvals: number;
  papers_count: number;
}

export interface AuthStatusResponse {
  hasRegisteredUsers: boolean;
  hasAdmin: boolean;
}

export interface AdminTrusteeRecord {
  user_id: string;
  name: string;
  email: string;
  trustee_id: number | null;
  created_at: string;
}

export interface OverviewResponse {
  success: boolean;
  metrics: {
    visible_papers: number;
    locked_papers: number;
    released_papers: number;
    pending_quorum: number;
    ready_to_release: number;
    registered_centres: number;
    institution_centres?: number;
    question_bank_size: number;
    generated_catalogue_size: number;
    audit_events: number;
  };
  recent_logs: AuditLogRecord[];
}

export interface AuditLogRecord {
  log_id: number;
  action: string;
  details: string;
  timestamp: string;
}

export interface CentreRecord {
  centre_id: string;
  centre_name: string;
  institution_name: string;
  institution_type: InstitutionType;
  custom: boolean;
  assigned_papers: number;
}

export interface OfflinePackage {
  success: boolean;
  paper_id: string;
  centre_id: string;
  release_time?: string;
  token: string;
  total_bytes: number;
  max_bytes: number;
  within_budget: boolean;
}

export interface OfflinePackageBundle extends OfflinePackage {
  vault: {
    paper_id: string;
    centre_id: string;
    subject_code: string;
    subject: string;
    release_time: string;
    approval_count: number;
    salt: string;
    iv: string;
    ciphertext: string;
    saved_at: string;
  };
}

// Keep Bearer session token strictly in JS memory
let inMemoryToken: string | null = null;

export function getSecureToken(): string | null {
  return inMemoryToken;
}

export function setSecureToken(token: string | null) {
  inMemoryToken = token;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(path)) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function secureRequest<T>(
  path: string,
  method = 'GET',
  body?: unknown
): Promise<T> {
  const token = getSecureToken();

  const response = await fetch(resolveApiUrl(path), {
    method,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : {}),
    },
    ...(body !== undefined
      ? {
          body: JSON.stringify(body),
        }
      : {}),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && token) {
      setSecureToken(null);
      window.dispatchEvent(new Event('ghostpaper-session-expired'));
    }

    throw new Error(
      (data as { error?: string }).error || `Request failed (${response.status})`
    );
  }

  return data as T;
}

export const secureApi = {
  getSystemStatus() {
    return secureRequest<SystemStatusResponse>('/api/status');
  },

  authStatus() {
    return secureRequest<AuthStatusResponse>('/api/auth/status');
  },

  async bootstrapAdmin(params: { name: string; email: string; password: string }) {
    const result = await secureRequest<{
      success: boolean;
      token: string;
      user: SecureUser;
    }>('/api/auth/bootstrap-admin', 'POST', params);

    setSecureToken(result.token);
    return result.user;
  },

  listTrustees() {
    return secureRequest<{
      success: boolean;
      trustees: AdminTrusteeRecord[];
    }>('/api/admin/trustees');
  },

  registerTrustee(params: { name: string; email: string; password: string }) {
    return secureRequest<{
      success: boolean;
      trustee: AdminTrusteeRecord;
    }>('/api/admin/trustees', 'POST', params);
  },

  provisionAccount(params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    centre_id?: string;
    institution_name?: string;
    institution_type?: InstitutionType;
  }) {
    return secureRequest<{
      success: boolean;
      user: SecureUser;
    }>('/api/admin/accounts', 'POST', params);
  },

  async login(email: string, password: string) {
    const result = await secureRequest<{
      success: boolean;
      token: string;
      user: SecureUser;
    }>('/api/auth/login', 'POST', {
      email,
      password,
    });

    setSecureToken(result.token);
    return result.user;
  },

  async me() {
    const result = await secureRequest<{
      user: SecureUser;
    }>('/api/auth/me');

    return result.user;
  },

  async logout() {
    try {
      await secureRequest('/api/auth/logout', 'POST');
    } finally {
      setSecureToken(null);
    }
  },

  overview() {
    return secureRequest<OverviewResponse>('/api/overview');
  },

  listCentres(search = '', limit = 100, onlyRegistered = false) {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (onlyRegistered) qs.set('only_registered', 'true');
    qs.set('limit', String(limit));
    return secureRequest<{
      success: boolean;
      total: number;
      centres: CentreRecord[];
    }>(`/api/centres?${qs.toString()}`);
  },

  registerCentre(params: {
    institution_name: string;
    institution_type: InstitutionType;
    centre_id?: string;
  }) {
    return secureRequest<{
      success: boolean;
      centre: CentreRecord;
    }>('/api/centres', 'POST', params);
  },

  getHelpline() {
    return secureRequest<{
      success: boolean;
      helpline: HelplineConfig;
    }>('/api/helpline');
  },

  updateHelpline(data: {
    institution_title: string;
    phone: string;
    email: string;
    hours: string;
    notes: string;
  }) {
    return secureRequest<{
      success: boolean;
      helpline: HelplineConfig;
    }>('/api/helpline', 'PUT', data);
  },

  getVtuSubjects() {
    return secureRequest<{
      success: boolean;
      subjects: VtuSubject[];
    }>('/api/vtu/subjects');
  },

  listPapers() {
    return secureRequest<{
      total: number;
      papers: SecurePaper[];
    }>('/api/papers');
  },

  generatedPapers() {
    return secureRequest<{
      total: number;
      vtu_total: number;
      vtu_papers: VtuModelPaper[];
      papers: GeneratedPaper[];
    }>('/api/generated-papers');
  },

  sampleBankQuestions(paperId = 'VTU-18CS81-SET1', count = 18) {
    return secureRequest<{
      success: boolean;
      paper_id: string;
      questions: string[];
    }>(`/api/bank/sample?paper_id=${encodeURIComponent(paperId)}&count=${count}`);
  },

  createCustomPaper(data: {
    centre_id: string;
    subject_code?: string;
    subject: string;
    questions: string[];
    release_time: string;
  }) {
    return secureRequest<{
      success: boolean;
      paper_id: string;
      subject_code?: string;
      question_count: number;
    }>('/api/papers/create', 'POST', data);
  },

  createGeneratedPaper(data: {
    generated_paper_id: string;
    centre_id: string;
    subject_code?: string;
    subject: string;
    release_time: string;
  }) {
    return secureRequest<{
      success: boolean;
      paper_id: string;
      subject_code?: string;
      question_count: number;
    }>('/api/papers/create-generated', 'POST', data);
  },

  approvePaper(paperId: string) {
    return secureRequest<{
      success: boolean;
      trustee_id: number;
      approvals: number;
      threshold_reached: boolean;
    }>('/api/papers/approve', 'POST', {
      paper_id: paperId,
    });
  },

  approvalStatus(paperId: string) {
    return secureRequest<{
      paper_id: string;
      status: string;
      approval_count: number;
      required_approvals: number;
      threshold_reached: boolean;
      approvals: Array<{
        trustee_id: number;
        approved_at: string;
      }>;
    }>(`/api/papers/${encodeURIComponent(paperId)}/approvals`);
  },

  retrievePaper(paperId: string) {
    return secureRequest<{
      success: boolean;
      status: string;
      approval_count: number;
      paper: {
        paper_id: string;
        centre_id: string;
        subject_code?: string;
        subject: string;
        questions: string[];
      };
    }>('/api/papers/release', 'POST', {
      paper_id: paperId,
    });
  },

  investigate(leakedText: string) {
    return secureRequest<Record<string, unknown>>('/api/investigate', 'POST', {
      leaked_text: leakedText,
    });
  },

  auditLogs() {
    return secureRequest<{
      logs: AuditLogRecord[];
    }>('/api/audit-logs');
  },

  issueOfflineToken(paperId: string) {
    return secureRequest<OfflinePackage>('/api/offline/issue', 'POST', {
      paper_id: paperId,
    });
  },

  prepareOfflinePackage(paperId: string, password: string) {
    return secureRequest<OfflinePackageBundle>('/api/offline/package', 'POST', {
      paper_id: paperId,
      password,
    });
  },

  verifyOfflineToken(paperId: string, token: string) {
    return secureRequest<{
      success: boolean;
      valid: boolean;
      paper_id: string;
      centre_id: string;
      release_eligible: boolean;
    }>('/api/offline/verify', 'POST', {
      paper_id: paperId,
      token,
    });
  },
};
