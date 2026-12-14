import type {
  ExaminationCentre,
  OfflinePayloadEvaluation,
  OfflinePayloadSegment,
  PaperRelease,
  QuestionItem,
  QuestionTopic,
  RetrievalEvaluationResult,
  SecurityCheckItem,
  SystemPolicySettings,
  TrusteeApprovalRecord,
} from '../types/ghostPaper';

export const DEFAULT_POLICY_SETTINGS: SystemPolicySettings = {
  quorumRequired: 3,
  totalTrusteesTarget: 5,
  maxOfflinePayloadBytes: 200,
  offlineTolerancePercent: 20,
  enforceTrustedTimeGate: true,
};

export function evaluateQuorum(
  approvals: Pick<TrusteeApprovalRecord, 'status'>[],
  required: number = DEFAULT_POLICY_SETTINGS.quorumRequired
): {
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalTrustees: number;
  thresholdReached: boolean;
} {
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  for (const record of approvals) {
    if (record.status === 'approved') approvedCount += 1;
    else if (record.status === 'rejected') rejectedCount += 1;
    else pendingCount += 1;
  }

  return {
    approvedCount,
    pendingCount,
    rejectedCount,
    totalTrustees: approvals.length,
    thresholdReached: approvals.length >= required && approvedCount >= required,
  };
}

export function evaluateOfflinePayload(params: {
  centreId: string;
  releaseId: string;
  paperId: string;
  windowEpoch: string;
  quorumMask: string;
  hmacTag: string;
  maxBytes?: number;
  extraField?: string;
}): OfflinePayloadEvaluation {
  const segmentsConfig: Array<{ key: string; label: string; value: string }> = [
    { key: 'hdr', label: 'Protocol Header', value: 'GP1' },
    { key: 'ctr', label: 'Centre ID', value: params.centreId },
    { key: 'rel', label: 'Release ID', value: params.releaseId },
    { key: 'pap', label: 'Paper ID', value: params.paperId },
    { key: 'win', label: 'Trusted Window', value: params.windowEpoch },
    { key: 'qrm', label: 'Quorum Proof', value: params.quorumMask },
    { key: 'mac', label: 'HMAC-SHA256 Tag', value: params.hmacTag },
  ];

  if (params.extraField) {
    segmentsConfig.push({ key: 'ext', label: 'Extended Metadata', value: params.extraField });
  }

  const rawPayload = segmentsConfig.map((s) => `${s.key}=${s.value}`).join('|');
  const encoder = new TextEncoder();

  const segments: OfflinePayloadSegment[] = segmentsConfig.map((s, idx) => {
    const piece = idx === 0 ? `${s.key}=${s.value}` : `|${s.key}=${s.value}`;
    return {
      key: s.key,
      label: s.label,
      value: s.value,
      bytes: encoder.encode(piece).length,
    };
  });

  const totalBytes = encoder.encode(rawPayload).length;
  const maxBytes = params.maxBytes ?? DEFAULT_POLICY_SETTINGS.maxOfflinePayloadBytes;

  return {
    rawPayload,
    totalBytes,
    maxBytes,
    withinBudget: totalBytes <= maxBytes,
    utilizationPercent: Math.min(100, Math.round((totalBytes / maxBytes) * 100)),
    segments,
  };
}

export function buildCompactReleasePayload(params: {
  centreId: string;
  releaseId: string;
  paperId: string;
  windowEpoch: string;
  quorumProof: string;
  hmacTag: string;
  maxBytes?: number;
  extraField?: string;
}): OfflinePayloadEvaluation {
  return evaluateOfflinePayload({
    centreId: params.centreId,
    releaseId: params.releaseId,
    paperId: params.paperId,
    windowEpoch: params.windowEpoch,
    quorumMask: params.quorumProof,
    hmacTag: params.hmacTag,
    maxBytes: params.maxBytes,
    extraField: params.extraField,
  });
}

export function compileQuestionsForPaper(params: {
  topics: QuestionTopic[];
  questions: QuestionItem[];
  targetCount: number;
}): {
  selectedQuestionIds: string[];
  topicDistribution: Array<{ topicId: string; topicName: string; count: number }>;
} {
  const { topics, questions, targetCount } = params;
  if (topics.length === 0 || questions.length === 0 || targetCount <= 0) {
    return { selectedQuestionIds: [], topicDistribution: [] };
  }

  const perTopicMap = new Map<string, QuestionItem[]>();
  for (const t of topics) {
    perTopicMap.set(t.id, []);
  }
  for (const q of questions) {
    const bucket = perTopicMap.get(q.topicId);
    if (bucket) bucket.push(q);
  }

  const selected: string[] = [];
  const counts = new Map<string, number>();
  const activeTopics = topics.filter((t) => (perTopicMap.get(t.id)?.length ?? 0) > 0);

  // Round-robin balanced sampling across topics so every topic gets fair representation
  let idx = 0;
  while (selected.length < targetCount && selected.length < questions.length && activeTopics.length > 0) {
    const topic = activeTopics[idx % activeTopics.length];
    const bucket = perTopicMap.get(topic.id) ?? [];
    const used = counts.get(topic.id) ?? 0;

    if (used < bucket.length) {
      selected.push(bucket[used].id);
      counts.set(topic.id, used + 1);
    }

    idx += 1;
    // Safety break if all buckets exhausted
    if (idx > questions.length * 2 + topics.length) break;
  }

  const topicDistribution = topics
    .map((t) => ({
      topicId: t.id,
      topicName: t.name,
      count: counts.get(t.id) ?? 0,
    }))
    .filter((d) => d.count > 0);

  return {
    selectedQuestionIds: selected,
    topicDistribution,
  };
}

export function evaluatePaperRetrievalEligibility(params: {
  centre: ExaminationCentre;
  release: PaperRelease;
  isOnline: boolean;
  enforceTrustedTimeGate?: boolean;
}): RetrievalEvaluationResult {
  const { centre, release, isOnline, enforceTrustedTimeGate = true } = params;
  const quorum = evaluateQuorum(release.approvals, release.requiredApprovals);
  const paperMatched =
    centre.assignedReleaseId === release.id && centre.assignedPaperId === release.paperId;
  const timeWindowOpen =
    !enforceTrustedTimeGate ||
    ((release.windowState === 'active_window' || release.windowState === 'released') &&
      release.trustedTimeVerified);

  const checks: SecurityCheckItem[] = [
    {
      id: 'network',
      label: 'Live Server Connectivity',
      passed: isOnline && centre.networkStatus === 'online',
      detail:
        isOnline && centre.networkStatus === 'online'
          ? 'Centre connected to Ghost Paper authorization server'
          : 'Centre is offline — live plaintext paper retrieval is blocked',
    },
    {
      id: 'centre_auth',
      label: 'Examination Centre Credentials',
      passed: centre.authStatus === 'verified',
      detail:
        centre.authStatus === 'verified'
          ? `Centre ${centre.id} credentials verified (${centre.credentialFingerprint})`
          : `Centre ${centre.id} authentication is ${centre.authStatus} — verification required`,
    },
    {
      id: 'quorum',
      label: `Trustee Quorum (${release.requiredApprovals} of ${release.totalTrustees})`,
      passed: quorum.thresholdReached,
      detail: quorum.thresholdReached
        ? `${quorum.approvedCount} / ${release.totalTrustees} trustee approvals validated`
        : `${quorum.approvedCount} / ${release.totalTrustees} approvals recorded (${release.requiredApprovals} required)`,
    },
    {
      id: 'time_window',
      label: 'Trusted-Time Release Window',
      passed: timeWindowOpen,
      detail: timeWindowOpen
        ? `Trusted-time gate open (${release.scheduledReleaseTime})`
        : `Release window is ${release.windowState.replace('_', ' ')} — waiting for release time`,
    },
    {
      id: 'assignment',
      label: 'Centre Paper Assignment',
      passed: paperMatched,
      detail: paperMatched
        ? `Assigned to ${release.paperId} (${release.id})`
        : `Centre assigned to ${centre.assignedPaperId ?? 'none'}, not ${release.paperId}`,
    },
  ];

  if (!isOnline || centre.networkStatus !== 'online') {
    return {
      authorized: false,
      code: 'BLOCKED_OFFLINE',
      reason:
        'Retrieval blocked: examination centre is currently offline. Only cached metadata and <=200B offline authorization tokens are permitted without live server authorization.',
      checks,
    };
  }

  if (centre.authStatus !== 'verified') {
    return {
      authorized: false,
      code: 'BLOCKED_UNVERIFIED_CENTRE',
      reason: `Retrieval blocked: centre ${centre.id} credentials are not verified. Run centre credential verification first.`,
      checks,
    };
  }

  if (!quorum.thresholdReached) {
    return {
      authorized: false,
      code: 'BLOCKED_INSUFFICIENT_QUORUM',
      reason: `Retrieval blocked: ${quorum.approvedCount} of ${release.totalTrustees} trustee approvals received. At least ${release.requiredApprovals} approvals are required.`,
      checks,
    };
  }

  if (!timeWindowOpen) {
    return {
      authorized: false,
      code: 'BLOCKED_TIME_WINDOW',
      reason: `Retrieval blocked: trusted-time window for ${release.id} is not open yet.`,
      checks,
    };
  }

  if (!paperMatched) {
    return {
      authorized: false,
      code: 'BLOCKED_PAPER_MISMATCH',
      reason: `Retrieval blocked: centre ${centre.id} is not assigned to paper ${release.paperId}.`,
      checks,
    };
  }

  return {
    authorized: true,
    code: 'AUTHORIZED',
    reason: `All 5 security gates passed. Authorized sealed package for ${release.paperId} ready for delivery to ${centre.id}.`,
    checks,
  };
}
