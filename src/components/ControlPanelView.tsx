import { useEffect, useMemo, useState } from 'react';
import { Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  AgentConfig,
  LanguageCode,
  LanguageMode,
  LockedSafetySpec,
  PolicyChunk,
  ProductItem,
  ReplyLength,
  ReplyTone,
} from '../types';

type ControlTab = 'behavior' | 'products' | 'policies' | 'safety';

interface ControlPanelViewProps {
  config: AgentConfig | null;
  locked: LockedSafetySpec | null;
  products: ProductItem[];
  policies: PolicyChunk[];
  onSaveConfig: (next: AgentConfig) => Promise<void>;
  onResetAll: (opts: { reset_catalog?: boolean; reset_policies?: boolean }) => Promise<void>;
  onSaveProduct: (item: ProductItem) => Promise<void>;
  onDeleteProduct: (sku: string) => Promise<void>;
  onSavePolicy: (payload: {
    source_filename: string;
    doc_language: LanguageCode;
    heading: string;
    content: string;
  }) => Promise<void>;
  onDeletePolicy: (filename: string) => Promise<void>;
  onTestPrompt: (message: string) => void;
}

const EMPTY_PRODUCT: ProductItem = {
  sku: '',
  name_en: '',
  name_bn: '',
  category: 'Accessories',
  description_en: '',
  description_bn: '',
  price_bdt: 0,
  stock_qty: 10,
};

export function ControlPanelView({
  config,
  locked,
  products,
  policies,
  onSaveConfig,
  onResetAll,
  onSaveProduct,
  onDeleteProduct,
  onSavePolicy,
  onDeletePolicy,
  onTestPrompt,
}: ControlPanelViewProps) {
  const [tab, setTab] = useState<ControlTab>('behavior');
  const [draft, setDraft] = useState<AgentConfig | null>(config);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Product editor state
  const [productDraft, setProductDraft] = useState<ProductItem>(EMPTY_PRODUCT);

  // Policy editor state
  const groupedPolicies = useMemo(() => {
    const map: Record<string, PolicyChunk[]> = {};
    for (const chunk of policies) {
      if (!map[chunk.source_filename]) map[chunk.source_filename] = [];
      map[chunk.source_filename].push(chunk);
    }
    return map;
  }, [policies]);

  const [policyFilename, setPolicyFilename] = useState('');
  const [policyHeading, setPolicyHeading] = useState('');
  const [policyLang, setPolicyLang] = useState<LanguageCode>('en');
  const [policyContent, setPolicyContent] = useState('');

  useEffect(() => {
    if (config) setDraft(config);
  }, [config]);

  const flashNotice = (text: string) => {
    setFormError(null);
    setNotice(text);
    setTimeout(() => setNotice((curr) => (curr === text ? null : curr)), 2800);
  };

  const handleSaveBehavior = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setFormError(null);
    try {
      await onSaveConfig(draft);
      flashNotice('Agent behavior saved. New chats immediately use these settings.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save behavior settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await onSaveProduct(productDraft);
      flashNotice(`Saved ${productDraft.sku.trim().toUpperCase()} to live catalog.`);
      setProductDraft(EMPTY_PRODUCT);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectPolicy = (filename: string) => {
    const chunks = groupedPolicies[filename];
    if (!chunks || chunks.length === 0) return;
    setPolicyFilename(filename);
    setPolicyHeading(chunks[0].heading);
    setPolicyLang(chunks[0].doc_language);
    setPolicyContent(chunks.map((c) => c.content).join('\n\n'));
    setFormError(null);
  };

  const handleSubmitPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await onSavePolicy({
        source_filename: policyFilename,
        doc_language: policyLang,
        heading: policyHeading || policyFilename,
        content: policyContent,
      });
      flashNotice(`Replaced ${policyFilename.trim()} atomically in live knowledge base.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save policy document.');
    } finally {
      setSaving(false);
    }
  };

  const safetyRows = locked
    ? [
        {
          rule: 'Model alias routing',
          value: `${locked.model_aliases.chat} · ${locked.model_aliases.analysis} · ${locked.model_aliases.embedding}`,
          rationale:
            'Keeps Python free of hard-coded model IDs and guarantees embeddings never fail over across vector spaces.',
        },
        {
          rule: 'Embedding dimension',
          value: `${locked.embedding_dimensions}-dim (gemini-embedding-001)`,
          rationale:
            'Locked to match pgvector schema; changing requires full document re-ingestion.',
        },
        {
          rule: 'Order ID & phone regex',
          value: `${locked.order_id_pattern} · ${locked.bd_phone_pattern}`,
          rationale:
            'Rejects malformed IDs and requires full normalized Bangladesh mobile numbers before lookup.',
        },
        {
          rule: 'Per-user order lockout',
          value: locked.lockout_policy,
          rationale:
            'Prevents brute-force guessing even if a user rotates chat session IDs.',
        },
        {
          rule: 'Tenant-scoped memory',
          value: `Last ${locked.history_window} completed messages`,
          rationale:
            'Filters strictly by channel, user ID, and session ID so customers never see another thread.',
        },
        {
          rule: 'Claim-first idempotency',
          value: 'ON CONFLICT DO NOTHING · suppress duplicate alerts',
          rationale:
            'Stops retried webhook deliveries from double-billing tokens or spamming staff Telegram.',
        },
        {
          rule: 'Prompt-injection defense',
          value: 'Fixed bilingual refusal · skip Pass-2 · logged',
          rationale:
            'Blocks instruction-override attempts before reply generation while preventing alert spam.',
        },
        {
          rule: 'Verbatim source citations',
          value: 'Always emit Source: <filename>',
          rationale:
            'Every policy answer stays auditable back to an approved store document.',
        },
        {
          rule: 'Deterministic escalation',
          value: `${locked.escalation_trigger_count} coded triggers always active`,
          rationale:
            'Guarantees human handoff for timeouts, complaints, frustrated tone, missing facts, or failed verification.',
        },
        {
          rule: 'Public webhook channel lock',
          value: `ALLOW_CURL_CHANNEL=${String(locked.allow_curl_channel)}`,
          rationale:
            'Prevents public traffic from spoofing dev-only channels or bypassing Telegram identity.',
        },
      ]
    : [];

  return (
    <section id="control-section" className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-ink">
            Agent control panel
          </h1>
          <p className="text-sm md:text-base leading-relaxed text-ink-secondary mt-2">
            Customize brand voice, bilingual greetings, live product prices, and store policy files.
            Non-negotiable security and escalation rules remain locked per{' '}
            <span className="font-mono text-xs text-ink">AGENTS.md</span> so no setting can weaken
            customer safety.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onResetAll({ reset_catalog: true, reset_policies: true });
              setProductDraft(EMPTY_PRODUCT);
              setPolicyFilename('');
              setPolicyHeading('');
              setPolicyContent('');
              flashNotice('Restored default behavior, sample catalog, and default policy files.');
            } finally {
              setSaving(false);
            }
          }}
          className="self-start lg:self-auto inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-surface border border-border hover:border-border-strong rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset all defaults
        </button>
      </div>

      {/* Sub-navigation segmented tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface-muted rounded-lg">
        {([
          ['behavior', 'Behavior & Voice'],
          ['products', `Products (${products.length})`],
          ['policies', `Knowledge Docs (${Object.keys(groupedPolicies).length})`],
          ['safety', 'Locked Safety'],
        ] as Array<[ControlTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setFormError(null);
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-canvas text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className="px-4 py-3 bg-accent-soft border border-accent/30 rounded-lg text-xs font-medium text-accent"
        >
          {notice}
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-danger"
        >
          {formError}
        </div>
      )}

      {/* Tab 1: Behavior & Voice */}
      {tab === 'behavior' && draft && (
        <form
          onSubmit={handleSaveBehavior}
          className="bg-canvas border border-border rounded-xl p-6 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Store / brand name</span>
              <input
                type="text"
                maxLength={60}
                value={draft.store_name}
                onChange={(e) => setDraft({ ...draft, store_name: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Agent tone</span>
              <select
                value={draft.reply_tone}
                onChange={(e) => setDraft({ ...draft, reply_tone: e.target.value as ReplyTone })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly & warm</option>
                <option value="concise">Direct & concise</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Mixed-language steering</span>
              <select
                value={draft.language_mode}
                onChange={(e) =>
                  setDraft({ ...draft, language_mode: e.target.value as LanguageMode })
                }
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="auto">Auto (match customer)</option>
                <option value="bn_preferred">Prefer বাংলা on mixed</option>
                <option value="en_preferred">Prefer English on mixed</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Reply length</span>
              <select
                value={draft.reply_length}
                onChange={(e) =>
                  setDraft({ ...draft, reply_length: e.target.value as ReplyLength })
                }
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="short">Short (1–2 sentences)</option>
                <option value="balanced">Balanced (2–4 sentences)</option>
                <option value="detailed">Detailed (4–5 sentences)</option>
              </select>
            </label>
          </div>

          <div className="pt-4 border-t border-border">
            <label className="block max-w-md space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">Max policy chunks retrieved per query</span>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {draft.max_rag_chunks} chunks
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                value={draft.max_rag_chunks}
                onChange={(e) =>
                  setDraft({ ...draft, max_rag_chunks: Number(e.target.value) })
                }
                className="w-full accent-accent"
              />
              <span className="text-[11px] text-ink-muted block">
                Locked to 1–4 top chunks so answers stay focused and within our 20-second deadline.
              </span>
            </label>
          </div>

          <div className="pt-4 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-5">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Welcome message (English)</span>
              <textarea
                rows={3}
                maxLength={400}
                value={draft.greeting_en}
                onChange={(e) => setDraft({ ...draft, greeting_en: e.target.value })}
                className="w-full p-3 text-sm leading-relaxed bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Welcome message (বাংলা)</span>
              <textarea
                rows={3}
                maxLength={400}
                value={draft.greeting_bn}
                onChange={(e) => setDraft({ ...draft, greeting_bn: e.target.value })}
                className="w-full p-3 text-sm leading-relaxed bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Out-of-scope reply (English)</span>
              <textarea
                rows={2}
                maxLength={400}
                value={draft.out_of_scope_en}
                onChange={(e) => setDraft({ ...draft, out_of_scope_en: e.target.value })}
                className="w-full p-3 text-sm leading-relaxed bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Out-of-scope reply (বাংলা)</span>
              <textarea
                rows={2}
                maxLength={400}
                value={draft.out_of_scope_bn}
                onChange={(e) => setDraft({ ...draft, out_of_scope_bn: e.target.value })}
                className="w-full p-3 text-sm leading-relaxed bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Human handoff ETA (English)</span>
              <input
                type="text"
                maxLength={200}
                value={draft.handoff_eta_en}
                onChange={(e) => setDraft({ ...draft, handoff_eta_en: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-ink">Human handoff ETA (বাংলা)</span>
              <input
                type="text"
                maxLength={200}
                value={draft.handoff_eta_bn}
                onChange={(e) => setDraft({ ...draft, handoff_eta_bn: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Tip: Use <span className="font-mono text-ink">{'{{store_name}}'}</span> inside
              greetings to insert the brand name automatically.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onTestPrompt('Hello!')}
                className="px-4 py-2 text-xs font-medium text-ink bg-surface border border-border hover:border-border-strong rounded-lg transition-colors whitespace-nowrap"
              >
                Test greeting live
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save behavior'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tab 2: Live Products */}
      {tab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
          <form
            onSubmit={handleSubmitProduct}
            className="bg-canvas border border-border rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Add or update product</h2>
              <button
                type="button"
                onClick={() => setProductDraft(EMPTY_PRODUCT)}
                className="inline-flex items-center gap-1 text-xs text-ink-secondary hover:text-ink"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                New
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-ink-secondary">SKU (unique code)</span>
              <input
                type="text"
                required
                placeholder="PWR-20W-901"
                value={productDraft.sku}
                onChange={(e) => setProductDraft({ ...productDraft, sku: e.target.value })}
                className="w-full h-10 px-3 text-xs font-mono uppercase bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-ink-secondary">Name (English)</span>
              <input
                type="text"
                required
                placeholder="Fast Charger 20W"
                value={productDraft.name_en}
                onChange={(e) => setProductDraft({ ...productDraft, name_en: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-ink-secondary">Name (বাংলা)</span>
              <input
                type="text"
                placeholder="ফাস্ট চার্জার ২০ ওয়াট"
                value={productDraft.name_bn}
                onChange={(e) => setProductDraft({ ...productDraft, name_bn: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-ink-secondary">Price (BDT)</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={productDraft.price_bdt}
                  onChange={(e) =>
                    setProductDraft({ ...productDraft, price_bdt: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-ink-secondary">Stock qty</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={productDraft.stock_qty}
                  onChange={(e) =>
                    setProductDraft({ ...productDraft, stock_qty: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-ink-secondary">Category</span>
              <input
                type="text"
                value={productDraft.category}
                onChange={(e) => setProductDraft({ ...productDraft, category: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save product to live agent'}
            </button>
          </form>

          <div className="bg-canvas border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-semibold text-ink-secondary">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {products.map((item) => (
                  <tr key={item.sku} className="hover:bg-surface transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-ink-secondary whitespace-nowrap">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-ink">{item.name_en}</div>
                      <div className="text-xs text-ink-muted">{item.name_bn}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-ink">
                      {item.stock_qty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-medium text-ink whitespace-nowrap">
                      ৳ {item.price_bdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => setProductDraft({ ...item })}
                        className="text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onTestPrompt(`What is the price and stock for ${item.name_en} (${item.sku})?`)
                        }
                        className="text-xs text-ink-secondary hover:text-ink"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.sku}`}
                        onClick={() => void onDeleteProduct(item.sku)}
                        className="inline-flex align-middle text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Live Policy Knowledge Docs */}
      {tab === 'policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
          <div className="bg-canvas border border-border rounded-xl divide-y divide-border overflow-hidden">
            <div className="px-4 py-3 bg-surface flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Policy files</span>
              <button
                type="button"
                onClick={() => {
                  setPolicyFilename('');
                  setPolicyHeading('');
                  setPolicyLang('en');
                  setPolicyContent('');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                New doc
              </button>
            </div>
            {Object.entries(groupedPolicies).map(([filename, chunks]) => (
              <div
                key={filename}
                className={`px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                  policyFilename === filename ? 'bg-accent-soft' : 'hover:bg-surface'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectPolicy(filename)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="font-mono text-xs font-medium text-ink truncate">{filename}</div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {chunks[0].doc_language} · {chunks.length} chunks
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${filename}`}
                  onClick={async () => {
                    await onDeletePolicy(filename);
                    if (policyFilename === filename) {
                      setPolicyFilename('');
                      setPolicyHeading('');
                      setPolicyContent('');
                    }
                    flashNotice(`Removed ${filename}.`);
                  }}
                  className="text-ink-muted hover:text-danger p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSubmitPolicy}
            className="bg-canvas border border-border rounded-xl p-6 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_160px] gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink">
                  Source filename (.md or .txt only)
                </span>
                <input
                  type="text"
                  required
                  placeholder="eid_offer.md"
                  value={policyFilename}
                  onChange={(e) => setPolicyFilename(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink">Document language</span>
                <select
                  value={policyLang}
                  onChange={(e) => setPolicyLang(e.target.value as LanguageCode)}
                  className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <option value="en">English (en)</option>
                  <option value="bn">বাংলা (bn)</option>
                  <option value="mixed">Mixed (mixed)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink">Section heading</span>
              <input
                type="text"
                placeholder="Eid delivery & discount rules"
                value={policyHeading}
                onChange={(e) => setPolicyHeading(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink">
                Document content (separate paragraphs with blank lines to auto-chunk)
              </span>
              <textarea
                rows={7}
                required
                placeholder="Orders placed before 2 PM ship the same day inside Dhaka. Free delivery applies on orders above ৳5,000."
                value={policyContent}
                onChange={(e) => setPolicyContent(e.target.value)}
                className="w-full p-3 text-sm leading-relaxed bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-ink-muted">
                Per-file atomic replace mirrors production ingestion rules; path traversal is
                rejected.
              </span>
              <div className="flex items-center gap-2.5">
                {policyFilename && (
                  <button
                    type="button"
                    onClick={() =>
                      onTestPrompt(`What does ${policyFilename} say about our policy?`)
                    }
                    className="px-4 py-2 text-xs font-medium text-ink bg-surface border border-border hover:border-border-strong rounded-lg transition-colors whitespace-nowrap"
                  >
                    Test in Live Demo
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save policy file'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Tab 4: Locked Safety Rules (Read-Only AGENTS.md) */}
      {tab === 'safety' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <Lock className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
            <span>
              These boundaries are enforced directly in server code and cannot be toggled off from
              the store dashboard.
            </span>
          </div>

          <div className="bg-canvas border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-semibold text-ink-secondary">
                  <th className="py-3 px-5 w-1/4">Locked rule</th>
                  <th className="py-3 px-5 w-1/3">Enforced contract</th>
                  <th className="py-3 px-5">Why it stays locked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {safetyRows.map((row) => (
                  <tr key={row.rule}>
                    <td className="py-3.5 px-5 font-medium text-ink align-top">{row.rule}</td>
                    <td className="py-3.5 px-5 font-mono text-xs text-ink align-top">
                      {row.value}
                    </td>
                    <td className="py-3.5 px-5 text-ink-secondary align-top leading-relaxed">
                      {row.rationale}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
