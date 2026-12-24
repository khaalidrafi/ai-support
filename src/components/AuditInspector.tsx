import { useState } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import type { ChatResponse, LockoutState } from '../types';

type InspectorTab = 'response' | 'guardrails' | 'json';

interface AuditInspectorProps {
  lastResponse: ChatResponse | null;
  lockout: LockoutState;
  channelUserId: string;
  sessionId: string;
  canReplay: boolean;
  loading: boolean;
  onChangeUser: (userId: string) => void;
  onChangeSession: (sessionId: string) => void;
  onReplayLast: () => void;
}

const ESCALATION_RULES: Array<{ code: string; label: string }> = [
  { code: 'system_timeout_fallback', label: 'Timeout or DB outage fallback' },
  { code: 'explicit_human_request', label: 'Customer asks for human agent' },
  { code: 'order_verification_failed', label: 'Mismatch or 2-attempt lockout' },
  { code: 'complaint_refund_intent', label: 'Complaint or refund request' },
  { code: 'frustrated_sentiment', label: 'Frustrated customer tone' },
  { code: 'missing_rag_context', label: 'Missing policy, product, or price' },
];

export function AuditInspector({
  lastResponse,
  lockout,
  channelUserId,
  sessionId,
  canReplay,
  loading,
  onChangeUser,
  onChangeSession,
  onReplayLast,
}: AuditInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('response');
  const [copied, setCopied] = useState(false);

  const handleCopyJson = async () => {
    if (!lastResponse) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(lastResponse, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside
      aria-label="Response and guardrail inspector"
      className="flex flex-col bg-canvas border border-border rounded-xl overflow-hidden"
    >
      {/* Segmented tabs */}
      <div className="p-2 border-b border-border bg-surface">
        <div className="grid grid-cols-3 gap-1 p-1 bg-surface-muted rounded-lg">
          {([
            ['response', 'Response'],
            ['guardrails', 'Guardrails'],
            ['json', 'JSON'],
          ] as Array<[InspectorTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-canvas text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 p-5 space-y-5 overflow-y-auto">
        {tab === 'response' && (
          <>
            {!lastResponse ? (
              <div className="py-6">
                <p className="text-sm font-medium text-ink mb-1">No turn recorded yet</p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Send a message to inspect the classified intent, language, latency, cited policy
                  files, and human escalation status returned by the server.
                </p>
              </div>
            ) : (
              <dl className="divide-y divide-border text-sm">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Intent</dt>
                  <dd className="font-mono text-xs text-ink">{lastResponse.intent}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Language</dt>
                  <dd className="font-mono text-xs text-ink">{lastResponse.language}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Latency</dt>
                  <dd className="font-mono text-xs tabular-nums text-ink">
                    {lastResponse.latency_ms} ms
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Escalated</dt>
                  <dd
                    className={`text-xs font-semibold ${
                      lastResponse.escalated_to_human ? 'text-warn' : 'text-ok'
                    }`}
                  >
                    {lastResponse.escalated_to_human ? 'Yes — Handoff' : 'No — Auto-resolved'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Reason</dt>
                  <dd className="font-mono text-xs text-ink text-right">
                    {lastResponse.escalation_reason ?? 'none'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Injection flag</dt>
                  <dd
                    className={`text-xs font-medium ${
                      lastResponse.injection_suspected ? 'text-danger' : 'text-ink-secondary'
                    }`}
                  >
                    {lastResponse.injection_suspected ? 'Refused and logged' : 'Clear'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-ink-muted">Idempotent replay</dt>
                  <dd className="text-xs font-medium text-ink">
                    {lastResponse.is_duplicate ? 'Duplicate cached' : 'Fresh turn'}
                  </dd>
                </div>
                <div className="py-2.5 flex flex-col gap-1">
                  <dt className="text-xs text-ink-muted">Cited sources</dt>
                  <dd className="font-mono text-xs text-ink">
                    {lastResponse.cited_sources.length > 0
                      ? lastResponse.cited_sources.join(' · ')
                      : 'None'}
                  </dd>
                </div>
              </dl>
            )}

            <div className="pt-4 border-t border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Test isolation & retries</span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-ink-muted">Active user</span>
                <div className="flex items-center gap-1 p-0.5 bg-surface-muted rounded-md">
                  {['demo-user-1', 'demo-user-2'].map((uid) => (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => onChangeUser(uid)}
                      className={`px-2 py-1 font-mono text-[11px] rounded transition-colors whitespace-nowrap ${
                        channelUserId === uid
                          ? 'bg-canvas text-ink font-medium shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {uid}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-ink-muted">Session ID</span>
                <div className="flex items-center gap-1 p-0.5 bg-surface-muted rounded-md">
                  {['web-demo-1', 'web-demo-2'].map((sid) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => onChangeSession(sid)}
                      className={`px-2 py-1 font-mono text-[11px] rounded transition-colors whitespace-nowrap ${
                        sessionId === sid
                          ? 'bg-canvas text-ink font-medium shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {sid}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!canReplay || loading}
                onClick={onReplayLast}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-surface border border-border rounded-lg hover:border-border-strong transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Replay Last Message ID
              </button>
              <p className="text-[11px] leading-relaxed text-ink-muted">
                Re-sends the previous <span className="font-mono">external_message_id</span> to
                confirm cached replay (<span className="font-mono">is_duplicate: true</span>) with
                no second alert.
              </p>
            </div>
          </>
        )}

        {tab === 'guardrails' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-ink mb-2">Order verification lockout</h3>
              <dl className="divide-y divide-border text-xs">
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-ink-muted">Scoped key</dt>
                  <dd className="font-mono text-ink">{channelUserId}</dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-ink-muted">Failed attempts (15m window)</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {lockout.failed_attempts} / {lockout.max_attempts}
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-ink-muted">Lock status</dt>
                  <dd
                    className={`font-semibold ${
                      lockout.is_locked ? 'text-danger' : 'text-ok'
                    }`}
                  >
                    {lockout.is_locked ? 'Locked (30m cooldown)' : 'Open'}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                Switch session IDs above after failing verification to confirm the lockout stays
                attached to the user, not the session.
              </p>
            </div>

            <div className="pt-4 border-t border-border">
              <h3 className="text-xs font-semibold text-ink mb-2.5">
                Six deterministic escalation triggers
              </h3>
              <ul className="divide-y divide-border">
                {ESCALATION_RULES.map((rule) => {
                  const active = lastResponse?.escalation_reason === rule.code;
                  return (
                    <li key={rule.code} className="py-2 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-[11px] ${
                            active ? 'text-warn font-semibold' : 'text-ink'
                          }`}
                        >
                          {rule.code}
                        </span>
                        {active && (
                          <span className="text-[11px] font-semibold text-warn">Triggered</span>
                        )}
                      </div>
                      <span className="text-xs text-ink-muted">{rule.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {tab === 'json' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">ChatResponse payload</span>
              <button
                type="button"
                disabled={!lastResponse}
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-40 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-ok" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 bg-surface border border-border rounded-lg text-[11px] leading-relaxed font-mono text-ink overflow-x-auto max-h-[420px]">
              {lastResponse
                ? JSON.stringify(lastResponse, null, 2)
                : 'No response recorded yet. Send a message to inspect the JSON contract.'}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
