import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  authenticate,
  createSessionForUser,
  getSessionUser,
  requireRoles,
  revokeSession,
  toPublicUser,
} from './server/auth.ts';
import { createOfflineToken, sealOfflinePaperVault, verifyOfflineToken } from './server/crypto.ts';
import { getGeneratedPaper, listGeneratedPapers } from './server/generatorBridge.ts';
import { investigateLeak } from './server/investigator.ts';
import {
  createSecurePaper,
  decryptPaperWithShares,
  loadPersistentShares,
  releasePaper,
} from './server/paperManager.ts';
import {
  db,
  MAX_ADMIN_USERS,
  MAX_TRUSTEE_USERS,
  verifyPassword,
  type InstitutionType,
  type UserRole,
} from './server/store.ts';
import { VTU_8TH_SEM_SUBJECTS } from './server/vtuCatalog.ts';

function checkOfflineEligibility(
  paperId: string,
  user: { role: UserRole; centre_id: string | null },
  requireReleaseTime: boolean
): { error: string | null; status: number; centreId?: string } {
  const paper = db.papers.get(paperId);
  if (!paper) {
    return { error: 'Paper not found', status: 404 };
  }
  if (user.role === 'centre' && paper.centre_id !== user.centre_id) {
    return { error: 'Access denied', status: 403 };
  }
  const approvalCount = db.approvals.get(paperId)?.size ?? 0;
  if (approvalCount < 3) {
    return { error: 'At least 3 trustee approvals required', status: 403 };
  }
  if (requireReleaseTime && Date.now() < Date.parse(paper.release_time)) {
    return { error: 'Examination time not reached', status: 403 };
  }
  return { error: null, status: 200, centreId: paper.centre_id };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (without blocking iframe embedding inside external portals)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  // Optional CORS for decoupled frontends (e.g., Vercel, Netlify, Capacitor, desktop wrappers)
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (allowedOrigins.length > 0) {
    const allowAll = allowedOrigins.includes('*');
    app.use('/api', (req, res, next) => {
      const origin = req.headers.origin;
      if (origin && (allowAll || allowedOrigins.includes(origin))) {
        res.setHeader('Access-Control-Allow-Origin', allowAll ? '*' : origin);
        if (!allowAll) {
          res.setHeader('Vary', 'Origin');
        }
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
        res.setHeader('Access-Control-Max-Age', '86400');
      }
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      next();
    });
  }

  app.use(express.json({ limit: '2mb' }));

  // --- Health Checks (for Docker, Cloud Run, Render, Railway, Kubernetes, Nginx) ---
  const healthHandler = (_req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      status: 'ok',
      service: 'GhostPaper',
      uptime_sec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/healthz', healthHandler);
  app.get('/api/health', healthHandler);

  // --- System Status (Public, without revealing account limits) ---
  app.get('/api/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customCentres = Array.from(db.centres.values()).filter((c) => c.custom).length;
    res.json({
      project: 'GhostPaper',
      status: 'online',
      mode: 'production',
      centres: db.centres.size,
      institution_centres: customCentres,
      question_bank: 3000,
      generated_papers: 500,
      required_approvals: 3,
      papers_count: db.papers.size,
    });
  });

  // --- College Helpline Configuration (Editable by Admin, Visible in Top Border) ---
  app.get('/api/helpline', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      helpline: db.helpline,
    });
  });

  app.put('/api/helpline', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const { institution_title, phone, email, hours, notes } = data as {
      institution_title?: unknown;
      phone?: unknown;
      email?: unknown;
      hours?: unknown;
      notes?: unknown;
    };

    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const cleanEmail = str(email);
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid helpline email address or leave it blank.',
      });
    }

    const updated = db.updateHelpline(
      {
        institution_title: str(institution_title),
        phone: str(phone),
        email: cleanEmail,
        hours: str(hours),
        notes: str(notes),
      },
      req.currentUser!.email
    );

    db.addAuditLog(
      'HELPLINE_UPDATED',
      `${updated.institution_title || 'Unassigned'} | ${updated.phone || 'no-phone'} | by ${req.currentUser!.email}`
    );

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      helpline: updated,
    });
  });

  // --- VTU 8th Semester Engineering Subjects & Codes ---
  app.get('/api/vtu/subjects', (_req, res) => {
    return res.json({
      success: true,
      subjects: VTU_8TH_SEM_SUBJECTS,
    });
  });

  // --- Auth Status (minimal booleans without exposing seat counts or role limits) ---
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      hasRegisteredUsers: db.usersById.size > 0,
      hasAdmin: db.getAdminCount() > 0,
    });
  });

  // --- One-Time Initial Administrator Setup (Locks permanently once first Admin exists) ---
  app.post('/api/auth/bootstrap-admin', (req, res) => {
    if (db.getAdminCount() > 0) {
      return res.status(403).json({
        success: false,
        error: 'Initial administrator setup is already complete. Please sign in.',
      });
    }

    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const { name, email, password } = data as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        error: 'Full name must be between 2 and 100 characters.',
      });
    }

    if (
      typeof email !== 'string' ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid email address.',
      });
    }

    if (typeof password !== 'string' || password.length < 8 || password.length > 1024) {
      return res.status(400).json({
        success: false,
        error: 'Password must be between 8 and 1024 characters.',
      });
    }

    try {
      const storedUser = db.createUser(name, email, password, 'admin', null, null, null, null);
      const token = createSessionForUser(storedUser.user_id);
      const user = toPublicUser(storedUser);
      db.addAuditLog('INITIAL_ADMIN_PROVISIONED', user.email);

      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({
        success: true,
        token,
        user,
      });
    } catch (err) {
      return res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'Initial setup failed',
      });
    }
  });

  // --- Public Self-Registration Disabled (Trustees & accounts are registered by Administrator) ---
  app.post('/api/auth/register', (_req, res) => {
    return res.status(403).json({
      success: false,
      error:
        'Public registration is disabled. Only an Administrator can register trustees and examination accounts.',
    });
  });

  // --- Administrator-Only: List & Register Trustees ---
  app.get('/api/admin/trustees', requireRoles('admin'), (_req, res) => {
    const trustees = Array.from(db.usersById.values())
      .filter((u) => u.role === 'trustee')
      .sort((a, b) => (a.trustee_id ?? 99) - (b.trustee_id ?? 99))
      .map((u) => ({
        user_id: u.user_id,
        name: u.name,
        email: u.email,
        trustee_id: u.trustee_id,
        created_at: u.created_at,
      }));

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      trustees,
    });
  });

  app.post('/api/admin/trustees', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const { name, email, password } = data as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        error: 'Trustee name must be between 2 and 100 characters.',
      });
    }

    if (
      typeof email !== 'string' ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid trustee email address.',
      });
    }

    if (typeof password !== 'string' || password.length < 8 || password.length > 1024) {
      return res.status(400).json({
        success: false,
        error: 'Trustee password must be between 8 and 1024 characters.',
      });
    }

    const available = db.getAvailableTrusteeSlots();
    if (available.length === 0) {
      return res.status(409).json({
        success: false,
        error: 'Trustee registration is currently closed.',
      });
    }

    try {
      const stored = db.createUser(name, email, password, 'trustee', available[0], null, null, null);
      const user = toPublicUser(stored);
      db.addAuditLog(
        'TRUSTEE_REGISTERED_BY_ADMIN',
        `${user.email} | T${user.trustee_id} | by ${req.currentUser!.email}`
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({
        success: true,
        trustee: {
          user_id: stored.user_id,
          name: stored.name,
          email: stored.email,
          trustee_id: stored.trustee_id,
          created_at: stored.created_at,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Trustee registration failed';
      const status = message.includes('already') || message.includes('closed') ? 409 : 400;
      return res.status(status).json({
        success: false,
        error: message,
      });
    }
  });

  // --- Administrator-Only: Register Examination Centre or Co-Administrator Account ---
  app.post('/api/admin/accounts', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const { name, email, password, role, centre_id, institution_name, institution_type } = data as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
      centre_id?: unknown;
      institution_name?: unknown;
      institution_type?: unknown;
    };

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        error: 'Full name must be between 2 and 100 characters.',
      });
    }

    if (
      typeof email !== 'string' ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid email address.',
      });
    }

    if (typeof password !== 'string' || password.length < 8 || password.length > 1024) {
      return res.status(400).json({
        success: false,
        error: 'Password must be between 8 and 1024 characters.',
      });
    }

    if (role !== 'admin' && role !== 'trustee' && role !== 'centre') {
      return res.status(400).json({
        success: false,
        error: 'Role must be admin, trustee, or centre.',
      });
    }

    let resolvedTrusteeId: number | null = null;
    let resolvedCentreId: string | null = null;
    let resolvedInstitutionName: string | null = null;
    let resolvedInstitutionType: InstitutionType | null = null;

    if (role === 'admin' && db.getAdminCount() >= MAX_ADMIN_USERS) {
      return res.status(409).json({
        success: false,
        error: 'Administrator registration is currently closed.',
      });
    }

    if (role === 'trustee') {
      const available = db.getAvailableTrusteeSlots();
      if (available.length === 0) {
        return res.status(409).json({
          success: false,
          error: 'Trustee registration is currently closed.',
        });
      }
      resolvedTrusteeId = available[0];
    }

    if (role === 'centre') {
      if (
        typeof institution_name !== 'string' ||
        institution_name.trim().length < 2 ||
        institution_name.trim().length > 120
      ) {
        return res.status(400).json({
          success: false,
          error: 'Enter the College, University, or Institute name (2–120 characters).',
        });
      }
      resolvedInstitutionName = institution_name.trim();
      resolvedInstitutionType =
        institution_type === 'University' || institution_type === 'Institute'
          ? institution_type
          : 'College';

      if (typeof centre_id === 'string' && centre_id.trim()) {
        const candidate = centre_id.trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(candidate)) {
          return res.status(400).json({
            success: false,
            error:
              'Centre code must be 2–32 characters using uppercase letters, numbers, dashes, or underscores.',
          });
        }
        resolvedCentreId = candidate;
      }
    }

    try {
      const storedUser = db.createUser(
        name,
        email,
        password,
        role as UserRole,
        resolvedTrusteeId,
        resolvedCentreId,
        resolvedInstitutionName,
        resolvedInstitutionType
      );
      const user = toPublicUser(storedUser);
      db.addAuditLog(
        'ACCOUNT_PROVISIONED_BY_ADMIN',
        `${user.email} | role=${user.role}${user.trustee_id ? ` | T${user.trustee_id}` : ''}${
          user.centre_id ? ` | ${user.centre_id}` : ''
        } | by ${req.currentUser!.email}`
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({
        success: true,
        user,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Account registration failed';
      const status = message.includes('already') || message.includes('closed') ? 409 : 400;
      return res.status(status).json({
        success: false,
        error: message,
      });
    }
  });

  // --- Sign In ---
  app.post('/api/auth/login', (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const { email, password } = data as { email?: unknown; password?: unknown };
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 254 ||
      password.length > 1024
    ) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    const token = authenticate(email, password);
    if (!token) {
      db.addAuditLog('LOGIN_DENIED', email.trim().toLowerCase());
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password',
      });
    }

    const user = getSessionUser(token)!;
    db.addAuditLog('LOGIN_SUCCESS', user.email);

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      token,
      user,
    });
  });

  app.get('/api/auth/me', requireRoles(), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      user: req.currentUser,
    });
  });

  app.post('/api/auth/logout', requireRoles(), (req, res) => {
    if (req.authToken) {
      revokeSession(req.authToken);
    }
    db.addAuditLog('LOGOUT_SUCCESS', req.currentUser?.email ?? '');
    return res.json({
      success: true,
      ok: true,
    });
  });

  // --- Live Overview Telemetry ---
  app.get('/api/overview', requireRoles('admin', 'trustee', 'centre'), (req, res) => {
    const user = req.currentUser!;
    let visiblePapers = Array.from(db.papers.values());
    if (user.role === 'centre') {
      visiblePapers = visiblePapers.filter((p) => p.centre_id === user.centre_id);
    }

    const lockedCount = visiblePapers.filter((p) => p.status === 'LOCKED').length;
    const releasedCount = visiblePapers.filter((p) => p.status === 'RELEASED').length;
    const pendingQuorumCount = visiblePapers.filter(
      (p) => p.status === 'LOCKED' && (db.approvals.get(p.paper_id)?.size ?? 0) < 3
    ).length;
    const readyToReleaseCount = visiblePapers.filter(
      (p) => p.status === 'LOCKED' && (db.approvals.get(p.paper_id)?.size ?? 0) >= 3
    ).length;

    const institutionCentresCount = Array.from(db.centres.values()).filter((c) => c.custom).length;

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      metrics: {
        visible_papers: visiblePapers.length,
        locked_papers: lockedCount,
        released_papers: releasedCount,
        pending_quorum: pendingQuorumCount,
        ready_to_release: readyToReleaseCount,
        registered_centres: db.centres.size,
        institution_centres: institutionCentresCount,
        question_bank_size: 3000,
        generated_catalogue_size: 500,
        audit_events: user.role === 'admin' ? db.auditLogs.length : 0,
      },
      recent_logs: user.role === 'admin' ? [...db.auditLogs].reverse().slice(0, 8) : [],
    });
  });

  // --- Centres Directory (Unlimited Institutions + Built-in Codes) ---
  app.get('/api/centres', requireRoles('admin', 'trustee', 'centre'), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const onlyRegistered = req.query.only_registered === 'true';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const user = req.currentUser!;

    let list = Array.from(db.centres.values());
    if (user.role === 'centre' && user.centre_id) {
      list = list.filter((c) => c.centre_id === user.centre_id);
    } else {
      if (onlyRegistered) {
        list = list.filter((c) => c.custom);
      }
      if (search) {
        list = list.filter(
          (c) =>
            c.centre_id.toLowerCase().includes(search) ||
            c.centre_name.toLowerCase().includes(search) ||
            c.institution_name.toLowerCase().includes(search) ||
            c.institution_type.toLowerCase().includes(search)
        );
      }
    }

    list.sort((a, b) => Number(b.custom) - Number(a.custom));

    const paperCounts = new Map<string, number>();
    for (const p of db.papers.values()) {
      paperCounts.set(p.centre_id, (paperCounts.get(p.centre_id) ?? 0) + 1);
    }

    const total = list.length;
    const items = list.slice(0, limit).map((c) => ({
      ...c,
      assigned_papers: paperCounts.get(c.centre_id) ?? 0,
    }));

    return res.json({
      success: true,
      total,
      centres: items,
    });
  });

  app.post('/api/centres', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const { centre_id, institution_name, institution_type } = data as {
      centre_id?: unknown;
      institution_name?: unknown;
      institution_type?: unknown;
    };

    if (typeof institution_name !== 'string' || !institution_name.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Provide the College, University, or Institute name.',
      });
    }

    const resolvedType: InstitutionType =
      institution_type === 'University' || institution_type === 'Institute'
        ? institution_type
        : 'College';

    try {
      const centre = db.registerCentre({
        centreId: typeof centre_id === 'string' ? centre_id : undefined,
        institutionName: institution_name,
        institutionType: resolvedType,
      });
      db.addAuditLog(
        'CENTRE_REGISTERED',
        `${centre.centre_id} | ${centre.institution_name} (${centre.institution_type})`
      );
      return res.status(201).json({
        success: true,
        centre: {
          ...centre,
          assigned_papers: 0,
        },
      });
    } catch (err) {
      return res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to register centre',
      });
    }
  });

  // --- Generated Paper & VTU Model Paper Catalogue ---
  app.get('/api/generated-papers', requireRoles('admin'), (_req, res) => {
    try {
      const catalogue = listGeneratedPapers();
      return res.json({
        success: true,
        total: catalogue.papers.length,
        vtu_total: catalogue.vtu_papers.length,
        vtu_papers: catalogue.vtu_papers,
        papers: catalogue.papers,
      });
    } catch (err) {
      console.error('Generator catalogue failed', err);
      return res.status(500).json({ error: 'Generator catalogue unavailable' });
    }
  });

  // --- Sample Questions from Bank / VTU Model Papers for Leak Investigation Testing ---
  app.get('/api/bank/sample', requireRoles('admin'), (req, res) => {
    const paperId =
      typeof req.query.paper_id === 'string' && req.query.paper_id.trim()
        ? req.query.paper_id.trim().toUpperCase()
        : 'VTU-18CS81-SET1';
    const count = Math.min(90, Math.max(1, Number(req.query.count) || 18));
    try {
      const generated = getGeneratedPaper(paperId);
      return res.json({
        success: true,
        paper_id: generated.paper_id,
        questions: generated.questions.slice(0, count),
      });
    } catch (err) {
      return res.status(404).json({
        success: false,
        error: err instanceof Error ? err.message : 'Sample paper not found',
      });
    }
  });

  // --- Create Custom Encrypted Paper ---
  app.post('/api/papers/create', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const required = ['centre_id', 'subject', 'questions', 'release_time'] as const;
    for (const field of required) {
      if (!(field in data)) {
        return res.status(400).json({ error: `Missing field: ${field}` });
      }
    }

    const { centre_id, subject, subject_code, questions, release_time } = data as {
      centre_id: unknown;
      subject: unknown;
      subject_code?: unknown;
      questions: unknown;
      release_time: unknown;
    };

    if (!Array.isArray(questions)) {
      return res.status(400).json({ error: 'Questions must be a list' });
    }

    if (
      questions.length === 0 ||
      !questions.every((q) => typeof q === 'string' && q.trim().length > 0)
    ) {
      return res.status(400).json({ error: 'Provide valid questions' });
    }

    if (typeof centre_id !== 'string' || typeof subject !== 'string' || typeof release_time !== 'string') {
      return res.status(400).json({ error: 'Invalid paper fields' });
    }

    const cleanCode = typeof subject_code === 'string' ? subject_code.trim().toUpperCase() : '';

    try {
      const { paperId } = createSecurePaper(
        centre_id.trim().toUpperCase(),
        subject.trim(),
        questions.map((q) => q.trim()),
        release_time,
        cleanCode
      );
      return res.status(201).json({
        success: true,
        paper_id: paperId,
        subject_code: cleanCode,
        question_count: questions.length,
        status: 'LOCKED',
        trustees: 5,
        required_approvals: 3,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Paper creation failed' });
    }
  });

  // --- Encrypt Generated / VTU Model Examination Paper ---
  app.post('/api/papers/create-generated', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const required = ['generated_paper_id', 'centre_id', 'subject', 'release_time'] as const;
    for (const field of required) {
      const val = (data as Record<string, unknown>)[field];
      if (typeof val !== 'string' || !val.trim()) {
        return res.status(400).json({ error: `Invalid or missing field: ${field}` });
      }
    }

    const { generated_paper_id, centre_id, subject, subject_code, release_time } = data as {
      generated_paper_id: string;
      centre_id: string;
      subject: string;
      subject_code?: unknown;
      release_time: string;
    };

    try {
      const generated = getGeneratedPaper(generated_paper_id.trim().toUpperCase());
      const resolvedCode =
        typeof subject_code === 'string' && subject_code.trim()
          ? subject_code.trim().toUpperCase()
          : (generated.subject_code ?? '');
      const { paperId } = createSecurePaper(
        centre_id.trim().toUpperCase(),
        subject.trim(),
        generated.questions,
        release_time,
        resolvedCode
      );
      db.addAuditLog('GENERATED_PAPER_ENCRYPTED', `${paperId} | Source: ${generated.paper_id}`);

      return res.status(201).json({
        success: true,
        paper_id: paperId,
        subject_code: resolvedCode,
        generated_paper_id: generated.paper_id,
        question_count: generated.questions.length,
        total_marks: generated.total_marks,
        sha256: generated.sha256,
        status: 'LOCKED',
        trustees: 5,
        required_approvals: 3,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Generated paper encryption failed',
      });
    }
  });

  // --- List Papers (without exposing ciphertext/questions) ---
  app.get('/api/papers', requireRoles('admin', 'trustee', 'centre'), (req, res) => {
    const user = req.currentUser!;
    let list = Array.from(db.papers.values());
    if (user.role === 'centre') {
      list = list.filter((p) => p.centre_id === user.centre_id);
    }

    list.sort((a, b) => Date.parse(b.release_time) - Date.parse(a.release_time));

    const papers = list.map((p) => {
      const approvalsMap = db.approvals.get(p.paper_id);
      const approvedByMe =
        user.role === 'trustee' && user.trustee_id !== null
          ? Boolean(approvalsMap?.has(user.trustee_id))
          : false;
      const centreMeta = db.centres.get(p.centre_id);
      return {
        paper_id: p.paper_id,
        centre_id: p.centre_id,
        institution_name: centreMeta?.custom ? centreMeta.institution_name : null,
        institution_type: centreMeta?.custom ? centreMeta.institution_type : null,
        subject_code: p.subject_code ?? '',
        subject: p.subject,
        release_time: p.release_time,
        status: p.status,
        approval_count: approvalsMap?.size ?? 0,
        approved_by_me: approvedByMe,
      };
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      total: papers.length,
      papers,
    });
  });

  // --- Trustee Approval Routes ---
  app.post('/api/papers/approve', requireRoles('trustee'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const paperId = (data as { paper_id?: unknown }).paper_id;
    if (typeof paperId !== 'string' || !paperId) {
      return res.status(400).json({ error: 'Invalid paper ID' });
    }

    const trusteeId = req.currentUser!.trustee_id!;
    const paper = db.papers.get(paperId);
    if (!paper) {
      return res.status(404).json({ error: 'Paper not found' });
    }
    if (paper.status !== 'LOCKED') {
      return res.status(409).json({ error: 'Paper is not locked' });
    }

    const shareMap = db.trusteeShares.get(paperId);
    if (!shareMap || !shareMap.has(trusteeId)) {
      return res.status(409).json({ error: 'Trustee share unavailable' });
    }

    const paperApprovals = db.approvals.get(paperId) ?? new Map();
    if (paperApprovals.has(trusteeId)) {
      return res.status(409).json({ error: 'You have already approved this paper' });
    }

    paperApprovals.set(trusteeId, {
      paper_id: paperId,
      trustee_id: trusteeId,
      approved_at: new Date().toISOString(),
    });
    db.approvals.set(paperId, paperApprovals);
    db.save();

    const count = paperApprovals.size;
    db.addAuditLog('TRUSTEE_APPROVED', `${paperId} | Trustee ${trusteeId}`);

    return res.json({
      success: true,
      paper_id: paperId,
      trustee_id: trusteeId,
      approvals: count,
      required_approvals: 3,
      threshold_reached: count >= 3,
    });
  });

  app.get('/api/papers/:paper_id/approvals', requireRoles('admin', 'trustee', 'centre'), (req, res) => {
    const paperId = req.params.paper_id;
    const paper = db.papers.get(paperId);
    if (!paper) {
      return res.status(404).json({ error: 'Paper not found' });
    }

    if (req.currentUser!.role === 'centre' && req.currentUser!.centre_id !== paper.centre_id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const rows = Array.from(db.approvals.get(paperId)?.values() ?? [])
      .sort((a, b) => a.trustee_id - b.trustee_id)
      .map((r) => ({
        trustee_id: r.trustee_id,
        approved_at: r.approved_at,
      }));

    return res.json({
      success: true,
      paper_id: paperId,
      status: paper.status,
      approvals: rows,
      approval_count: rows.length,
      required_approvals: 3,
      threshold_reached: rows.length >= 3,
    });
  });

  // --- Release & Decrypt Question Paper ---
  app.post('/api/papers/release', requireRoles('centre'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const paperId = (data as { paper_id?: unknown }).paper_id;
    if (typeof paperId !== 'string' || !paperId) {
      return res.status(400).json({ error: 'Invalid paper ID' });
    }

    if ('trustee_ids' in data) {
      return res.status(400).json({ error: 'Manual trustee selection is not permitted' });
    }

    const centreId = req.currentUser!.centre_id!;
    const paper = db.papers.get(paperId);
    if (!paper) {
      return res.status(404).json({ error: 'Paper not found' });
    }

    if (paper.centre_id !== centreId) {
      db.addAuditLog('CENTRE_ACCESS_DENIED', `${paperId} | ${centreId}`);
      return res.status(403).json({ error: 'Access denied' });
    }

    const trusteeIds = Array.from(db.approvals.get(paperId)?.keys() ?? []).sort((a, b) => a - b);
    if (trusteeIds.length < 3) {
      db.addAuditLog('INSUFFICIENT_TRUSTEES', paperId);
      return res.status(403).json({
        success: false,
        error: 'At least 3 authenticated approvals required',
        approvals: trusteeIds.length,
      });
    }

    if (Date.now() < Date.parse(paper.release_time)) {
      db.addAuditLog('EARLY_RELEASE_DENIED', paperId);
      return res.status(403).json({
        success: false,
        error: 'Examination time not reached',
      });
    }

    try {
      const shares = loadPersistentShares(paperId, trusteeIds);
      const decrypted = releasePaper(paperId, shares);
      db.addAuditLog('CENTRE_RETRIEVAL_SUCCESS', `${paperId} | ${centreId}`);

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        success: true,
        status: 'RELEASED',
        approval_count: trusteeIds.length,
        paper: decrypted,
      });
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'SHARES_UNAVAILABLE') {
        return res.status(409).json({ error: 'Persistent shares unavailable' });
      }
      if (code === 'EARLY_RELEASE' || code === 'INSUFFICIENT_TRUSTEES') {
        return res.status(403).json({ error: (err as Error).message });
      }
      db.addAuditLog('PAPER_VERIFICATION_DENIED', paperId);
      return res.status(400).json({ error: 'Paper verification failed' });
    }
  });

  // --- Audit Logs ---
  app.get('/api/audit-logs', requireRoles('admin'), (_req, res) => {
    const logs = [...db.auditLogs].reverse().slice(0, 200);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      total: logs.length,
      logs,
    });
  });

  // --- Leak Investigation API ---
  app.post('/api/investigate', requireRoles('admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ success: false, error: 'Invalid JSON' });
    }

    const leakedText = (data as { leaked_text?: unknown }).leaked_text;
    if (typeof leakedText !== 'string' || !leakedText.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Provide leaked question text',
      });
    }

    try {
      const report = investigateLeak(leakedText);
      db.addAuditLog('LEAK_INVESTIGATED', `Matched ${report.total - report.unmatched}/${report.total}`);
      return res.json({
        success: true,
        report,
      });
    } catch (err) {
      console.error('Investigation failed', err);
      return res.status(500).json({
        success: false,
        error: 'Investigation failed',
      });
    }
  });

  // --- Offline Authorization Gateway & Offline Encrypted Vault Preparation ---
  app.post('/api/offline/issue', requireRoles('centre', 'admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const paperId = (data as { paper_id?: unknown }).paper_id;
    const currentUser = req.currentUser!;

    if (typeof paperId !== 'string' || !paperId) {
      return res.status(400).json({ error: 'Invalid paper ID' });
    }

    const eligibility = checkOfflineEligibility(paperId, currentUser, false);
    if (eligibility.error || !eligibility.centreId) {
      db.addAuditLog(
        'OFFLINE_ISSUE_DENIED',
        `${paperId} | ${currentUser.email} | ${eligibility.error}`
      );
      return res.status(eligibility.status).json({ error: eligibility.error || 'Access denied' });
    }

    const paper = db.papers.get(paperId)!;
    try {
      const result = createOfflineToken(paperId, eligibility.centreId, paper.release_time);
      db.addAuditLog('OFFLINE_TOKEN_ISSUED', `${paperId} | ${eligibility.centreId} | ${currentUser.email}`);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        success: true,
        paper_id: paperId,
        centre_id: eligibility.centreId,
        release_time: paper.release_time,
        token: result.token,
        total_bytes: result.total_bytes,
        max_bytes: result.max_bytes,
        within_budget: result.within_budget,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Token generation failed' });
    }
  });

  app.post('/api/offline/package', requireRoles('centre', 'admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const { paper_id: paperId, password } = data as {
      paper_id?: unknown;
      password?: unknown;
    };
    const currentUser = req.currentUser!;

    if (typeof paperId !== 'string' || !paperId) {
      return res.status(400).json({ error: 'Invalid paper ID' });
    }
    if (typeof password !== 'string' || !password || password.length > 1024) {
      return res.status(400).json({ error: 'Enter your authorized account password to seal offline access.' });
    }

    const storedUser = db.usersById.get(currentUser.user_id);
    if (!storedUser || !verifyPassword(storedUser.password_hash, password)) {
      db.addAuditLog('OFFLINE_PASSWORD_DENIED', `${paperId} | ${currentUser.email}`);
      return res.status(401).json({ error: 'Invalid authorized password.' });
    }

    const eligibility = checkOfflineEligibility(paperId, currentUser, false);
    if (eligibility.error || !eligibility.centreId) {
      db.addAuditLog(
        'OFFLINE_PACKAGE_DENIED',
        `${paperId} | ${currentUser.email} | ${eligibility.error}`
      );
      return res.status(eligibility.status).json({ error: eligibility.error || 'Access denied' });
    }

    const paper = db.papers.get(paperId)!;
    const trusteeIds = Array.from(db.approvals.get(paperId)?.keys() ?? []).sort((a, b) => a - b);

    try {
      const shares = loadPersistentShares(paperId, trusteeIds);
      const decrypted = decryptPaperWithShares(paperId, shares);
      const sealed = sealOfflinePaperVault({
        paper: {
          ...decrypted,
          subject_code: paper.subject_code,
        },
        releaseTimeIso: paper.release_time,
        authorizedPassword: password,
        approvalCount: trusteeIds.length,
      });

      db.addAuditLog(
        'OFFLINE_PACKAGE_SEALED',
        `${paperId} | ${paper.centre_id} | ${sealed.total_bytes}B | by ${currentUser.email}`
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        success: true,
        paper_id: paperId,
        centre_id: paper.centre_id,
        release_time: paper.release_time,
        token: sealed.token,
        total_bytes: sealed.total_bytes,
        max_bytes: sealed.max_bytes,
        within_budget: sealed.within_budget,
        vault: sealed.vault,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to prepare encrypted offline package',
      });
    }
  });

  app.post('/api/offline/verify', requireRoles('centre', 'admin'), (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    const paperId = (data as { paper_id?: unknown }).paper_id;
    const token = (data as { token?: unknown }).token;
    const currentUser = req.currentUser!;

    if (typeof paperId !== 'string' || !paperId) {
      return res.status(400).json({ error: 'Invalid paper ID' });
    }

    if (typeof token !== 'string' || !/^[\x00-\x7F]*$/.test(token)) {
      return res.status(400).json({ error: 'Invalid token' });
    }

    const paper = db.papers.get(paperId);
    if (!paper) {
      return res.status(404).json({ error: 'Paper not found' });
    }
    if (currentUser.role === 'centre' && paper.centre_id !== currentUser.centre_id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!verifyOfflineToken(token, paperId, paper.centre_id)) {
      db.addAuditLog('OFFLINE_TOKEN_DENIED', `${paperId} | ${paper.centre_id}`);
      return res.status(403).json({
        success: false,
        error: 'Invalid authorization token',
      });
    }

    const eligibility = checkOfflineEligibility(paperId, currentUser, true);
    if (eligibility.error) {
      return res.status(eligibility.status).json({ error: eligibility.error });
    }

    db.addAuditLog('OFFLINE_TOKEN_VERIFIED', `${paperId} | ${paper.centre_id}`);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      valid: true,
      paper_id: paperId,
      centre_id: paper.centre_id,
      release_eligible: true,
    });
  });

  // --- Frontend Mounting (Vite dev middleware or built dist/) ---
  const serveStatic =
    process.env.NODE_ENV === 'production' || process.env.SERVE_STATIC === 'true';

  if (!serveStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
      configFile: path.resolve(process.cwd(), 'vite.config.ts'),
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api', (_req, res) => {
      res.status(404).json({ success: false, error: 'API route not found' });
    });

    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run "npm run build" first.');
      }
    });
  }

  const parsedPort = Number(process.env.PORT);
  const PORT = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const HOST = process.env.HOST?.trim() || '0.0.0.0';

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `GhostPaper server listening on http://${HOST}:${PORT} (${serveStatic ? 'production' : 'development'})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down GhostPaper server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start GhostPaper server:', err);
  process.exit(1);
});
