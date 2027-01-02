import {
  ArrowRight,
  ArrowUpDown,
  Compass,
  Eraser,
  FileText,
  FlaskConical,
  Layers,
  MessageSquare,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { ChatLogEntry, WebMcpActivityEntry } from '../types';
import { SUPPORT_SCENARIOS, WEBMCP_SCENARIOS } from './scenarios';

interface DemoStageProps {
  logs: ChatLogEntry[];
  toolActivity: WebMcpActivityEntry[];
  loading: boolean;
  onOpenBubble: () => void;
  onRunPrompt: (message: string) => void;
}

const TOOL_ICON_MAP = {
  show_product: Layers,
  highlight_section: Compass,
  navigate_to: ArrowRight,
  prefill_demo_query: FileText,
  filter_playground_category: SlidersHorizontal,
  search_playground_catalog: Search,
  set_playground_sort: ArrowUpDown,
  compare_playground_products: Scale,
  open_playground_checkout: ShoppingBag,
  reset_playground_filters: Eraser,
  add_to_playground_cart: ShoppingBag,
  remove_from_playground_cart: Trash2,
  clear_playground_cart: Trash2,
  apply_playground_promo: Tag,
  fill_playground_checkout: FileText,
  update_demo_preferences: Sparkles,
  run_proof_check: FlaskConical,
};

export function DemoStage({
  logs,
  toolActivity,
  loading,
  onOpenBubble,
  onRunPrompt,
}: DemoStageProps) {
  const userTurns = logs.filter((entry) => entry.role === 'user').length;
  const lastAssistant = [...logs].reverse().find((entry) => entry.role === 'assistant');

  return (
    <section
      id="chat-workspace"
      aria-label="Interactive WebMCP and support scenarios"
      className="bg-canvas border border-border rounded-xl overflow-hidden flex flex-col"
    >
      {/* Header strip */}
      <div className="px-6 py-4 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">
            Interactive command deck
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Every prompt opens the persistent agent bubble and runs live against the backend.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenBubble}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1120] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
          {userTurns > 0 ? `Open Thread (${logs.length})` : 'Open Agent Bubble'}
        </button>
      </div>

      <div className="p-6 space-y-7">
        {/* WebMCP UI tool scenarios */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Wrench className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>WebMCP UI actions (agent stays open across tabs)</span>
            </div>
            <span className="text-[11px] font-mono text-ink-muted">read-only · allowlisted</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {WEBMCP_SCENARIOS.map((item) => {
              const Icon = TOOL_ICON_MAP[item.tool];
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => onRunPrompt(item.message)}
                  className="group text-left p-4 bg-surface hover:bg-accent-soft border border-border hover:border-accent rounded-xl transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink group-hover:text-accent transition-colors">
                      {item.label}
                    </span>
                    <Icon
                      className="w-4 h-4 text-ink-muted group-hover:text-accent transition-colors shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary mt-1.5">
                    {item.description}
                  </p>
                  <p className="text-[11px] font-mono text-ink-muted mt-2.5 truncate">
                    {item.tool}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Core support & guardrail scenarios */}
        <div className="space-y-3 pt-5 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <ShieldCheck className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>Support & guardrail checks</span>
            </div>
            <span className="text-[11px] text-ink-muted">English · বাংলা · Security</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SUPPORT_SCENARIOS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={loading}
                onClick={() => onRunPrompt(item.message)}
                className="text-left px-3.5 py-3 bg-canvas border border-border hover:border-border-strong hover:bg-surface rounded-lg transition-colors flex items-center justify-between gap-3 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink truncate">{item.label}</div>
                  <div className="text-[11px] text-ink-muted truncate mt-0.5">
                    {item.description}
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {/* Latest thread snapshot */}
        <div className="pt-5 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <div className="font-medium text-ink">
              {lastAssistant
                ? `Latest reply (${lastAssistant.language ?? 'en'}${lastAssistant.latency_ms !== null ? ` · ${lastAssistant.latency_ms} ms` : ''}${toolActivity.length > 0 ? ` · ${toolActivity.length} UI actions` : ''})`
                : 'Ready for a live conversation'}
            </div>
            <p className="text-ink-secondary truncate mt-0.5">
              {lastAssistant
                ? lastAssistant.message_text
                : 'Select any scenario above or open the floating bubble to type your own query.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBubble}
            className="text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            View in bubble
          </button>
        </div>
      </div>
    </section>
  );
}
