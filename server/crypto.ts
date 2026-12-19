import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// --- Key Management (persisted local runtime cryptographic keys) ---

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

function getOrCreateRuntimeKey(filename: string, envVarName: string): Buffer {
  const envVal = process.env[envVarName]?.trim();
  if (envVal) {
    if (!/^[0-9a-fA-F]{64}$/.test(envVal)) {
      throw new Error(`${envVarName} must be a 64-character hexadecimal string (32 bytes).`);
    }
    return Buffer.from(envVal, 'hex');
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const keyPath = path.join(DATA_DIR, filename);
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf-8').trim();
    const buf = Buffer.from(raw, 'hex');
    if (buf.length === 32) {
      return buf;
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, generated.toString('hex'), { encoding: 'utf-8', mode: 0o600 });
  return generated;
}

const shareStorageKey = getOrCreateRuntimeKey('share_storage.key', 'SHARE_STORAGE_KEY_HEX');
const offlineSigningKey = getOrCreateRuntimeKey('offline_signing.key', 'OFFLINE_SIGNING_KEY_HEX');

// --- GF(2^8) Arithmetic (AES irreducible polynomial x^8 + x^4 + x^3 + x + 1 = 0x11b) ---

function gfMul(a: number, b: number): number {
  let x = a & 0xff;
  let y = b & 0xff;
  let result = 0;
  for (let i = 0; i < 8; i++) {
    if (y & 1) {
      result ^= x;
    }
    const highBit = x & 0x80;
    x = (x << 1) & 0xff;
    if (highBit) {
      x ^= 0x1b;
    }
    y >>= 1;
  }
  return result;
}

function gfPow(base: number, exp: number): number {
  let result = 1;
  let b = base & 0xff;
  let e = exp;
  while (e > 0) {
    if (e & 1) {
      result = gfMul(result, b);
    }
    b = gfMul(b, b);
    e >>= 1;
  }
  return result;
}

function gfInv(a: number): number {
  if (a === 0) {
    throw new Error('Division by zero in GF(256)');
  }
  return gfPow(a, 254);
}

function gfDiv(a: number, b: number): number {
  return gfMul(a, gfInv(b));
}

function shamirSplit16(secret: Buffer, threshold = 3, numShares = 5): Array<[number, Buffer]> {
  if (secret.length !== 16) {
    throw new Error('Shamir split requires a 16-byte chunk.');
  }
  const outputs = Array.from({ length: numShares }, () => Buffer.alloc(16));

  for (let byteIdx = 0; byteIdx < 16; byteIdx++) {
    const coeffs = [secret[byteIdx]];
    const rand = crypto.randomBytes(threshold - 1);
    for (let c = 0; c < threshold - 1; c++) {
      coeffs.push(rand[c]);
    }
    for (let shareIdx = 0; shareIdx < numShares; shareIdx++) {
      const x = shareIdx + 1;
      let y = 0;
      for (let c = coeffs.length - 1; c >= 0; c--) {
        y = gfMul(y, x) ^ coeffs[c];
      }
      outputs[shareIdx][byteIdx] = y;
    }
  }

  return outputs.map((buf, idx) => [idx + 1, buf]);
}

function shamirCombine16(shares: Array<[number, Buffer]>): Buffer {
  const k = shares.length;
  const result = Buffer.alloc(16);

  for (let byteIdx = 0; byteIdx < 16; byteIdx++) {
    let val = 0;
    for (let j = 0; j < k; j++) {
      const [xj, yjBuf] = shares[j];
      let lagrange = 1;
      for (let m = 0; m < k; m++) {
        if (m === j) continue;
        const xm = shares[m][0];
        lagrange = gfMul(lagrange, gfDiv(xm, xj ^ xm));
      }
      val ^= gfMul(yjBuf[byteIdx], lagrange);
    }
    result[byteIdx] = val;
  }

  return result;
}

// --- AES-256-GCM Paper Encryption ---

export function generateKey(): Buffer {
  return crypto.randomBytes(32);
}

export function encryptPaper(
  paper: {
    paper_id: string;
    centre_id: string;
    subject: string;
    questions: string[];
  },
  key: Buffer
): { nonce: string; ciphertext: string } {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const plaintext = Buffer.from(JSON.stringify(paper), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    nonce: nonce.toString('base64'),
    ciphertext: combined.toString('base64'),
  };
}

export function decryptPaper(
  encryptedPaper: { nonce: string; ciphertext: string },
  key: Buffer
): {
  paper_id: string;
  centre_id: string;
  subject: string;
  questions: string[];
} {
  const nonce = Buffer.from(encryptedPaper.nonce, 'base64');
  const combined = Buffer.from(encryptedPaper.ciphertext, 'base64');
  if (combined.length < 16) {
    throw new Error('Invalid ciphertext');
  }
  const ciphertext = combined.subarray(0, combined.length - 16);
  const authTag = combined.subarray(combined.length - 16);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString('utf-8'));
}

// --- 3-of-5 Shamir Secret Sharing ---

export interface TrusteeSharePayload {
  trustee_id: number;
  share_a: string;
  share_b: string;
}

export function splitKey(key: Buffer): TrusteeSharePayload[] {
  if (key.length !== 32) {
    throw new Error('A 256-bit key is required.');
  }

  const firstHalf = key.subarray(0, 16);
  const secondHalf = key.subarray(16, 32);

  const sharesA = shamirSplit16(firstHalf, 3, 5);
  const sharesB = shamirSplit16(secondHalf, 3, 5);

  return sharesA.map(([trusteeId, bufA], idx) => ({
    trustee_id: trusteeId,
    share_a: bufA.toString('hex'),
    share_b: sharesB[idx][1].toString('hex'),
  }));
}

export function reconstructKey(shares: TrusteeSharePayload[]): Buffer {
  const ids = shares.map((s) => s.trustee_id);
  const uniqueIds = new Set(ids);

  if (uniqueIds.size < 3) {
    const err = new Error('Access denied: At least 3 trustees required.');
    (err as Error & { code?: string }).code = 'INSUFFICIENT_TRUSTEES';
    throw err;
  }

  if (ids.length !== uniqueIds.size) {
    throw new Error('Duplicate trustee shares.');
  }

  if (ids.some((id) => !Number.isInteger(id) || id < 1 || id > 5)) {
    throw new Error('Invalid trustee ID.');
  }

  const selected = shares.slice(0, 3);
  const sharesA: Array<[number, Buffer]> = selected.map((s) => [
    s.trustee_id,
    Buffer.from(s.share_a, 'hex'),
  ]);
  const sharesB: Array<[number, Buffer]> = selected.map((s) => [
    s.trustee_id,
    Buffer.from(s.share_b, 'hex'),
  ]);

  return Buffer.concat([shamirCombine16(sharesA), shamirCombine16(sharesB)]);
}

// --- Encrypted Persistent Share Storage ---

export function encryptShare(share: Record<string, unknown>): string {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', shareStorageKey, nonce);
  const payload = Buffer.from(JSON.stringify(share), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([nonce, tag, encrypted]).toString('base64');
}

export function decryptShare(encryptedShare: string): Record<string, unknown> {
  const raw = Buffer.from(encryptedShare, 'base64');
  if (raw.length < 28) {
    throw new Error('Invalid encrypted share');
  }
  const nonce = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const encrypted = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', shareStorageKey, nonce);
  decipher.setAuthTag(tag);
  const payload = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(payload.toString('utf-8')) as Record<string, unknown>;
}

// --- Offline HMAC-SHA256 Authorization Tokens (<= 200 bytes) & Sealed Offline Vaults ---

export const MAX_PAYLOAD_BYTES = 200;

function signOfflinePayload(payload: string): string {
  const digest = crypto
    .createHmac('sha256', offlineSigningKey)
    .update(payload, 'utf-8')
    .digest();
  return digest.toString('base64url');
}

export function createOfflineToken(paperId: string, centreId: string, releaseTimeIso?: string) {
  if (!/^GP-[a-f0-9]{12}$/.test(paperId)) {
    throw new Error('Invalid paper ID');
  }

  if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(centreId)) {
    throw new Error('Invalid centre ID');
  }

  const parsedMs = releaseTimeIso ? Date.parse(releaseTimeIso) : Date.now();
  const epochSec = Math.max(0, Math.floor((Number.isNaN(parsedMs) ? Date.now() : parsedMs) / 1000));
  const releaseEpochB36 = epochSec.toString(36);
  const keySeedB64u = crypto.randomBytes(16).toString('base64url');

  const payload = `GP2|${paperId}|${centreId}|${releaseEpochB36}|${keySeedB64u}`;
  const token = `${payload}|${signOfflinePayload(payload)}`;
  const size = Buffer.byteLength(token, 'utf-8');

  if (size > MAX_PAYLOAD_BYTES) {
    throw new Error('Payload exceeds 200 bytes');
  }

  return {
    token,
    total_bytes: size,
    max_bytes: MAX_PAYLOAD_BYTES,
    within_budget: true,
    release_epoch_sec: epochSec,
    key_seed: keySeedB64u,
  };
}

export function parseOfflineToken(
  token: string,
  paperId: string,
  centreId: string
): { valid: boolean; version: 'GP1' | 'GP2' | null; releaseEpochSec?: number; keySeed?: string } {
  if (typeof token !== 'string') {
    return { valid: false, version: null };
  }

  if (Buffer.byteLength(token, 'utf-8') > MAX_PAYLOAD_BYTES) {
    return { valid: false, version: null };
  }

  const parts = token.split('|');

  if (parts.length === 4 && parts[0] === 'GP1') {
    const [, tokenPaper, tokenCentre, supplied] = parts;
    if (tokenPaper !== paperId || tokenCentre !== centreId) {
      return { valid: false, version: null };
    }
    const payload = parts.slice(0, 3).join('|');
    const expected = signOfflinePayload(payload);
    const a = Buffer.from(expected, 'utf-8');
    const b = Buffer.from(supplied, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, version: null };
    }
    return { valid: true, version: 'GP1' };
  }

  if (parts.length === 6 && parts[0] === 'GP2') {
    const [, tokenPaper, tokenCentre, releaseEpochB36, keySeedB64u, supplied] = parts;
    if (tokenPaper !== paperId || tokenCentre !== centreId || !releaseEpochB36 || !keySeedB64u) {
      return { valid: false, version: null };
    }
    const releaseEpochSec = parseInt(releaseEpochB36, 36);
    if (!Number.isFinite(releaseEpochSec) || releaseEpochSec < 0) {
      return { valid: false, version: null };
    }
    const payload = parts.slice(0, 5).join('|');
    const expected = signOfflinePayload(payload);
    const a = Buffer.from(expected, 'utf-8');
    const b = Buffer.from(supplied, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, version: null };
    }
    return { valid: true, version: 'GP2', releaseEpochSec, keySeed: keySeedB64u };
  }

  return { valid: false, version: null };
}

export function verifyOfflineToken(token: string, paperId: string, centreId: string): boolean {
  return parseOfflineToken(token, paperId, centreId).valid;
}

export function sealOfflinePaperVault(params: {
  paper: {
    paper_id: string;
    centre_id: string;
    subject_code?: string;
    subject: string;
    questions: string[];
  };
  releaseTimeIso: string;
  authorizedPassword: string;
  approvalCount: number;
}) {
  const tokenPkg = createOfflineToken(
    params.paper.paper_id,
    params.paper.centre_id,
    params.releaseTimeIso
  );
  const releaseEpochB36 = tokenPkg.release_epoch_sec.toString(36);

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const pwKey = crypto.pbkdf2Sync(params.authorizedPassword, salt, 100_000, 32, 'sha256');
  const binding = Buffer.from(
    `|${tokenPkg.key_seed}|${params.paper.paper_id}|${params.paper.centre_id}|${releaseEpochB36}`,
    'utf-8'
  );
  const aesKey = crypto.createHash('sha256').update(Buffer.concat([pwKey, binding])).digest();

  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const plaintext = Buffer.from(
    JSON.stringify({
      paper_id: params.paper.paper_id,
      centre_id: params.paper.centre_id,
      subject_code: params.paper.subject_code ?? '',
      subject: params.paper.subject,
      release_time: params.releaseTimeIso,
      questions: params.paper.questions,
    }),
    'utf-8'
  );
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    token: tokenPkg.token,
    total_bytes: tokenPkg.total_bytes,
    max_bytes: tokenPkg.max_bytes,
    within_budget: tokenPkg.within_budget,
    vault: {
      paper_id: params.paper.paper_id,
      centre_id: params.paper.centre_id,
      subject_code: params.paper.subject_code ?? '',
      subject: params.paper.subject,
      release_time: params.releaseTimeIso,
      approval_count: params.approvalCount,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      ciphertext: combined.toString('base64'),
      saved_at: new Date().toISOString(),
    },
  };
}

