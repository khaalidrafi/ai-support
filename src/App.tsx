/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { AuditInspector } from './components/AuditInspector';
import { CatalogView } from './components/CatalogView';
import { PoliciesView } from './components/PoliciesView';
import { OrdersView } from './components/OrdersView';
import type {
  CatalogResponse,
  ChatLogEntry,
  ChatResponse,
  LockoutState,
} from './types';

type ActiveView = 'demo' | 'products' | 'policies' | 'orders';

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'demo', label: 'Live Demo' },
  { id: 'products', label: 'Products' },
  { id: 'policies', label: 'Policies' },
  { id: 'orders', label: 'Test Orders' },
];

const INITIAL_LOCKOUT: LockoutState = {
  channel: 'telegram',
  channel_user_id: 'demo-user-1',
  failed_attempts: 0,
  max_attempts: 2,
  locked_until: null,
  is_locked: false,
};

export default function App() {
  const [view, setView] = useState<ActiveView>('demo');
  const [channelUserId, setChannelUserId] = useState('demo-user-1');
  const [sessionId, setSessionId] = useState('web-demo-1');
  const [catalog, setCatalog] = useState<CatalogResponse>({
    products: [],
    policies: [],
    orders: [],
  });
  const [logs, setLogs] = useState<ChatLogEntry[]>([]);
  const [lockout, setLockout] = useState<LockoutState>(INITIAL_LOCKOUT);
  const [lastResponse, setLastResponse] = useState<ChatResponse | null>(null);
  const [lastSent, setLastSent] = useState<{ message: string; externalId: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/catalog')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load catalog'))))
      .then((data: CatalogResponse) => setCatalog(data))
      .catch(() => setError('Could not load store catalog from the server.'));
  }, []);

  const fetchThread = useCallback(async (uid: string, sid: string) => {
    try {
      const res = await fetch(
        `/api/logs?channel=telegram&channel_user_id=${encodeURIComponent(uid)}&session_id=${encodeURIComponent(sid)}`,
      );
      if (!res.ok) return;
      const data = (await res.json()) as { logs: ChatLogEntry[]; lockout: LockoutState };
      setLogs(data.logs);
      setLockout(data.lockout);
      const lastAssistant = [...data.logs].reverse().find((row) => row.role === 'assistant');
      if (lastAssistant) {
        setLastResponse({
          session_id: lastAssistant.session_id,
          channel_user_id: lastAssistant.channel_user_id,
          reply: lastAssistant.message_text,
          language: lastAssistant.language ?? 'en',
          intent: lastAssistant.intent ?? 'general_other',
          escalated_to_human: lastAssistant.escalated_to_human,
          escalation_reason: lastAssistant.escalation_reason,
          cited_sources: lastAssistant.cited_sources,
          injection_suspected: lastAssistant.injection_suspected,
          is_duplicate: lastAssistant.is_duplicate,
          latency_ms: lastAssistant.latency_ms ?? 0,
        });
      } else {
        setLastResponse(null);
      }
    } catch {
      // ignore transient poll error on switch
    }
  }, []);

  useEffect(() => {
    fetchThread(channelUserId, sessionId);
  }, [channelUserId, sessionId, fetchThread]);

  const sendMessage = useCallback(
    async (message: string, replayExternalId?: string) => {
      setError(null);
      setLoading(true);
      const externalId = replayExternalId ?? `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            channel_user_id: channelUserId,
            channel: 'telegram',
            external_message_id: externalId,
            message,
          }),
        });
        const data = (await res.json()) as {
          response?: ChatResponse;
          lockout?: LockoutState;
          error?: string;
        };
        if (!res.ok || !data.response) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }
        setLastResponse(data.response);
        if (data.lockout) setLockout(data.lockout);
        setLastSent({ message, externalId });
        await fetchThread(channelUserId, sessionId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach AI Support server.');
      } finally {
        setLoading(false);
      }
    },
    [channelUserId, sessionId, fetchThread],
  );

  const handleReset = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'telegram',
          channel_user_id: channelUserId,
          session_id: sessionId,
        }),
      });
      if (!res.ok) throw new Error('Failed to reset demo thread');
      const data = (await res.json()) as { lockout: LockoutState };
      setLogs([]);
      setLastResponse(null);
      setLastSent(null);
      setLockout(data.lockout);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  }, [channelUserId, sessionId]);

  const handleLaunchFromSubView = (message: string) => {
    setView('demo');
    void sendMessage(message);
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-canvas/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#demo"
            onClick={(e) => {
              e.preventDefault();
              setView('demo');
            }}
            className="text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            AI Support
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  view === item.id
                    ? 'text-ink border-accent'
                    : 'text-ink-secondary border-transparent hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleReset}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Reset Demo
            </button>
          </div>
        </div>
      </header>

      {/* Mobile nav row */}
      <div className="md:hidden border-b border-border bg-surface px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              view === item.id ? 'bg-canvas text-ink shadow-xs' : 'text-ink-secondary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8">
        {view === 'demo' && (
          <div className="space-y-6">
            <div className="max-w-2xl">
              <h1 className="text-3xl font-semibold tracking-tight text-ink">
                Bilingual customer support with enforced guardrails
              </h1>
              <p className="text-sm md:text-base leading-relaxed text-ink-secondary mt-2">
                Test grounded Bangla and English answers, exact policy citations, dual-factor order
                verification with 2-attempt lockout, and deterministic escalation to human support.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
              <ChatWorkspace
                logs={logs}
                loading={loading}
                error={error}
                channelUserId={channelUserId}
                sessionId={sessionId}
                lastResponse={lastResponse}
                onSend={(msg) => void sendMessage(msg)}
                onClearError={() => setError(null)}
                onReset={() => void handleReset()}
              />

              <AuditInspector
                lastResponse={lastResponse}
                lockout={lockout}
                channelUserId={channelUserId}
                sessionId={sessionId}
                canReplay={lastSent !== null}
                loading={loading}
                onChangeUser={(uid) => {
                  setChannelUserId(uid);
                  setLastSent(null);
                  setError(null);
                }}
                onChangeSession={(sid) => {
                  setSessionId(sid);
                  setLastSent(null);
                  setError(null);
                }}
                onReplayLast={() => {
                  if (lastSent) void sendMessage(lastSent.message, lastSent.externalId);
                }}
              />
            </div>
          </div>
        )}

        {view === 'products' && (
          <CatalogView products={catalog.products} onAskAboutProduct={handleLaunchFromSubView} />
        )}

        {view === 'policies' && (
          <PoliciesView policies={catalog.policies} onTestQuery={handleLaunchFromSubView} />
        )}

        {view === 'orders' && (
          <OrdersView
            orders={catalog.orders}
            activeUserId={channelUserId}
            onTestLookup={handleLaunchFromSubView}
          />
        )}
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-ink-muted">
          <span>AI Support · Interactive demo aligned with the Docker backend contracts</span>
          <span>Synthetic test catalog and orders — no real customer data</span>
        </div>
      </footer>
    </div>
  );
}
