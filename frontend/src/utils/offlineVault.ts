export const MAX_OFFLINE_TOKEN_BYTES = 200;

export interface OfflineVaultRecord {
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
}

export interface OfflineDecryptedPaper {
  paper_id: string;
  centre_id: string;
  subject_code: string;
  subject: string;
  release_time: string;
  questions: string[];
}

export interface ParsedOfflineToken {
  raw: string;
  bytes: number;
  withinBudget: boolean;
  version: 'GP1' | 'GP2';
  paperId: string;
  centreId: string;
  releaseEpochSec?: number;
  keySeed?: string;
  hmacTag: string;
}

const VAULTS_STORAGE_KEY = 'ghostpaper_offline_vaults_v1';
const TOKENS_STORAGE_KEY = 'ghostpaper_offline_tokens_v1';

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function parseOfflineTokenString(rawToken: string): ParsedOfflineToken {
  const token = rawToken.trim();
  const bytes = utf8ByteLength(token);
  if (!token) {
    throw new Error('Provide the compact <= 200-byte offline authorization token or .gpauth file.');
  }
  if (bytes > MAX_OFFLINE_TOKEN_BYTES) {
    throw new Error(
      `Authorization file rejected: ${bytes} bytes exceeds the 200-byte maximum limit.`
    );
  }

  const parts = token.split('|');
  if (parts.length === 4 && parts[0] === 'GP1') {
    const [, paperId, centreId, hmacTag] = parts;
    if (!paperId || !centreId || !hmacTag) {
      throw new Error('Malformed GP1 offline authorization token.');
    }
    return {
      raw: token,
      bytes,
      withinBudget: true,
      version: 'GP1',
      paperId,
      centreId,
      hmacTag,
    };
  }

  if (parts.length === 6 && parts[0] === 'GP2') {
    const [, paperId, centreId, epochB36, keySeed, hmacTag] = parts;
    const releaseEpochSec = parseInt(epochB36, 36);
    if (!paperId || !centreId || !keySeed || !hmacTag || !Number.isFinite(releaseEpochSec)) {
      throw new Error('Malformed GP2 offline authorization token.');
    }
    return {
      raw: token,
      bytes,
      withinBudget: true,
      version: 'GP2',
      paperId,
      centreId,
      releaseEpochSec,
      keySeed,
      hmacTag,
    };
  }

  throw new Error('Unrecognized offline authorization token format.');
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function listSavedOfflineVaults(scopeCentreId?: string | null): OfflineVaultRecord[] {
  try {
    const raw = localStorage.getItem(VAULTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const all = parsed.filter(
      (item): item is OfflineVaultRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as OfflineVaultRecord).paper_id === 'string' &&
        typeof (item as OfflineVaultRecord).ciphertext === 'string'
    );
    if (scopeCentreId) {
      return all.filter((v) => v.centre_id === scopeCentreId);
    }
    return all;
  } catch {
    return [];
  }
}

export function saveOfflineVault(vault: OfflineVaultRecord) {
  const existing = listSavedOfflineVaults();
  const filtered = existing.filter((v) => v.paper_id !== vault.paper_id);
  localStorage.setItem(VAULTS_STORAGE_KEY, JSON.stringify([vault, ...filtered]));
}

export function removeOfflineVault(paperId: string) {
  const existing = listSavedOfflineVaults();
  localStorage.setItem(
    VAULTS_STORAGE_KEY,
    JSON.stringify(existing.filter((v) => v.paper_id !== paperId))
  );
  removeSavedOfflineToken(paperId);
}

export function loadSavedOfflineTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TOKENS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveOfflineToken(paperId: string, token: string) {
  const bytes = utf8ByteLength(token);
  if (bytes > MAX_OFFLINE_TOKEN_BYTES) {
    throw new Error('Token exceeds 200-byte limit.');
  }
  const map = loadSavedOfflineTokens();
  map[paperId] = token;
  localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(map));
}

export function getSavedOfflineToken(paperId: string): string | null {
  const map = loadSavedOfflineTokens();
  return typeof map[paperId] === 'string' ? map[paperId] : null;
}

export function removeSavedOfflineToken(paperId: string) {
  const map = loadSavedOfflineTokens();
  delete map[paperId];
  localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(map));
}

export function clearAllOfflineData(scopeCentreId?: string | null) {
  if (!scopeCentreId) {
    localStorage.removeItem(VAULTS_STORAGE_KEY);
    localStorage.removeItem(TOKENS_STORAGE_KEY);
    return;
  }
  const vaults = listSavedOfflineVaults();
  const kept = vaults.filter((v) => v.centre_id !== scopeCentreId);
  localStorage.setItem(VAULTS_STORAGE_KEY, JSON.stringify(kept));
  const tokens = loadSavedOfflineTokens();
  for (const v of vaults) {
    if (v.centre_id === scopeCentreId) {
      delete tokens[v.paper_id];
    }
  }
  localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(tokens));
}

export async function unlockOfflineVaultPaper(params: {
  vault: OfflineVaultRecord;
  tokenString: string;
  authorizedPassword: string;
  nowMs?: number;
}): Promise<OfflineDecryptedPaper> {
  const { vault, tokenString, authorizedPassword } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (!authorizedPassword) {
    throw new Error('Enter the authorized password to unlock this offline paper.');
  }

  const parsedToken = parseOfflineTokenString(tokenString);

  if (parsedToken.paperId !== vault.paper_id) {
    throw new Error(
      `Token mismatch: token is issued for ${parsedToken.paperId}, not ${vault.paper_id}.`
    );
  }
  if (parsedToken.centreId !== vault.centre_id) {
    throw new Error(
      `Centre permission mismatch: token belongs to ${parsedToken.centreId}, not ${vault.centre_id}.`
    );
  }
  if (parsedToken.version !== 'GP2' || !parsedToken.keySeed || parsedToken.releaseEpochSec === undefined) {
    throw new Error(
      'This token only contains metadata verification. Prepare & Save an Offline Vault Package first to unlock the paper offline.'
    );
  }

  // Enforce registered release time against both the token's signed epoch and vault release_time
  const tokenReleaseMs = parsedToken.releaseEpochSec * 1000;
  const vaultReleaseMs = Date.parse(vault.release_time);
  const effectiveReleaseMs = Math.max(
    tokenReleaseMs,
    Number.isNaN(vaultReleaseMs) ? tokenReleaseMs : vaultReleaseMs
  );

  if (nowMs < effectiveReleaseMs) {
    throw new Error(
      `Access blocked until registered exam time: ${new Date(effectiveReleaseMs).toLocaleString()}.`
    );
  }

  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Web Crypto API is required for offline decryption.');
  }

  const encoder = new TextEncoder();
  const saltBytes = base64ToBytes(vault.salt);
  const ivBytes = base64ToBytes(vault.iv);
  const cipherBytes = base64ToBytes(vault.ciphertext);

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(authorizedPassword),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const pwBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const releaseEpochB36 = parsedToken.releaseEpochSec.toString(36);
  const bindingBytes = encoder.encode(
    `|${parsedToken.keySeed}|${vault.paper_id}|${vault.centre_id}|${releaseEpochB36}`
  );
  const combinedInput = new Uint8Array(new ArrayBuffer(pwBits.byteLength + bindingBytes.byteLength));
  combinedInput.set(new Uint8Array(pwBits), 0);
  combinedInput.set(bindingBytes, pwBits.byteLength);

  const aesKeyRaw = await window.crypto.subtle.digest('SHA-256', combinedInput);
  const aesKey = await window.crypto.subtle.importKey(
    'raw',
    aesKeyRaw,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  try {
    const plaintextBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      aesKey,
      cipherBytes
    );
    const decoded = JSON.parse(new TextDecoder().decode(plaintextBuffer)) as OfflineDecryptedPaper;
    return decoded;
  } catch {
    throw new Error(
      'Access denied: invalid authorized password or mismatched <= 200-byte authorization token.'
    );
  }
}
