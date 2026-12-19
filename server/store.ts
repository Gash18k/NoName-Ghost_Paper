import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'admin' | 'trustee' | 'centre';
export type InstitutionType = 'College' | 'University' | 'Institute';

export const MAX_ADMIN_USERS = 2;
export const MAX_TRUSTEE_USERS = 5;

export interface CentreRecord {
  centre_id: string;
  centre_name: string;
  institution_name: string;
  institution_type: InstitutionType;
  custom: boolean;
}

export interface StoredUser {
  user_id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  trustee_id: number | null;
  centre_id: string | null;
  institution_name: string | null;
  institution_type: InstitutionType | null;
  created_at: string;
}

export interface PublicUser {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  trustee_id: number | null;
  centre_id: string | null;
  institution_name: string | null;
  institution_type: InstitutionType | null;
}

export interface AuthSession {
  token_hash: string;
  user_id: string;
  created_at: string;
  expires_at: string;
}

export interface StoredPaper {
  paper_id: string;
  centre_id: string;
  subject_code: string;
  subject: string;
  nonce: string;
  ciphertext: string;
  release_time: string;
  status: 'LOCKED' | 'RELEASED';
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

export interface ApprovalRecord {
  paper_id: string;
  trustee_id: number;
  approved_at: string;
}

export interface TrusteeShareRecord {
  paper_id: string;
  trustee_id: number;
  encrypted_share: string;
  created_at: string;
}

export interface AuditLogRecord {
  log_id: number;
  action: string;
  details: string;
  timestamp: string;
}

interface PersistedSnapshot {
  users: StoredUser[];
  sessions: AuthSession[];
  centres: CentreRecord[];
  papers: StoredPaper[];
  approvals: ApprovalRecord[];
  trusteeShares: TrusteeShareRecord[];
  auditLogs: AuditLogRecord[];
  nextLogId: number;
  helpline?: HelplineConfig;
}

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password must contain at least 8 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(storedHash: string, password: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'ghostpaper-db.json');

// File-persisted store (max 2 admins, 5 trustees, unlimited institution centres)
class PersistentStore {
  centres = new Map<string, CentreRecord>();
  trustees = new Map<number, { trustee_id: number; trustee_name: string }>();
  usersById = new Map<string, StoredUser>();
  usersByEmail = new Map<string, StoredUser>();
  sessions = new Map<string, AuthSession>();
  papers = new Map<string, StoredPaper>();
  approvals = new Map<string, Map<number, ApprovalRecord>>();
  trusteeShares = new Map<string, Map<number, TrusteeShareRecord>>();
  auditLogs: AuditLogRecord[] = [];
  helpline: HelplineConfig = {
    institution_title: '',
    phone: '',
    email: '',
    hours: '',
    notes: '',
    updated_at: null,
    updated_by: null,
  };
  private nextLogId = 1;
  private initialized = false;

  init() {
    if (this.initialized) return;
    this.initialized = true;

    for (let i = 1; i <= 500; i++) {
      const id = `C${String(i).padStart(3, '0')}`;
      this.centres.set(id, {
        centre_id: id,
        centre_name: `Exam Centre ${i}`,
        institution_name: `Registered Examination Centre ${i}`,
        institution_type: 'College',
        custom: false,
      });
    }

    for (let i = 1; i <= MAX_TRUSTEE_USERS; i++) {
      this.trustees.set(i, { trustee_id: i, trustee_name: `Trustee ${i}` });
    }

    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(DB_FILE)) {
        return;
      }
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const snap = JSON.parse(raw) as Partial<PersistedSnapshot>;

      for (const c of snap.centres ?? []) {
        if (c && typeof c.centre_id === 'string') {
          this.centres.set(c.centre_id, {
            centre_id: c.centre_id,
            centre_name: c.centre_name || c.institution_name || c.centre_id,
            institution_name: c.institution_name || c.centre_name || c.centre_id,
            institution_type:
              c.institution_type === 'University' || c.institution_type === 'Institute'
                ? c.institution_type
                : 'College',
            custom: Boolean(c.custom),
          });
        }
      }

      for (const u of snap.users ?? []) {
        const normalized: StoredUser = {
          ...u,
          institution_name: u.institution_name ?? null,
          institution_type: u.institution_type ?? null,
        };
        this.usersById.set(normalized.user_id, normalized);
        this.usersByEmail.set(normalized.email.toLowerCase(), normalized);
      }

      const now = Date.now();
      for (const s of snap.sessions ?? []) {
        if (Date.parse(s.expires_at) > now) {
          this.sessions.set(s.token_hash, s);
        }
      }

      for (const p of snap.papers ?? []) {
        this.papers.set(p.paper_id, {
          ...p,
          subject_code: p.subject_code ?? '',
        });
        this.approvals.set(p.paper_id, new Map());
        this.trusteeShares.set(p.paper_id, new Map());
      }

      if (snap.helpline && typeof snap.helpline === 'object') {
        this.helpline = {
          institution_title: String(snap.helpline.institution_title ?? ''),
          phone: String(snap.helpline.phone ?? ''),
          email: String(snap.helpline.email ?? ''),
          hours: String(snap.helpline.hours ?? ''),
          notes: String(snap.helpline.notes ?? ''),
          updated_at: snap.helpline.updated_at ?? null,
          updated_by: snap.helpline.updated_by ?? null,
        };
      }

      for (const a of snap.approvals ?? []) {
        const m = this.approvals.get(a.paper_id) ?? new Map();
        m.set(a.trustee_id, a);
        this.approvals.set(a.paper_id, m);
      }

      for (const ts of snap.trusteeShares ?? []) {
        const m = this.trusteeShares.get(ts.paper_id) ?? new Map();
        m.set(ts.trustee_id, ts);
        this.trusteeShares.set(ts.paper_id, m);
      }

      this.auditLogs = Array.isArray(snap.auditLogs) ? snap.auditLogs : [];
      this.nextLogId =
        typeof snap.nextLogId === 'number'
          ? snap.nextLogId
          : this.auditLogs.reduce((max, l) => Math.max(max, l.log_id), 0) + 1;
    } catch (err) {
      console.warn('Could not load persisted store; starting clean:', err);
    }
  }

  save() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const approvalsList: ApprovalRecord[] = [];
      for (const m of this.approvals.values()) {
        for (const rec of m.values()) {
          approvalsList.push(rec);
        }
      }
      const sharesList: TrusteeShareRecord[] = [];
      for (const m of this.trusteeShares.values()) {
        for (const rec of m.values()) {
          sharesList.push(rec);
        }
      }

      const customCentres = Array.from(this.centres.values()).filter((c) => c.custom);

      const snap: PersistedSnapshot = {
        users: Array.from(this.usersById.values()),
        sessions: Array.from(this.sessions.values()),
        centres: customCentres,
        papers: Array.from(this.papers.values()),
        approvals: approvalsList,
        trusteeShares: sharesList,
        auditLogs: this.auditLogs.slice(-1000),
        nextLogId: this.nextLogId,
        helpline: this.helpline,
      };

      const tmpFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(snap, null, 2), { encoding: 'utf-8', mode: 0o600 });
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  getAdminCount(): number {
    let count = 0;
    for (const u of this.usersById.values()) {
      if (u.role === 'admin') count++;
    }
    return count;
  }

  getRemainingAdminSlots(): number {
    return Math.max(0, MAX_ADMIN_USERS - this.getAdminCount());
  }

  getAvailableTrusteeSlots(): number[] {
    const claimed = new Set<number>();
    for (const u of this.usersById.values()) {
      if (u.role === 'trustee' && u.trustee_id !== null) {
        claimed.add(u.trustee_id);
      }
    }
    return [1, 2, 3, 4, 5].filter((id) => !claimed.has(id));
  }

  isTrusteeSlotClaimed(trusteeId: number): boolean {
    for (const u of this.usersById.values()) {
      if (u.role === 'trustee' && u.trustee_id === trusteeId) {
        return true;
      }
    }
    return false;
  }

  generateNextCentreId(institutionName: string): string {
    const words = institutionName
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const prefixRaw =
      words.length >= 2
        ? words.slice(0, 3).map((w) => w[0]).join('')
        : (words[0] ?? 'CTR').slice(0, 4);
    const prefix = prefixRaw.replace(/[^A-Z0-9]/g, '') || 'CTR';

    let counter = 1;
    while (counter < 100000) {
      const candidate = `${prefix}-${String(counter).padStart(3, '0')}`.slice(0, 32);
      if (!this.centres.has(candidate)) {
        return candidate;
      }
      counter++;
    }
    return `CTR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  registerCentre(params: {
    centreId?: string | null;
    institutionName: string;
    institutionType: InstitutionType;
  }): CentreRecord {
    const cleanInstitution = params.institutionName.trim();
    if (cleanInstitution.length < 2 || cleanInstitution.length > 120) {
      throw new Error('College, University, or Institute name must be between 2 and 120 characters.');
    }

    const validType: InstitutionType =
      params.institutionType === 'University' || params.institutionType === 'Institute'
        ? params.institutionType
        : 'College';

    let resolvedId =
      typeof params.centreId === 'string' && params.centreId.trim()
        ? params.centreId.trim().toUpperCase()
        : this.generateNextCentreId(cleanInstitution);

    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(resolvedId)) {
      throw new Error(
        'Centre code must be 2–32 characters using uppercase letters, numbers, dashes, or underscores.'
      );
    }

    const existing = this.centres.get(resolvedId);
    if (
      existing &&
      existing.custom &&
      existing.institution_name.toLowerCase() !== cleanInstitution.toLowerCase()
    ) {
      throw new Error(
        `Centre code ${resolvedId} is already assigned to ${existing.institution_name}. Choose a different code or leave blank to auto-assign.`
      );
    }

    const record: CentreRecord = {
      centre_id: resolvedId,
      centre_name: `${cleanInstitution} (${validType})`,
      institution_name: cleanInstitution,
      institution_type: validType,
      custom: true,
    };
    this.centres.set(resolvedId, record);
    this.save();
    return record;
  }

  createUser(
    name: string,
    email: string,
    password: string,
    role: UserRole,
    trusteeId: number | null = null,
    centreId: string | null = null,
    institutionName: string | null = null,
    institutionType: InstitutionType | null = null
  ): StoredUser {
    const normalizedEmail = email.trim().toLowerCase();
    if (this.usersByEmail.has(normalizedEmail)) {
      throw new Error('An account with this email already exists.');
    }

    if (role === 'admin') {
      if (this.getAdminCount() >= MAX_ADMIN_USERS) {
        throw new Error('Administrator registration is currently closed.');
      }
    }

    if (role === 'trustee') {
      if (trusteeId === null || !Number.isInteger(trusteeId) || trusteeId < 1 || trusteeId > MAX_TRUSTEE_USERS) {
        throw new Error('Invalid trustee assignment.');
      }
      if (this.isTrusteeSlotClaimed(trusteeId)) {
        throw new Error('Requested trustee assignment is already in use.');
      }
    }

    let resolvedCentreRecord: CentreRecord | null = null;
    if (role === 'centre') {
      const cleanInstitution = (institutionName ?? '').trim();
      if (cleanInstitution.length < 2 || cleanInstitution.length > 120) {
        throw new Error('Enter your College, University, or Institute name (2–120 characters).');
      }
      const validType: InstitutionType =
        institutionType === 'University' || institutionType === 'Institute'
          ? institutionType
          : 'College';

      resolvedCentreRecord = this.registerCentre({
        centreId,
        institutionName: cleanInstitution,
        institutionType: validType,
      });
    }

    const userId = crypto.randomUUID().replace(/-/g, '');
    const user: StoredUser = {
      user_id: userId,
      name: name.trim(),
      email: normalizedEmail,
      password_hash: hashPassword(password),
      role,
      trustee_id: role === 'trustee' ? trusteeId : null,
      centre_id: resolvedCentreRecord ? resolvedCentreRecord.centre_id : null,
      institution_name: resolvedCentreRecord ? resolvedCentreRecord.institution_name : null,
      institution_type: resolvedCentreRecord ? resolvedCentreRecord.institution_type : null,
      created_at: new Date().toISOString(),
    };
    this.usersById.set(userId, user);
    this.usersByEmail.set(normalizedEmail, user);
    this.save();
    return user;
  }

  updateHelpline(
    next: {
      institution_title: string;
      phone: string;
      email: string;
      hours: string;
      notes: string;
    },
    updatedBy: string
  ): HelplineConfig {
    this.helpline = {
      institution_title: next.institution_title.trim().slice(0, 120),
      phone: next.phone.trim().slice(0, 60),
      email: next.email.trim().slice(0, 120),
      hours: next.hours.trim().slice(0, 100),
      notes: next.notes.trim().slice(0, 200),
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    };
    this.save();
    return this.helpline;
  }

  addAuditLog(action: string, details = '') {
    this.auditLogs.push({
      log_id: this.nextLogId++,
      action,
      details,
      timestamp: new Date().toISOString(),
    });
    this.save();
  }
}

export const db = new PersistentStore();
db.init();
