import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_POLICY_SETTINGS,
  buildCompactReleasePayload,
  compileQuestionsForPaper,
  evaluatePaperRetrievalEligibility,
  evaluateQuorum,
} from './ghostPaperLogic';
import type {
  ExaminationCentre,
  PaperRelease,
  QuestionItem,
  QuestionTopic,
  TrusteeApprovalRecord,
} from '../types/ghostPaper';

function makeApprovals(approvedCount: number, total = 5): TrusteeApprovalRecord[] {
  return Array.from({ length: total }, (_, idx) => ({
    trusteeId: `TRS-0${idx + 1}`,
    trusteeNumber: `Trustee 0${idx + 1}`,
    name: `Trustee User ${idx + 1}`,
    title: 'Governance Signer',
    status: idx < approvedCount ? 'approved' : 'pending',
    approvedAt: idx < approvedCount ? '2026-12-10 08:00 UTC' : null,
    signatureFingerprint: idx < approvedCount ? `HMAC:SIG${idx + 1}` : null,
    comment: null,
  }));
}

test('default system security policies match Ghost Paper constraints', () => {
  assert.equal(DEFAULT_POLICY_SETTINGS.quorumRequired, 3);
  assert.equal(DEFAULT_POLICY_SETTINGS.totalTrusteesTarget, 5);
  assert.equal(DEFAULT_POLICY_SETTINGS.maxOfflinePayloadBytes, 200);
  assert.equal(DEFAULT_POLICY_SETTINGS.offlineTolerancePercent, 20);
});

test('trustee quorum reaches threshold strictly at >= 3 of 5 approvals', () => {
  const q2 = evaluateQuorum(makeApprovals(2, 5), 3);
  assert.equal(q2.approvedCount, 2);
  assert.equal(q2.thresholdReached, false);

  const q3 = evaluateQuorum(makeApprovals(3, 5), 3);
  assert.equal(q3.approvedCount, 3);
  assert.equal(q3.thresholdReached, true);
});

test('offline release payload enforces <= 200 bytes UTF-8 budget', () => {
  const valid = buildCompactReleasePayload({
    centreId: 'CTR-101',
    releaseId: 'REL-001',
    paperId: 'PAP-001',
    windowEpoch: '1796958000:1796968800',
    quorumProof: 'Q3/5:9a4fc8',
    hmacTag: 'a3b94e18f027c61d8e52904a71c3b8e4f9021d664189a0c7d3e2',
  });
  assert.equal(valid.withinBudget, true);
  assert.ok(valid.totalBytes <= 200);

  const oversized = buildCompactReleasePayload({
    centreId: 'CTR-101',
    releaseId: 'REL-001',
    paperId: 'PAP-001',
    windowEpoch: '1796958000:1796968800',
    quorumProof: 'Q3/5:9a4fc8',
    hmacTag: 'a3b94e18f027c61d8e52904a71c3b8e4f9021d664189a0c7d3e2',
    extraField: 'EXTENDED_UNBOUNDED_DEBUG_METADATA_PAYLOAD_EXCEEDING_200_BYTES_LIMIT_TEST',
  });
  assert.equal(oversized.withinBudget, false);
  assert.ok(oversized.totalBytes > 200);
});

test('balanced question compiler distributes paper items across registered topics', () => {
  const topics: QuestionTopic[] = [
    {
      id: 'TOP-1',
      code: 'T01',
      name: 'Algorithms',
      description: '',
      questionCount: 3,
      createdAt: '2026-12-10',
    },
    {
      id: 'TOP-2',
      code: 'T02',
      name: 'Cryptography',
      description: '',
      questionCount: 3,
      createdAt: '2026-12-10',
    },
  ];
  const questions: QuestionItem[] = [
    { id: 'Q1', topicId: 'TOP-1', prompt: 'P1', difficulty: 'applied', createdAt: '', createdBy: 'admin' },
    { id: 'Q2', topicId: 'TOP-1', prompt: 'P2', difficulty: 'applied', createdAt: '', createdBy: 'admin' },
    { id: 'Q3', topicId: 'TOP-1', prompt: 'P3', difficulty: 'applied', createdAt: '', createdBy: 'admin' },
    { id: 'Q4', topicId: 'TOP-2', prompt: 'P4', difficulty: 'analytical', createdAt: '', createdBy: 'admin' },
    { id: 'Q5', topicId: 'TOP-2', prompt: 'P5', difficulty: 'analytical', createdAt: '', createdBy: 'admin' },
    { id: 'Q6', topicId: 'TOP-2', prompt: 'P6', difficulty: 'analytical', createdAt: '', createdBy: 'admin' },
  ];

  const compiled = compileQuestionsForPaper({ topics, questions, targetCount: 4 });
  assert.equal(compiled.selectedQuestionIds.length, 4);
  assert.equal(compiled.topicDistribution.length, 2);
  assert.equal(compiled.topicDistribution[0].count, 2);
  assert.equal(compiled.topicDistribution[1].count, 2);
});

test('paper retrieval gate blocks offline, unverified, insufficient quorum, and closed window', () => {
  const baseCentre: ExaminationCentre = {
    id: 'CTR-101',
    name: 'Central Engineering Centre',
    city: 'Bengaluru',
    zone: 'South Zone',
    authStatus: 'verified',
    networkStatus: 'online',
    assignedPaperId: 'GP-001',
    assignedReleaseId: 'REL-001',
    examinationSubject: 'Systems Engineering',
    retrievalStatus: 'not_retrieved',
    lastSyncAt: null,
    credentialFingerprint: 'CERT-101',
    createdAt: '2026-12-10',
  };

  const baseRelease: PaperRelease = {
    id: 'REL-001',
    paperId: 'GP-001',
    subject: 'Systems Engineering',
    scheduledReleaseTime: '2026-12-10 09:00 UTC',
    windowState: 'active_window',
    requiredApprovals: 3,
    totalTrustees: 5,
    approvals: makeApprovals(3, 5),
    trustedTimeVerified: true,
    offlinePackageBytes: 152,
    createdAt: '2026-12-10',
  };

  assert.equal(
    evaluatePaperRetrievalEligibility({ centre: baseCentre, release: baseRelease, isOnline: true }).code,
    'AUTHORIZED'
  );
  assert.equal(
    evaluatePaperRetrievalEligibility({ centre: baseCentre, release: baseRelease, isOnline: false }).code,
    'BLOCKED_OFFLINE'
  );
  assert.equal(
    evaluatePaperRetrievalEligibility({
      centre: { ...baseCentre, authStatus: 'unverified' },
      release: baseRelease,
      isOnline: true,
    }).code,
    'BLOCKED_UNVERIFIED_CENTRE'
  );
  assert.equal(
    evaluatePaperRetrievalEligibility({
      centre: baseCentre,
      release: { ...baseRelease, approvals: makeApprovals(2, 5) },
      isOnline: true,
    }).code,
    'BLOCKED_INSUFFICIENT_QUORUM'
  );
  assert.equal(
    evaluatePaperRetrievalEligibility({
      centre: baseCentre,
      release: { ...baseRelease, windowState: 'scheduled', trustedTimeVerified: false },
      isOnline: true,
    }).code,
    'BLOCKED_TIME_WINDOW'
  );
});
