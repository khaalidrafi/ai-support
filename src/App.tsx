/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { AgentBubble } from './components/AgentBubble';
import { DemoStage } from './components/DemoStage';
import { AuditInspector } from './components/AuditInspector';
import { CatalogView } from './components/CatalogView';
import { PoliciesView } from './components/PoliciesView';
import { OrdersView } from './components/OrdersView';
import { PROOF_CHECK_DEFINITIONS, ProofSuiteView } from './components/ProofSuiteView';
import { ClientBriefSection } from './components/ClientBriefSection';
import { buildMarkdownReport, ReportModal } from './components/ReportModal';
import { ControlPanelView } from './components/ControlPanelView';
import { ProductPreviewModal } from './components/ProductPreviewModal';
import {
  PlaygroundView,
  type PlaygroundCartItem,
  type PlaygroundCheckoutDraft,
} from './playground/PlaygroundView';
import {
  buildPlaygroundCatalog,
  PLAYGROUND_PROMO_CODES,
  type DeliveryZone,
  type PlaygroundCategory,
  type PlaygroundSort,
} from './playground/mockStoreData';
import heroDarkStudio from './assets/images/hero_dark_studio_1798879183822.jpg';
import {
  ALLOWED_WEBMCP_TOOL_NAMES,
  TOOL_PERMISSION_SCOPES,
  discoverAllowlistedTools,
  executeModelContextTool,
  type ActiveView,
  type AllowedWebMcpToolName,
} from './webmcp/modelContext';
import { useWebMcpTools } from './webmcp/useWebMcpTools';
import type {
  AgentConfig,
  CatalogResponse,
  ChatLogEntry,
  ChatResponse,
  ConfigResponse,
  LanguageCode,
  LanguageMode,
  LockedSafetySpec,
  LockoutState,
  PendingWebMcpPermission,
  ProductItem,
  ProofCheckResult,
  ReplyLength,
  ReplyTone,
  WebMcpActivityEntry,
  WebMcpPermissionScope,
  WebMcpToolCall,
  WebMcpToolResult,
} from './types';

const ALLOWED_TOOL_NAME_SET = new Set<string>(ALLOWED_WEBMCP_TOOL_NAMES);

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'demo', label: 'Live Demo' },
  { id: 'playground', label: 'Playground' },
  { id: 'control', label: 'Control Panel' },
  { id: 'proof', label: 'Proof Suite' },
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

function buildInitialProofResults(): Record<string, ProofCheckResult> {
  const map: Record<string, ProofCheckResult> = {};
  for (const def of PROOF_CHECK_DEFINITIONS) {
    map[def.id] = {
      id: def.id,
      title: def.title,
      category: def.category,
      businessValue: def.businessValue,
      assertionSummary: def.assertionSummary,
      status: 'idle',
      latencyMs: null,
      detail: '',
      rawResponse: null,
      ranAt: null,
    };
  }
  return map;
}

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
  const [proofResults, setProofResults] = useState<Record<string, ProofCheckResult>>(
    buildInitialProofResults,
  );
  const [runningAllProof, setRunningAllProof] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [agentConfig, setAgentConfig] = useState<AgentConfig | null>(null);
  const [lockedSafety, setLockedSafety] = useState<LockedSafetySpec | null>(null);
  const [previewProduct, setPreviewProduct] = useState<ProductItem | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [toolActivity, setToolActivity] = useState<WebMcpActivityEntry[]>([]);
  const [activeToolCount, setActiveToolCount] = useState(0);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [pendingPermission, setPendingPermission] = useState<PendingWebMcpPermission | null>(null);
  const [grantedScopes, setGrantedScopes] = useState<WebMcpPermissionScope[]>([]);

  // Isolated Playground sandbox state (remove alongside src/playground/ when deploying Control Panel)
  const [pgCategory, setPgCategory] = useState<PlaygroundCategory>('All');
  const [pgSearch, setPgSearch] = useState('');
  const [pgSort, setPgSort] = useState<PlaygroundSort>('featured');
  const [pgCompareSkus, setPgCompareSkus] = useState<string[]>([]);
  const [pgDeliveryZone, setPgDeliveryZone] = useState<DeliveryZone>('dhaka');
  const [pgCart, setPgCart] = useState<PlaygroundCartItem[]>([{ sku: 'EAR-BT-101', qty: 1 }]);
  const [pgAppliedPromo, setPgAppliedPromo] = useState<string | null>(null);
  const [pgCheckoutDraft, setPgCheckoutDraft] = useState<PlaygroundCheckoutDraft>({
    customerName: 'Nadia Rahman',
    phone: '01711000111',
    address: 'Road 11, Dhanmondi, Dhaka',
    paymentMethod: 'COD',
  });

  const handlePrefillQuery = useCallback((query: string) => {
    setChatDraft(query);
    setBubbleOpen(true);
  }, []);

  const handleUpdatePreferencesViaTool = useCallback(
    async (patch: {
      reply_tone?: ReplyTone;
      reply_length?: ReplyLength;
      language_mode?: LanguageMode;
    }) => {
      if (!agentConfig) return false;
      const next: AgentConfig = { ...agentConfig, ...patch };
      const res = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as ConfigResponse;
      setAgentConfig(data.config);
      setLockedSafety(data.locked);
      return true;
    },
    [agentConfig],
  );

  const handleResetPlaygroundFilters = useCallback(() => {
    setPgCategory('All');
    setPgSearch('');
    setPgSort('featured');
    setPgCompareSkus([]);
  }, []);

  const handleAddToPlaygroundCart = useCallback((sku: string, qty: number) => {
    setPgCart((prev) => {
      const existing = prev.find((item) => item.sku === sku);
      if (existing) {
        return prev.map((item) =>
          item.sku === sku ? { ...item, qty: Math.min(9, item.qty + qty) } : item,
        );
      }
      return [...prev, { sku, qty: Math.min(9, Math.max(1, qty)) }];
    });
  }, []);

  const handleRemoveFromPlaygroundCart = useCallback((sku: string) => {
    setPgCart((prev) => prev.filter((item) => item.sku !== sku));
  }, []);

  const handleClearPlaygroundCart = useCallback(() => {
    setPgCart([]);
    setPgAppliedPromo(null);
  }, []);

  const handleApplyPlaygroundPromo = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!PLAYGROUND_PROMO_CODES[normalized]) return false;
    setPgAppliedPromo(normalized);
    return true;
  }, []);

  const handleFillPlaygroundCheckout = useCallback(
    (patch: {
      customerName?: string;
      phone?: string;
      address?: string;
      paymentMethod?: 'COD' | 'bKash' | 'Card';
      deliveryZone?: DeliveryZone;
    }) => {
      if (patch.deliveryZone) setPgDeliveryZone(patch.deliveryZone);
      setPgCheckoutDraft((prev) => ({
        customerName: patch.customerName ?? prev.customerName,
        phone: patch.phone ?? prev.phone,
        address: patch.address ?? prev.address,
        paymentMethod: patch.paymentMethod ?? prev.paymentMethod,
      }));
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void discoverAllowlistedTools()
      .then((tools) => {
        if (active) setActiveToolCount(tools.length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    fetch('/api/catalog')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load catalog'))))
      .then((data: CatalogResponse) => setCatalog(data))
      .catch(() => setError('Could not load store catalog from the server.'));

    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load config'))))
      .then((data: ConfigResponse) => {
        setAgentConfig(data.config);
        setLockedSafety(data.locked);
      })
      .catch(() => {});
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

  const finalizeToolHop = useCallback(
    async (
      message: string,
      externalId: string,
      calls: WebMcpToolCall[],
      denied: boolean,
    ) => {
      const toolResults: WebMcpToolResult[] = [];
      const newActivity: WebMcpActivityEntry[] = [];
      for (const call of calls.slice(0, 4)) {
        const safeArgs =
          call.arguments && typeof call.arguments === 'object' && !Array.isArray(call.arguments)
            ? call.arguments
            : {};
        const scope =
          call.permission_scope ?? TOOL_PERMISSION_SCOPES[call.name as AllowedWebMcpToolName] ?? null;

        if (denied) {
          toolResults.push({
            name: call.name,
            ok: false,
            result: { denied_by_user: true, error: 'User declined permission for this action.' },
          });
          newActivity.push({
            id: `tool-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: call.name,
            args: safeArgs,
            ok: false,
            denied: true,
            permissionScope: scope,
            durationMs: 1,
            result: { denied_by_user: true },
            timestamp: new Date().toISOString(),
          });
          continue;
        }

        const started = performance.now();
        const result = await executeModelContextTool(call.name, safeArgs);
        const durationMs = Math.max(1, Math.round(performance.now() - started));
        toolResults.push(result);
        newActivity.push({
          id: `tool-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: call.name,
          args: safeArgs,
          ok: result.ok,
          permissionScope: scope,
          durationMs,
          result: result.result,
          timestamp: new Date().toISOString(),
        });
      }
      setToolActivity((prev) => [...prev, ...newActivity].slice(-16));

      // Hop 2: feed bounded, untrusted tool outputs back once for the final reply.
      const followUpRes = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          channel_user_id: channelUserId,
          channel: 'telegram',
          external_message_id: externalId,
          message,
          tool_results: toolResults,
        }),
      });
      const followUpData = (await followUpRes.json()) as {
        response?: ChatResponse;
        lockout?: LockoutState;
        error?: string;
      };
      if (!followUpRes.ok || !followUpData.response) {
        throw new Error(followUpData.error || `Tool feedback failed (${followUpRes.status})`);
      }
      setLastResponse(followUpData.response);
      if (followUpData.lockout) setLockout(followUpData.lockout);
      setLastSent({ message, externalId });
      await fetchThread(channelUserId, sessionId);
    },
    [channelUserId, sessionId, fetchThread],
  );

  const sendMessage = useCallback(
    async (message: string, replayExternalId?: string) => {
      setError(null);
      setPendingPermission(null);
      setLoading(true);
      const externalId =
        replayExternalId ?? `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (!replayExternalId) {
        const optimisticUserEntry: ChatLogEntry = {
          id: -Date.now(),
          session_id: sessionId,
          channel_user_id: channelUserId,
          channel: 'telegram',
          external_message_id: externalId,
          role: 'user',
          message_text: message,
          language: null,
          intent: null,
          sentiment: null,
          injection_suspected: false,
          escalated_to_human: false,
          escalation_reason: null,
          cited_sources: [],
          is_duplicate: false,
          latency_ms: null,
          created_at: new Date().toISOString(),
        };
        setLogs((prev) => [...prev, optimisticUserEntry]);
      }

      try {
        const discoveredTools = replayExternalId ? [] : await discoverAllowlistedTools();
        setActiveToolCount(discoveredTools.length);

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            channel_user_id: channelUserId,
            channel: 'telegram',
            external_message_id: externalId,
            message,
            webmcp_tools: discoveredTools,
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

        const pendingCalls = Array.isArray(data.response.tool_calls)
          ? data.response.tool_calls.filter(
              (call) =>
                call &&
                typeof call.name === 'string' &&
                ALLOWED_TOOL_NAME_SET.has(call.name),
            )
          : [];

        if (pendingCalls.length > 0 && !replayExternalId) {
          const scopesNeeded = Array.from(
            new Set(
              pendingCalls
                .map(
                  (call) =>
                    call.permission_scope ??
                    TOOL_PERMISSION_SCOPES[call.name as AllowedWebMcpToolName] ??
                    null,
                )
                .filter((scope): scope is WebMcpPermissionScope => scope !== null),
            ),
          );
          const ungrantedScopes = scopesNeeded.filter((scope) => !grantedScopes.includes(scope));

          if (ungrantedScopes.length > 0) {
            setPendingPermission({
              id: `perm-${Date.now()}`,
              externalId,
              message,
              calls: pendingCalls.slice(0, 4),
              scopes: ungrantedScopes,
            });
            setBubbleOpen(true);
            setLoading(false);
            return;
          }

          await finalizeToolHop(message, externalId, pendingCalls, false);
          return;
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
    [channelUserId, sessionId, fetchThread, finalizeToolHop, grantedScopes],
  );

  const handleApprovePermission = useCallback(
    async (alwaysForScopes: boolean) => {
      if (!pendingPermission) return;
      const current = pendingPermission;
      setPendingPermission(null);
      if (alwaysForScopes && current.scopes.length > 0) {
        setGrantedScopes((prev) => Array.from(new Set([...prev, ...current.scopes])));
      }
      setLoading(true);
      try {
        await finalizeToolHop(current.message, current.externalId, current.calls, false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to execute approved action.');
      } finally {
        setLoading(false);
      }
    },
    [pendingPermission, finalizeToolHop],
  );

  const handleDenyPermission = useCallback(async () => {
    if (!pendingPermission) return;
    const current = pendingPermission;
    setPendingPermission(null);
    setLoading(true);
    try {
      await finalizeToolHop(current.message, current.externalId, current.calls, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to report denied action.');
    } finally {
      setLoading(false);
    }
  }, [pendingPermission, finalizeToolHop]);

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
      setToolActivity([]);
      setLockout(data.lockout);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  }, [channelUserId, sessionId]);

  const runProofCheck = useCallback(
    async (id: string) => {
      const def = PROOF_CHECK_DEFINITIONS.find((item) => item.id === id);
      if (!def) return;
      setProofResults((prev) => ({
        ...prev,
        [id]: { ...prev[id], status: 'running', detail: 'Sending isolated live request...' },
      }));
      try {
        const outcome = await def.run();
        setProofResults((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            status: outcome.passed ? 'passed' : 'failed',
            latencyMs: outcome.latencyMs,
            detail: outcome.detail,
            rawResponse: outcome.rawResponse,
            ranAt: new Date().toISOString(),
          },
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        setProofResults((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            status: 'error',
            latencyMs: null,
            detail: `Live check could not complete: ${msg}`,
            rawResponse: null,
            ranAt: new Date().toISOString(),
          },
        }));
      }
      if (id === 'verified-order') {
        await fetchThread(channelUserId, sessionId);
      }
    },
    [channelUserId, sessionId, fetchThread],
  );

  const allWebMcpProducts = useMemo(
    () => buildPlaygroundCatalog(catalog.products),
    [catalog.products],
  );

  useWebMcpTools({
    products: allWebMcpProducts,
    onNavigate: setView,
    onShowProduct: setPreviewProduct,
    onPrefillQuery: handlePrefillQuery,
    onUpdatePreferences: handleUpdatePreferencesViaTool,
    onRunProofCheck: (checkId) => void runProofCheck(checkId),
    playground: {
      onFilterCategory: setPgCategory,
      onSearchCatalog: setPgSearch,
      onSetSort: setPgSort,
      onCompareProducts: setPgCompareSkus,
      onSetDeliveryZone: setPgDeliveryZone,
      onResetFilters: handleResetPlaygroundFilters,
      onAddToCart: handleAddToPlaygroundCart,
      onRemoveFromCart: handleRemoveFromPlaygroundCart,
      onClearCart: handleClearPlaygroundCart,
      onApplyPromo: handleApplyPlaygroundPromo,
      onFillCheckout: handleFillPlaygroundCheckout,
    },
  });

  const runAllProofChecks = useCallback(
    async (includeModelChecks: boolean) => {
      setRunningAllProof(true);
      try {
        const targets = PROOF_CHECK_DEFINITIONS.filter((d) => includeModelChecks || !d.usesModel);
        for (const def of targets) {
          await runProofCheck(def.id);
        }
      } finally {
        setRunningAllProof(false);
      }
    },
    [runProofCheck],
  );

  const handleDownloadReport = useCallback(() => {
    const markdown = buildMarkdownReport(logs, proofResults);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ai-support-demo-report-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [logs, proofResults]);

  const handleSaveConfig = useCallback(async (next: AgentConfig) => {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    const data = (await res.json()) as ConfigResponse & { error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to save settings.');
    setAgentConfig(data.config);
    setLockedSafety(data.locked);
  }, []);

  const handleResetConfigAll = useCallback(
    async (opts: { reset_catalog?: boolean; reset_policies?: boolean }) => {
      const res = await fetch('/api/config/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      const data = (await res.json()) as ConfigResponse & { catalog: CatalogResponse };
      if (!res.ok) throw new Error('Failed to reset settings.');
      setAgentConfig(data.config);
      setLockedSafety(data.locked);
      setCatalog(data.catalog);
    },
    [],
  );

  const handleSaveProduct = useCallback(async (item: ProductItem) => {
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = (await res.json()) as { products?: ProductItem[]; error?: string };
    if (!res.ok || !data.products) throw new Error(data.error || 'Failed to save product.');
    setCatalog((prev) => ({ ...prev, products: data.products! }));
  }, []);

  const handleDeleteProduct = useCallback(async (sku: string) => {
    const res = await fetch(`/api/products/${encodeURIComponent(sku)}`, { method: 'DELETE' });
    const data = (await res.json()) as { products?: ProductItem[] };
    if (res.ok && data.products) {
      setCatalog((prev) => ({ ...prev, products: data.products! }));
    }
  }, []);

  const handleSavePolicy = useCallback(
    async (payload: {
      source_filename: string;
      doc_language: LanguageCode;
      heading: string;
      content: string;
    }) => {
      const res = await fetch('/api/policies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { policies?: CatalogResponse['policies']; error?: string };
      if (!res.ok || !data.policies) throw new Error(data.error || 'Failed to save policy.');
      setCatalog((prev) => ({ ...prev, policies: data.policies! }));
    },
    [],
  );

  const handleDeletePolicy = useCallback(async (filename: string) => {
    const res = await fetch(`/api/policies/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    const data = (await res.json()) as { policies?: CatalogResponse['policies'] };
    if (res.ok && data.policies) {
      setCatalog((prev) => ({ ...prev, policies: data.policies! }));
    }
  }, []);

  const handleLaunchFromSubView = (message: string) => {
    setBubbleOpen(true);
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

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium">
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
              onClick={() => setReportOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Share Summary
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
          <div className="space-y-8">
            {/* Dark architectural hero showcase */}
            <section className="relative overflow-hidden rounded-2xl bg-[#0b1120] border border-slate-800/80 shadow-lg shadow-slate-900/10">
              <img
                src={heroDarkStudio}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#080d18]/95 via-[#0b1120]/82 to-[#0b1120]/25"
              />

              <div className="relative px-7 py-10 md:px-10 md:py-12 max-w-2xl space-y-5">
                <h1 className="text-[clamp(1.9rem,3.4vw,2.75rem)] leading-[1.12] font-semibold tracking-tight text-white">
                  Bilingual AI support built for real store operations
                </h1>
                <p className="text-sm md:text-base leading-relaxed text-slate-300 max-w-xl">
                  Test live English and বাংলা conversations with exact policy citations, dual-factor
                  order verification, prompt-injection defense, and an agent that drives this site
                  from a persistent bubble.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setBubbleOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1120]"
                  >
                    <MessageSquare className="w-4 h-4" aria-hidden="true" />
                    {logs.length > 0 ? `Open Agent Bubble (${logs.length})` : 'Open Live Agent'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('proof')}
                    className="px-4 py-2.5 text-sm font-medium text-slate-200 hover:text-white border border-slate-700 hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Run Proof Suite
                  </button>
                </div>

                <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                  <span>Exact Source citations</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>2-attempt user lockout</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>English &amp; বাংলা</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>{activeToolCount || 4} read-only WebMCP tools</span>
                  {agentConfig && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <button
                        type="button"
                        onClick={() => setView('control')}
                        className="text-teal-300 hover:text-teal-200 underline underline-offset-4"
                      >
                        {agentConfig.store_name} profile
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-6 items-start">
              <DemoStage
                logs={logs}
                toolActivity={toolActivity}
                loading={loading}
                onOpenBubble={() => setBubbleOpen(true)}
                onRunPrompt={(msg) => {
                  setBubbleOpen(true);
                  void sendMessage(msg);
                }}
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
                  setToolActivity([]);
                  setError(null);
                }}
                onChangeSession={(sid) => {
                  setSessionId(sid);
                  setLastSent(null);
                  setToolActivity([]);
                  setError(null);
                }}
                onReplayLast={() => {
                  if (lastSent) void sendMessage(lastSent.message, lastSent.externalId);
                }}
              />
            </div>

            <ClientBriefSection
              logs={logs}
              proofResults={proofResults}
              onOpenProofSuite={() => setView('proof')}
              onOpenSummary={() => setReportOpen(true)}
            />
          </div>
        )}

        {view === 'playground' && (
          <PlaygroundView
            baseProducts={catalog.products}
            category={pgCategory}
            searchQuery={pgSearch}
            sort={pgSort}
            compareSkus={pgCompareSkus}
            deliveryZone={pgDeliveryZone}
            cart={pgCart}
            appliedPromo={pgAppliedPromo}
            checkoutDraft={pgCheckoutDraft}
            loading={loading}
            onCategoryChange={setPgCategory}
            onSearchChange={setPgSearch}
            onSortChange={setPgSort}
            onCompareChange={setPgCompareSkus}
            onDeliveryZoneChange={setPgDeliveryZone}
            onCartChange={setPgCart}
            onAppliedPromoChange={setPgAppliedPromo}
            onCheckoutDraftChange={setPgCheckoutDraft}
            onAskAgent={handleLaunchFromSubView}
            onShowProduct={setPreviewProduct}
          />
        )}

        {view === 'control' && (
          <ControlPanelView
            config={agentConfig}
            locked={lockedSafety}
            products={catalog.products}
            policies={catalog.policies}
            onSaveConfig={handleSaveConfig}
            onResetAll={handleResetConfigAll}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onSavePolicy={handleSavePolicy}
            onDeletePolicy={handleDeletePolicy}
            onTestPrompt={handleLaunchFromSubView}
          />
        )}

        {view === 'proof' && (
          <ProofSuiteView
            results={proofResults}
            runningAll={runningAllProof}
            onRunOne={(id) => void runProofCheck(id)}
            onRunAll={(includeModel) => void runAllProofChecks(includeModel)}
            onClearResults={() => setProofResults(buildInitialProofResults())}
            onDownloadReport={handleDownloadReport}
          />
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
          <span>AI Support · Interactive client demo aligned with production backend contracts</span>
          <span>Synthetic test catalog and orders — no real customer data</span>
        </div>
      </footer>

      <ReportModal
        open={reportOpen}
        logs={logs}
        proofResults={proofResults}
        onClose={() => setReportOpen(false)}
        onDownloadMarkdown={handleDownloadReport}
      />

      <ProductPreviewModal
        product={previewProduct}
        onClose={() => setPreviewProduct(null)}
        onPrefillQuestion={(query) => {
          setChatDraft(query);
          setBubbleOpen(true);
        }}
      />

      <AgentBubble
        open={bubbleOpen}
        activeView={view}
        logs={logs}
        loading={loading}
        error={error}
        channelUserId={channelUserId}
        sessionId={sessionId}
        draft={chatDraft}
        toolActivity={toolActivity}
        activeToolCount={activeToolCount}
        pendingPermission={pendingPermission}
        grantedScopes={grantedScopes}
        onOpenChange={setBubbleOpen}
        onDraftChange={setChatDraft}
        onSend={(msg) => void sendMessage(msg)}
        onClearError={() => setError(null)}
        onReset={() => void handleReset()}
        onApprovePermission={(always) => void handleApprovePermission(always)}
        onDenyPermission={() => void handleDenyPermission()}
        onResetPermissions={() => setGrantedScopes([])}
      />
    </div>
  );
}
