import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Minus,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ChatLogEntry,
  PendingWebMcpPermission,
  WebMcpActivityEntry,
  WebMcpPermissionScope,
} from '../types';
import type { ActiveView } from '../webmcp/modelContext';
import { SUPPORT_SCENARIOS, WEBMCP_SCENARIOS } from './scenarios';

const VIEW_LABELS: Record<ActiveView, string> = {
  demo: 'Live Demo',
  playground: 'Playground',
  control: 'Control Panel',
  proof: 'Proof Suite',
  products: 'Products',
  policies: 'Policies',
  orders: 'Test Orders',
};

interface AgentBubbleProps {
  open: boolean;
  activeView: ActiveView;
  logs: ChatLogEntry[];
  loading: boolean;
  error: string | null;
  channelUserId: string;
  sessionId: string;
  draft: string;
  toolActivity: WebMcpActivityEntry[];
  activeToolCount: number;
  pendingPermission: PendingWebMcpPermission | null;
  grantedScopes: WebMcpPermissionScope[];
  onOpenChange: (open: boolean) => void;
  onDraftChange: (value: string) => void;
  onSend: (message: string) => void;
  onClearError: () => void;
  onReset: () => void;
  onApprovePermission: (alwaysForScopes: boolean) => void;
  onDenyPermission: () => void;
  onResetPermissions: () => void;
}

function summarizeRecord(value: Record<string, unknown>, maxLen = 96): string {
  const text = JSON.stringify(value);
  return text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
}

export function AgentBubble({
  open,
  activeView,
  logs,
  loading,
  error,
  channelUserId,
  sessionId,
  draft,
  toolActivity,
  activeToolCount,
  pendingPermission,
  grantedScopes,
  onOpenChange,
  onDraftChange,
  onSend,
  onClearError,
  onReset,
  onApprovePermission,
  onDenyPermission,
  onResetPermissions,
}: AgentBubbleProps) {
  const [promptsOpen, setPromptsOpen] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const turnCount = logs.length;

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [open, logs.length, loading, toolActivity.length, pendingPermission]);

  useEffect(() => {
    if (logs.length >= 2) {
      setPromptsOpen(false);
    }
  }, [logs.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || loading) return;
    onDraftChange('');
    onSend(trimmed);
  };

  if (!open) {
    return (
      <div className="fixed bottom-5 right-5 z-40">
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label="Open AI Support assistant"
          className="group inline-flex items-center gap-2.5 h-12 px-4 rounded-full bg-[#0b1120] text-white border border-slate-700/80 shadow-xl shadow-slate-900/25 hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <MessageSquare className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium whitespace-nowrap">
            {loading ? 'Working...' : 'AI Support'}
          </span>
          {turnCount > 0 && !loading && (
            <span className="font-mono text-xs tabular-nums text-slate-300 border-l border-slate-700 pl-2.5">
              {turnCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Persistent AI Support agent dock"
      className="agent-dock-enter fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 w-[calc(100vw-2rem)] sm:w-[416px] h-[min(620px,calc(100vh-5rem))] flex flex-col bg-canvas border border-border-strong rounded-2xl shadow-2xl shadow-slate-900/20 overflow-hidden"
    >
      {/* Dock header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0b1120] text-white shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold tracking-tight truncate">AI Support</span>
          </div>
          <p className="text-[11px] text-slate-300 truncate mt-0.5">
            Viewing: {VIEW_LABELS[activeView]}
            {activeToolCount > 0 ? ` · ${activeToolCount} WebMCP tools` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onReset}
            disabled={loading}
            title="Clear thread"
            aria-label="Clear conversation thread"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Minimize to bubble"
            aria-label="Minimize assistant to bubble"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Close dock"
            aria-label="Close assistant dock"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Quiet session metadata + permissions strip */}
      <div className="flex items-center justify-between gap-2 px-4 py-2 bg-surface border-b border-border text-[11px] text-ink-muted shrink-0">
        <span className="font-mono tabular-nums truncate">
          {channelUserId} · {sessionId}
        </span>
        {grantedScopes.length > 0 ? (
          <button
            type="button"
            onClick={onResetPermissions}
            className="text-accent hover:text-accent-hover underline underline-offset-2 whitespace-nowrap shrink-0"
            title="Reset granted WebMCP action permissions back to Ask every time"
          >
            Allowed: {grantedScopes.join(', ')} (reset)
          </button>
        ) : (
          <span className="whitespace-nowrap shrink-0">Actions ask first</span>
        )}
      </div>

      {/* Scrollable timeline */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-canvas">
        {logs.length === 0 && !loading && (
          <div className="py-6 space-y-2.5">
            <h3 className="text-base font-semibold tracking-tight text-ink">
              Drive the demo right from this thread
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Ask product or policy questions in English or বাংলা, verify ORD-1001, test prompt
              injections, or use WebMCP commands to open tabs, highlight sections, and preview
              products while keeping this full history open.
            </p>
          </div>
        )}

        {logs.map((entry) => {
          const isUser = entry.role === 'user';
          return (
            <article
              key={entry.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mb-1">
                <span className="font-medium text-ink-secondary">
                  {isUser ? 'You' : 'AI Support'}
                </span>
                {!isUser && entry.language && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{entry.language}</span>
                  </>
                )}
                {!isUser && entry.latency_ms !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{entry.latency_ms} ms</span>
                  </>
                )}
                {!isUser && entry.injection_suspected && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-danger font-medium">Injection refused</span>
                  </>
                )}
                {!isUser && entry.escalated_to_human && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-warn font-medium">
                      Escalated ({entry.escalation_reason})
                    </span>
                  </>
                )}
              </div>

              <div
                className={`max-w-[90%] px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap rounded-xl ${
                  isUser
                    ? 'bg-[#0b1120] text-white'
                    : 'bg-surface border border-border text-ink'
                }`}
              >
                {entry.message_text}
              </div>

              {!isUser && entry.cited_sources.length > 0 && (
                <div className="mt-1 text-[11px] text-ink-muted font-mono">
                  Source: {entry.cited_sources.join(', Source: ')}
                </div>
              )}
            </article>
          );
        })}

        {toolActivity.length > 0 && (
          <div className="pt-3 border-t border-border space-y-2" aria-label="WebMCP tool log">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
              <Wrench className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>UI actions executed ({toolActivity.length})</span>
            </div>
            <div className="space-y-1.5">
              {toolActivity.slice(-5).map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2 bg-accent-soft border border-border rounded-lg flex flex-col gap-0.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-ink truncate">
                      {item.ok ? (
                        <CheckCircle2 className="w-3 h-3 text-ok shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-3 h-3 text-danger shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-ink-muted shrink-0">
                      {item.durationMs} ms
                    </span>
                  </div>
                  <div className="font-mono text-ink-secondary truncate">
                    {summarizeRecord(item.args, 64)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {pendingPermission && (
          <div
            role="alertdialog"
            aria-label="Approve WebMCP action"
            className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5 text-xs"
          >
            <div className="flex items-center gap-1.5 font-semibold text-amber-900">
              <ShieldAlert className="w-4 h-4 text-warn shrink-0" aria-hidden="true" />
              <span>Permission required</span>
            </div>
            <p className="text-[11px] text-amber-900/90 leading-relaxed">
              The assistant wants to perform {pendingPermission.calls.length === 1 ? 'this action' : 'these actions'} on the page:
            </p>
            <ul className="space-y-1.5">
              {pendingPermission.calls.map((call, idx) => (
                <li
                  key={`${call.name}-${idx}`}
                  className="px-2.5 py-2 bg-white border border-amber-200/80 rounded-lg space-y-0.5"
                >
                  <div className="font-medium text-ink">
                    {call.summary || call.name}
                  </div>
                  <div className="font-mono text-[10px] text-ink-muted truncate">
                    {call.name}({summarizeRecord(call.arguments, 80)})
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onApprovePermission(false)}
                className="px-3 py-1.5 text-[11px] font-semibold text-white bg-accent hover:bg-accent-hover rounded-md transition-colors"
              >
                Allow once
              </button>
              <button
                type="button"
                onClick={() => onApprovePermission(true)}
                className="px-3 py-1.5 text-[11px] font-medium text-ink bg-white border border-border-strong hover:bg-surface rounded-md transition-colors"
              >
                Always allow ({pendingPermission.scopes.join(', ')})
              </button>
              <button
                type="button"
                onClick={onDenyPermission}
                className="px-2.5 py-1.5 text-[11px] font-medium text-danger hover:underline underline-offset-2"
              >
                Deny
              </button>
            </div>
          </div>
        )}

        {loading && !pendingPermission && (
          <div className="flex flex-col items-start">
            <span className="text-[11px] text-ink-muted mb-1">AI Support · Working</span>
            <div className="w-52 bg-surface border border-border rounded-xl px-3.5 py-3 space-y-2">
              <div className="h-2 bg-surface-muted rounded w-5/6 animate-pulse" />
              <div className="h-2 bg-surface-muted rounded w-3/5 animate-pulse" />
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3 text-xs text-danger shrink-0"
        >
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={onClearError}
            className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Collapsible WebMCP + Support prompt examples */}
      <div className="border-t border-border bg-surface px-3 pt-2 pb-1 shrink-0">
        <button
          type="button"
          onClick={() => setPromptsOpen((prev) => !prev)}
          className="w-full flex items-center justify-between py-1 text-[11px] font-medium text-ink-secondary hover:text-ink transition-colors"
        >
          <span>Quick & WebMCP prompts</span>
          {promptsOpen ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {promptsOpen && (
          <div className="pt-1.5 pb-1 space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {WEBMCP_SCENARIOS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  title={`${item.tool}: ${item.message}`}
                  onClick={() => onSend(item.message)}
                  className="px-2.5 py-1 text-[11px] font-medium text-accent bg-accent-soft border border-border rounded-md hover:border-accent transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {SUPPORT_SCENARIOS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  title={item.message}
                  onClick={() => onSend(item.message)}
                  className="px-2.5 py-1 text-[11px] font-medium text-ink-secondary bg-canvas border border-border rounded-md hover:border-border-strong hover:text-ink transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="px-3 pb-3 pt-2 bg-surface flex items-center gap-2 shrink-0">
        <label htmlFor="support-message-input" className="sr-only">
          Type a customer message in English or Bangla
        </label>
        <input
          ref={inputRef}
          id="support-message-input"
          type="text"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder="Ask in English, বাংলা, or try Tour ROI..."
          maxLength={2000}
          className="flex-1 h-10 px-3.5 text-sm bg-canvas border border-border rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
        />
        <button
          type="submit"
          disabled={loading || !draft.trim()}
          aria-label="Send message"
          className="inline-flex items-center justify-center w-10 h-10 text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
