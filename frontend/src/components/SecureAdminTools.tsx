import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldCheck, Sparkles } from 'lucide-react';
import {
  secureApi,
  type AuditLogRecord,
  type VtuModelPaper,
} from '../services/secureApi';

type Evidence = { leaked: string; bank_id: string | null; score: number; status: string };
type Ranking = { paper_id: string; matched: number; share: number };
type Investigation = {
  confidence: string;
  result: string;
  reason: string;
  total: number;
  unmatched: number;
  modified: number;
  evidence: Evidence[];
  ranking: Ranking[];
  suspects: { paper_id: string; matched: number }[];
  setter?: string | number | null;
};

function InvestigationReport({ report }: { report: Record<string, unknown> }) {
  const r = (report.report ?? report) as Investigation;
  if (!Array.isArray(r.evidence) || !Array.isArray(r.ranking)) {
    return <p className="text-[var(--gp-warn)] text-sm">Unexpected report format.</p>;
  }
  const exact = r.evidence.filter((e) => e.status === 'exact').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Questions Analysed', r.total],
          ['Exact Matches', exact],
          ['Modified Matches', r.modified],
          ['Unmatched', r.unmatched],
        ].map(([label, value]) => (
          <div
            key={label}
            className="gp-pop-card rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4"
          >
            <p className="text-xs text-[var(--gp-text-subtle)]">{label}</p>
            <p className="font-mono text-2xl font-bold text-[var(--gp-text)] mt-1 tabular-nums">
              {value}
            </p>
          </div>
        ))}
      </div>

      <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-lg font-bold text-[var(--gp-success)] capitalize">
            {String(r.result ?? 'Unknown').replace(/_/g, ' ')}
          </p>
          <span className="font-mono text-xs text-[var(--gp-accent-ink)] capitalize">
            Confidence: {r.confidence}
          </span>
        </div>
        <p className="text-sm text-[var(--gp-text-muted)]">{r.reason}</p>
        {r.suspects?.length > 0 && (
          <p className="text-xs font-mono text-[var(--gp-silver)]">
            Candidate source papers: {r.suspects.map((s) => s.paper_id).join(', ')}
          </p>
        )}
        {r.setter != null && (
          <p className="text-xs font-mono text-[var(--gp-warn)]">
            Setter concentration detected: Setter {r.setter}
          </p>
        )}
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-[var(--gp-text)]">Ranked Candidate Papers</h4>
        {!r.ranking.length && (
          <p className="text-xs text-[var(--gp-text-subtle)]">No matching candidate papers.</p>
        )}
        {r.ranking.map((p) => (
          <div key={p.paper_id} className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <strong className="font-mono text-[var(--gp-text)]">{p.paper_id}</strong>
              <span className="font-mono text-[var(--gp-text-subtle)] tabular-nums">
                {p.matched} unique matches · {Math.round(p.share * 100)}% coverage
              </span>
            </div>
            <div className="h-2 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--gp-accent)]"
                style={{ width: `${Math.max(0, Math.min(100, p.share * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-[var(--gp-text)]">
          Question-Level Similarity Evidence
        </h4>
        <div className="overflow-auto max-h-96 rounded-xl border border-[var(--gp-border)]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[var(--gp-well)] text-[var(--gp-text-subtle)] sticky top-0 border-b border-[var(--gp-border)]">
              <tr>
                {['Suspected Question', 'Bank ID', 'Similarity', 'Match Status'].map((h) => (
                  <th key={h} className="p-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gp-border)]">
              {r.evidence.map((e, i) => (
                <tr key={i} className="gp-pop-row">
                  <td className="p-3 text-[var(--gp-text-muted)]">{e.leaked}</td>
                  <td className="p-3 font-mono text-[var(--gp-silver)] whitespace-nowrap">
                    {e.bank_id ?? '—'}
                  </td>
                  <td className="p-3 font-mono text-[var(--gp-text)] tabular-nums whitespace-nowrap">
                    {Math.round(e.score * 100)}%
                  </td>
                  <td
                    className={`p-3 capitalize font-semibold whitespace-nowrap ${
                      e.status === 'exact'
                        ? 'text-[var(--gp-success)]'
                        : e.status === 'modified'
                          ? 'text-[var(--gp-warn)]'
                          : 'text-[var(--gp-text-subtle)]'
                    }`}
                  >
                    {e.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface AdminToolsProps {
  mode?: 'investigation' | 'audit' | 'both';
}

export function SecureAdminTools({ mode = 'both' }: AdminToolsProps) {
  const [leakedText, setLeakedText] = useState('');
  const [samplePaperId, setSamplePaperId] = useState('VTU-18CS81-SET1');
  const [vtuSamples, setVtuSamples] = useState<VtuModelPaper[]>([]);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  async function loadSampleFromBank() {
    await run(async () => {
      const res = await secureApi.sampleBankQuestions(samplePaperId, 18);
      setLeakedText(res.questions.join('\n'));
    });
  }

  async function investigate() {
    setReport(null);
    await run(async () => {
      const result = await secureApi.investigate(leakedText.trim());
      setReport(result);
    });
  }

  async function loadLogs() {
    await run(async () => {
      const result = await secureApi.auditLogs();
      setLogs(result.logs);
    });
  }

  useEffect(() => {
    if (mode === 'investigation' || mode === 'both') {
      secureApi
        .generatedPapers()
        .then((res) => {
          setVtuSamples(res.vtu_papers ?? []);
        })
        .catch(() => {
          // Fallback options remain selectable
        });
    }
    if (mode === 'audit' || mode === 'both') {
      void loadLogs();
    }
  }, [mode]);

  const filteredLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.action} ${l.details} ${l.timestamp}`.toLowerCase().includes(q);
  });

  const sampleOptions =
    vtuSamples.length > 0
      ? vtuSamples.map((p) => ({
          id: p.paper_id,
          label: `${p.paper_id} · ${p.subject_code} ${p.subject_name}`,
        }))
      : [
          { id: 'VTU-18CS81-SET1', label: 'VTU-18CS81-SET1 · 18CS81 Internet of Things' },
          { id: 'VTU-18CS821-SET1', label: 'VTU-18CS821-SET1 · 18CS821 Big Data Analytics' },
          { id: 'VTU-18EC81-SET1', label: 'VTU-18EC81-SET1 · 18EC81 Wireless & Cellular Comm.' },
          { id: 'VTU-18ME81-SET1', label: 'VTU-18ME81-SET1 · 18ME81 Energy Engineering' },
        ];

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="bg-[var(--gp-danger)]/10 border border-[var(--gp-danger)]/40 text-[var(--gp-danger)] rounded-xl p-4 text-xs"
        >
          {error}
        </div>
      )}

      {(mode === 'investigation' || mode === 'both') && (
        <section className="gp-surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--gp-text)] flex items-center gap-2.5">
                <Search className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                <span>Forensic Leak Investigation Engine</span>
              </h2>
              <p className="text-xs text-[var(--gp-text-subtle)] mt-1">
                Paste suspected leaked questions (one per line) or load questions from VTU 8th Sem
                model papers or the 500-paper bank.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Sample VTU or manifest paper"
                value={samplePaperId}
                onChange={(e) => setSamplePaperId(e.target.value)}
                className="h-9 max-w-[290px] bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-lg px-2.5 font-mono text-xs text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
              >
                <optgroup label="VTU 8th Sem Model Papers">
                  {sampleOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Generated Manifest Papers">
                  {['P001', 'P002', 'P010', 'P050', 'P120', 'P250', 'P500'].map((pid) => (
                    <option key={pid} value={pid}>
                      {pid}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadSampleFromBank()}
                className="gp-pop-btn h-9 px-3.5 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-text)] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                <span>Load Sample Paper</span>
              </button>
            </div>
          </div>

          <textarea
            value={leakedText}
            onChange={(e) => setLeakedText(e.target.value)}
            rows={8}
            placeholder="Paste suspected leaked VTU or examination questions here, one per line..."
            className="w-full bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl p-4 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs text-[var(--gp-text-subtle)] tabular-nums">
              Lines detected: {leakedText.split(/\r?\n/).filter((l) => l.trim()).length}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setLeakedText('');
                  setReport(null);
                  setError('');
                }}
                className="gp-pop-btn px-4 py-2.5 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] text-xs font-semibold text-[var(--gp-text-muted)] hover:text-[var(--gp-text)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy || !leakedText.trim()}
                onClick={() => void investigate()}
                className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {busy ? 'Analysing...' : 'Investigate Leak'}
              </button>
            </div>
          </div>

          {report && (
            <div className="pt-4 border-t border-[var(--gp-border)] space-y-4">
              <h3 className="font-display text-lg font-bold text-[var(--gp-text)]">
                Investigation Report
              </h3>
              <InvestigationReport report={report} />
              <details className="rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                <summary className="cursor-pointer text-xs font-semibold text-[var(--gp-text-muted)]">
                  Raw Forensic JSON Payload
                </summary>
                <pre className="mt-3 bg-[var(--gp-surface)] border border-[var(--gp-border)] rounded-lg p-4 overflow-auto max-h-80 text-xs text-[var(--gp-text)]">
                  {JSON.stringify(report, null, 2)}
                </pre>
              </details>
              <p className="text-xs text-[var(--gp-warn)]">
                Candidate paper matches indicate statistical similarity to source assignments and do
                not independently establish individual responsibility.
              </p>
            </div>
          )}
        </section>
      )}

      {(mode === 'audit' || mode === 'both') && (
        <section className="gp-surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--gp-text)] flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                <span>Security Audit Logs</span>
              </h2>
              <p className="text-xs text-[var(--gp-text-subtle)] mt-1 tabular-nums">
                Showing {filteredLogs.length} of {logs.length} recorded security events
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter events..."
                className="h-9 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-lg px-3 text-xs text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadLogs()}
                className="gp-pop-btn h-9 px-3.5 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-text)] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="overflow-auto max-h-[460px] rounded-xl border border-[var(--gp-border)]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[var(--gp-well)] text-[var(--gp-text-subtle)] sticky top-0 border-b border-[var(--gp-border)]">
                <tr>
                  <th className="p-3 font-semibold">ID</th>
                  <th className="p-3 font-semibold">Action</th>
                  <th className="p-3 font-semibold">Details</th>
                  <th className="p-3 font-semibold text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gp-border)]">
                {filteredLogs.map((log) => {
                  const denied =
                    log.action.includes('DENIED') || log.action.includes('INSUFFICIENT');
                  return (
                    <tr key={log.log_id} className="gp-pop-row">
                      <td className="p-3 font-mono text-[var(--gp-text-subtle)] tabular-nums">
                        {log.log_id}
                      </td>
                      <td
                        className={`p-3 font-mono font-semibold whitespace-nowrap ${
                          denied ? 'text-[var(--gp-danger)]' : 'text-[var(--gp-success)]'
                        }`}
                      >
                        {log.action}
                      </td>
                      <td className="p-3 text-[var(--gp-text-muted)]">{log.details || '—'}</td>
                      <td className="p-3 font-mono text-[var(--gp-text-subtle)] text-right whitespace-nowrap tabular-nums">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
                {filteredLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-[var(--gp-text-subtle)]">
                      No matching security audit logs.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
