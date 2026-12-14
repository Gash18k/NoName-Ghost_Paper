import crypto from 'node:crypto';
import {
  decryptPaper,
  decryptShare,
  encryptPaper,
  encryptShare,
  generateKey,
  reconstructKey,
  splitKey,
  type TrusteeSharePayload,
} from './crypto.ts';
import { db } from './store.ts';

function hasExplicitTimezone(iso: string): boolean {
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(iso.trim());
}

export function createSecurePaper(
  centreId: string,
  subject: string,
  questions: string[],
  releaseTime: string,
  subjectCode = ''
) {
  if (!hasExplicitTimezone(releaseTime) || Number.isNaN(Date.parse(releaseTime))) {
    throw new Error('Release time must include timezone.');
  }

  if (!db.centres.has(centreId)) {
    throw new Error(`Unknown centre ID: ${centreId}`);
  }

  const normalizedRelease = new Date(releaseTime).toISOString();
  const paperId = 'GP-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const cleanCode = subjectCode.trim().toUpperCase();

  const paper = {
    paper_id: paperId,
    centre_id: centreId,
    subject_code: cleanCode,
    subject,
    questions,
  };

  const key = generateKey();
  const encrypted = encryptPaper(paper, key);
  const shares = splitKey(key);

  db.papers.set(paperId, {
    paper_id: paperId,
    centre_id: centreId,
    subject_code: cleanCode,
    subject,
    nonce: encrypted.nonce,
    ciphertext: encrypted.ciphertext,
    release_time: normalizedRelease,
    status: 'LOCKED',
  });

  const shareMap = new Map<number, { paper_id: string; trustee_id: number; encrypted_share: string; created_at: string }>();
  const nowIso = new Date().toISOString();
  for (const share of shares) {
    const protectedShare = encryptShare({
      paper_id: paperId,
      ...share,
    });
    shareMap.set(share.trustee_id, {
      paper_id: paperId,
      trustee_id: share.trustee_id,
      encrypted_share: protectedShare,
      created_at: nowIso,
    });
  }
  db.trusteeShares.set(paperId, shareMap);
  db.approvals.set(paperId, new Map());
  db.save();

  db.addAuditLog('PAPER_CREATED', paperId);

  return { paperId, shares };
}

export function loadPersistentShares(paperId: string, trusteeIds: number[]): TrusteeSharePayload[] {
  const shareMap = db.trusteeShares.get(paperId);
  if (!shareMap || !trusteeIds.every((id) => shareMap.has(id))) {
    const err = new Error('Persistent shares unavailable');
    (err as Error & { code?: string }).code = 'SHARES_UNAVAILABLE';
    throw err;
  }

  const shares: TrusteeSharePayload[] = [];
  for (const trusteeId of trusteeIds) {
    const record = shareMap.get(trusteeId)!;
    const share = decryptShare(record.encrypted_share);
    if (share.paper_id !== paperId || share.trustee_id !== trusteeId) {
      throw new Error('Share identity mismatch');
    }
    shares.push({
      trustee_id: share.trustee_id as number,
      share_a: share.share_a as string,
      share_b: share.share_b as string,
    });
  }
  return shares;
}

export function decryptPaperWithShares(paperId: string, shares: TrusteeSharePayload[]) {
  const paper = db.papers.get(paperId);
  if (!paper) {
    throw new Error('Paper not found.');
  }

  const key = reconstructKey(shares);
  return decryptPaper(
    {
      nonce: paper.nonce,
      ciphertext: paper.ciphertext,
    },
    key
  );
}

export function releasePaper(paperId: string, shares: TrusteeSharePayload[]) {
  const paper = db.papers.get(paperId);
  if (!paper) {
    throw new Error('Paper not found.');
  }

  if (Date.now() < Date.parse(paper.release_time)) {
    db.addAuditLog('EARLY_RELEASE_DENIED', paperId);
    const err = new Error('Access denied: Examination time not reached.');
    (err as Error & { code?: string }).code = 'EARLY_RELEASE';
    throw err;
  }

  try {
    const key = reconstructKey(shares);
    const decrypted = decryptPaper(
      {
        nonce: paper.nonce,
        ciphertext: paper.ciphertext,
      },
      key
    );

    paper.status = 'RELEASED';
    db.save();
    db.addAuditLog('PAPER_RELEASED', paperId);
    return decrypted;
  } catch (err) {
    db.addAuditLog('DECRYPTION_DENIED', paperId);
    throw err;
  }
}
