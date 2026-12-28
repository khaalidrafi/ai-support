import { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { ChatLogEntry, ProofCheckResult } from '../types';
import { PROOF_CHECK_DEFINITIONS } from './ProofSuiteView';

interface ReportModalProps {
  open: boolean;
  logs: ChatLogEntry[];
  proofResults: Record<string, ProofCheckResult>;
  onClose: () => void;
  onDownloadMarkdown: () => void;
}

export function buildMarkdownReport(
  logs: ChatLogEntry[],
  proofResults: Record<string, ProofCheckResult>,
): string {
  const assistantTurns = logs.filter((r) => r.role === 'assistant');
  const autoResolved = assistantTurns.filter(
    (r) => !r.escalated_to_human && !r.injection_suspected,
  ).length;
  const escalated = assistantTurns.filter((r) => r.escalated_to_human).length;
  const blocked = assistantTurns.filter((r) => r.injection_suspected).length;
  const latencies = assistantTurns
    .map((r) => r.latency_ms)
    .filter((v): v is number => typeof v === 'number');
  const avgLatency =
    latencies.length > 0
      ? `${Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)} ms`
      : 'Not measured yet';

  const lines: string[] = [
    '# AI Support — Client Demo & Quality Report',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Session Summary',
    `- Assistant replies tested: ${assistantTurns.length}`,
    `- Auto-resolved from verified data: ${autoResolved}`,
    `- Escalated deterministically to staff: ${escalated}`,
    `- Prompt-injection probes blocked: ${blocked}`,
    `- Average response latency: ${avgLatency}`,
    '',
    '## Automated Proof Suite Results',
  ];

  PROOF_CHECK_DEFINITIONS.forEach((def) => {
    const res = proofResults[def.id];
    const status = res ? res.status.toUpperCase() : 'NOT RUN';
    const latency =
      res?.latencyMs !== null && res?.latencyMs !== undefined ? ` (${res.latencyMs} ms)` : '';
    const detail = res?.detail ? ` — ${res.detail}` : '';
    lines.push(`- [${status}] ${def.title}${latency}${detail}`);
  });

  lines.push(
    '',
    '## Production Architecture Included in Full Build',
    '- Backend API: FastAPI + PostgreSQL 16 + pgvector (768-dim embeddings, parameterized SQL)',
    '- Model Discovery & Gateway: khaalidrafi/modelfisher testing + GoModel allowlist routing with strict nested timeouts and failover',
    '- Knowledge Base: Transactional per-file ingestion with exact Source filename citations',
    '- Security: Dual-factor order ownership check, 2-attempt cross-session lockout, idempotent message claims, fixed prompt-injection refusal',
    '- Channels & Ops: n8n Telegram/WhatsApp webhooks with error-branch fallback and staff alerts',
    '- QA: Independent pytest security, escalation, and bilingual RAG test suite',
    '',
  );

  return lines.join('\n');
}

export function ReportModal({
  open,
  logs,
  proofResults,
  onClose,
  onDownloadMarkdown,
}: ReportModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const reportText = buildMarkdownReport(logs, proofResults);
  const assistantTurns = logs.filter((r) => r.role === 'assistant');
  const ranProof = Object.values(proofResults).filter(
    (r) => r.status !== 'idle' && r.status !== 'running',
  );
  const passedProof = ranProof.filter((r) => r.status === 'passed');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-canvas border border-border rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-4 bg-surface">
          <div>
            <h2 id="report-modal-title" className="text-base font-semibold text-ink">
              Shareable client demo summary
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Copy straight into Upwork, email, or WhatsApp — or download as Markdown.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary dialog"
            className="p-2 text-ink-secondary hover:text-ink rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ink-secondary pb-3 border-b border-border">
            <span>
              Chat turns measured:{' '}
              <strong className="font-mono tabular-nums text-ink">{assistantTurns.length}</strong>
            </span>
            <span aria-hidden="true" className="text-border-strong">·</span>
            <span>
              Proof checks passed:{' '}
              <strong className="font-mono tabular-nums text-ink">
                {ranProof.length > 0 ? `${passedProof.length} / ${ranProof.length}` : 'None run yet'}
              </strong>
            </span>
          </div>

          <pre className="p-4 bg-surface border border-border rounded-lg font-mono text-[11px] leading-relaxed text-ink overflow-x-auto whitespace-pre-wrap max-h-96">
            {reportText}
          </pre>
        </div>

        <div className="px-6 py-4 border-t border-border bg-surface flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink whitespace-nowrap"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-canvas border border-border hover:border-border-strong rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-ok" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy summary
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDownloadMarkdown}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download report (.md)
          </button>
        </div>
      </div>
    </div>
  );
}
