import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  db,
  verifyPassword,
  type InstitutionType,
  type PublicUser,
  type UserRole,
} from './store.ts';

declare global {
  namespace Express {
    interface Request {
      currentUser?: PublicUser;
      authToken?: string;
    }
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf-8').digest('hex');
}

export function toPublicUser(u: {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  trustee_id: number | null;
  centre_id: string | null;
  institution_name?: string | null;
  institution_type?: InstitutionType | null;
}): PublicUser {
  return {
    user_id: u.user_id,
    name: u.name,
    email: u.email,
    role: u.role,
    trustee_id: u.trustee_id,
    centre_id: u.centre_id,
    institution_name: u.institution_name ?? null,
    institution_type: u.institution_type ?? null,
  };
}

export function createSessionForUser(userId: string): string {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + 8 * 60 * 60 * 1000);

  db.sessions.set(hashToken(token), {
    token_hash: hashToken(token),
    user_id: userId,
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
  });
  db.save();

  return token;
}

export function authenticate(email: string, password: string): string | null {
  const user = db.usersByEmail.get(email.trim().toLowerCase());
  if (!user || !verifyPassword(user.password_hash, password)) {
    return null;
  }

  return createSessionForUser(user.user_id);
}

export function getSessionUser(token: string | null | undefined): PublicUser | null {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const session = db.sessions.get(hashToken(token));
  if (!session) {
    return null;
  }

  if (Date.parse(session.expires_at) <= Date.now()) {
    db.sessions.delete(hashToken(token));
    db.save();
    return null;
  }

  const user = db.usersById.get(session.user_id);
  if (!user) {
    return null;
  }

  return toPublicUser(user);
}

export function revokeSession(token: string) {
  db.sessions.delete(hashToken(token));
  db.save();
}

export function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization ?? '';
  const parts = header.split(/\s+/).filter(Boolean);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {
    return null;
  }
  return parts[1];
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = getBearerToken(req);
    const user = getSessionUser(token);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    if (roles.length > 0 && !roles.includes(user.role)) {
      db.addAuditLog('ROLE_ACCESS_DENIED', `${user.email} | ${req.path}`);
      return res.status(403).json({
        success: false,
        error: 'Access denied for this role',
      });
    }

    req.currentUser = user;
    req.authToken = token ?? undefined;
    next();
  };
}
