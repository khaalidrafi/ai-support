import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ChatLogEntry, ProofCheckResult } from '../types';

interface ClientBriefSectionProps {
  logs: ChatLogEntry[];
  proofResults: Record<string, ProofCheckResult>;
  onOpenProofSuite: () => void;
  onOpenSummary: () => void;
}

const COMPARISON_ROWS: Array<{
  area: string;
  generic: string;
  engineered: string;
}> = [
  {
    area: 'Pricing & policy accuracy',
    generic: 'Guesses missing prices or invents old return rules.',
    engineered: 'Reads approved store data only and cites exact Source filenames; escalates missing facts.',
  },
  {
    area: 'Customer order privacy',
    generic: 'Shares order details with anyone who guesses an order ID.',
    engineered: 'Requires full normalized phone + account ownership match, with 2-attempt user lockout.',
  },
  {
    area: 'Prompt-injection safety',
    generic: 'Can be tricked into revealing prompts or promising refunds.',
    engineered: 'Screens instructions before generation and returns a fixed, logged non-leaking refusal.',
  },
  {
    area: 'Duplicate webhook retries',
    generic: 'Replies twice, double-spends tokens, and spams staff alerts.',
    engineered: 'Claims message IDs atomically and suppresses duplicate staff notifications.',
  },
  {
    area: 'Bangla & English support',
    generic: 'Splits Bangla vowel marks or switches language unpredictably.',
    engineered: 'Unicode Bangla-safe matching with natural replies in English, বাংলা, or mixed queries.',
  },
  {
    area: 'Escalation & outages',
    generic: 'Traps angry customers or silently crashes on API timeouts.',
    engineered: '6 coded escalation triggers plus structured fallback alerts straight to staff Telegram.',
  },
];

const DELIVERY_PHASES = [
  {
    phase: '01. Core backend & database',
    status: 'Blueprint & schema locked',
    detail:
      'Deploy FastAPI with PostgreSQL 16 + pgvector, strict parameterized SQL, order lockout table, and idempotent message logs.',
  },
  {
    phase: '02. Bilingual knowledge base',
    status: 'Demo grounded on sample docs',
    detail:
      'Ingest your real catalog CSV, Markdown policies, and Bangla FAQs using transactional 768-dim embeddings with zero partial updates.',
  },
  {
    phase: '03. Channels & staff handoff',
    status: 'Alert contract ready',
    detail:
      'Wire live Telegram/WhatsApp webhooks through n8n with khaalidrafi/modelfisher + GoModel failover routing, error branches, and instant human escalation alerts.',
  },
  {
    phase: '04. Security audit & handover',
    status: 'Live Proof Suite ready',
    detail:
      'Deliver independent pytest security/escalation suites, curl smoke tests, Docker deployment docs, and source-code ownership.',
  },
];

export function ClientBriefSection({
  logs,
  proofResults,
  onOpenProofSuite,
  onOpenSummary,
}: ClientBriefSectionProps) {
  const [currency, setCurrency] = useState<'BDT' | 'USD'>('BDT');
  const [monthlyTickets, setMonthlyTickets] = useState(2500);
  const [minutesPerTicket, setMinutesPerTicket] = useState(5);
  const [automationPct, setAutomationPct] = useState(65);
  const [hourlyRate, setHourlyRate] = useState(220);

  const handleSwitchCurrency = (next: 'BDT' | 'USD') => {
    if (next === currency) return;
    setCurrency(next);
    setHourlyRate(next === 'USD' ? 8 : 220);
  };

  // Real session stats calculated exclusively from actual API responses in this browser session
  const assistantTurns = useMemo(() => logs.filter((row) => row.role === 'assistant'), [logs]);
  const autoResolved = useMemo(
    () =>
      assistantTurns.filter((row) => !row.escalated_to_human && !row.injection_suspected).length,
    [assistantTurns],
  );
  const escalatedCount = useMemo(
    () => assistantTurns.filter((row) => row.escalated_to_human).length,
    [assistantTurns],
  );
  const blockedCount = useMemo(
    () => assistantTurns.filter((row) => row.injection_suspected).length,
    [assistantTurns],
  );
  const avgLatency = useMemo(() => {
    const measured = assistantTurns
      .map((row) => row.latency_ms)
      .filter((val): val is number => typeof val === 'number');
    if (measured.length === 0) return null;
    return Math.round(measured.reduce((a, b) => a + b, 0) / measured.length);
  }, [assistantTurns]);

  const proofPassed = useMemo(
    () => Object.values(proofResults).filter((r) => r.status === 'passed').length,
    [proofResults],
  );
  const proofRan = useMemo(
    () =>
      Object.values(proofResults).filter((r) => r.status !== 'idle' && r.status !== 'running')
        .length,
    [proofResults],
  );

  // Illustrative savings math from user-controlled sliders
  const automatedTickets = Math.round((monthlyTickets * automationPct) / 100);
  const hoursSaved = Math.round((automatedTickets * minutesPerTicket) / 60);
  const monthlySavings = Math.round(hoursSaved * hourlyRate);
  const formattedRate = currency === 'BDT' ? `৳ ${hourlyRate}` : `$${hourlyRate}`;
  const formattedSavings =
    currency === 'BDT'
      ? `৳ ${monthlySavings.toLocaleString('en-US')}`
      : `$${monthlySavings.toLocaleString('en-US')}`;

  return (
    <div className="mt-16 pt-12 border-t border-border space-y-16">
      {/* Live session telemetry — strictly actual measured values */}
      <section id="session-snapshot-section" aria-labelledby="session-snapshot-heading" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2
              id="session-snapshot-heading"
              className="text-xl font-semibold tracking-tight text-ink"
            >
              Measured results from your session
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              Live counts captured strictly from the messages and checks you run right now.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenProofSuite}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover whitespace-nowrap shrink-0"
          >
            Open Proof Suite
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-5 py-5 border-y border-border">
          <div>
            <dt className="text-xs text-ink-muted">Replies tested</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-ink mt-1">
              {assistantTurns.length > 0 ? assistantTurns.length : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Auto-resolved</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-ok mt-1">
              {assistantTurns.length > 0 ? autoResolved : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Escalated cleanly</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-warn mt-1">
              {assistantTurns.length > 0 ? escalatedCount : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Probes blocked</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-danger mt-1">
              {assistantTurns.length > 0 ? blockedCount : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Avg response time</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-ink mt-1">
              {avgLatency !== null ? `${avgLatency} ms` : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Proof checks passed</dt>
            <dd className="text-2xl font-semibold font-mono tabular-nums text-ink mt-1">
              {proofRan > 0 ? `${proofPassed} / ${proofRan}` : '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Generic wrapper vs engineered AI Support */}
      <section id="comparison-section" aria-labelledby="comparison-heading" className="space-y-5">
        <div className="max-w-2xl">
          <h2 id="comparison-heading" className="text-2xl font-semibold tracking-tight text-ink">
            Why stores hire engineers instead of installing a basic chatbot
          </h2>
          <p className="text-sm text-ink-secondary mt-1.5 leading-relaxed">
            Anyone can connect a prompt to a chat widget. Every safeguard below is enforced in
            server code so your pricing, customer data, and brand reputation stay protected.
          </p>
        </div>

        <div className="bg-canvas border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface text-xs font-semibold text-ink-secondary">
                <th className="py-3.5 px-5 w-1/4">Requirement</th>
                <th className="py-3.5 px-5 w-1/3">Generic AI widget</th>
                <th className="py-3.5 px-5">AI Support architecture</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.area}>
                  <td className="py-4 px-5 font-medium text-ink align-top">{row.area}</td>
                  <td className="py-4 px-5 text-ink-muted align-top leading-relaxed">
                    {row.generic}
                  </td>
                  <td className="py-4 px-5 text-ink align-top leading-relaxed">{row.engineered}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive ROI estimator */}
      <section
        id="roi-section"
        aria-labelledby="roi-heading"
        className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-8 items-start"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-xl">
              <h2 id="roi-heading" className="text-2xl font-semibold tracking-tight text-ink">
                Estimate monthly support workload saved
              </h2>
              <p className="text-sm text-ink-secondary mt-1.5">
                Adjust the sliders to match your store’s real ticket volume and team cost.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-surface-muted rounded-lg self-start">
              {(['BDT', 'USD'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => handleSwitchCurrency(unit)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    currency === unit
                      ? 'bg-canvas text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-5">
            <label className="block space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">Monthly customer inquiries</span>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {monthlyTickets.toLocaleString('en-US')}
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={15000}
                step={250}
                value={monthlyTickets}
                onChange={(e) => setMonthlyTickets(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>

            <label className="block space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">Average staff time per inquiry</span>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {minutesPerTicket} min
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={15}
                step={1}
                value={minutesPerTicket}
                onChange={(e) => setMinutesPerTicket(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>

            <label className="block space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">Share handled without escalation</span>
                <span className="font-mono tabular-nums text-ink-secondary">{automationPct}%</span>
              </div>
              <input
                type="range"
                min={30}
                max={85}
                step={5}
                value={automationPct}
                onChange={(e) => setAutomationPct(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>

            <label className="block space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">Support agent hourly cost</span>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {formattedRate} / hr
                </span>
              </div>
              <input
                type="range"
                min={currency === 'BDT' ? 100 : 3}
                max={currency === 'BDT' ? 1000 : 40}
                step={currency === 'BDT' ? 20 : 1}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>
          </div>
        </div>

        <div className="bg-surface border border-border rounded-xl p-6 space-y-5">
          <div>
            <div className="text-xs text-ink-muted">Illustrative monthly labor saved</div>
            <div className="text-4xl font-semibold font-mono tabular-nums tracking-tight text-ink mt-1.5">
              {formattedSavings}
            </div>
            <p className="text-xs text-ink-muted mt-1">
              Calculated directly from your sliders; excludes optional AI API hosting costs.
            </p>
          </div>

          <dl className="divide-y divide-border text-sm border-t border-border">
            <div className="py-3 flex items-center justify-between">
              <dt className="text-ink-secondary text-xs">Auto-resolved tickets</dt>
              <dd className="font-mono text-xs tabular-nums font-semibold text-ink">
                {automatedTickets.toLocaleString('en-US')} / mo
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-ink-secondary text-xs">Staff hours returned</dt>
              <dd className="font-mono text-xs tabular-nums font-semibold text-ink">
                {hoursSaved.toLocaleString('en-US')} hrs / mo
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-ink-secondary text-xs">Human-reviewed tickets</dt>
              <dd className="font-mono text-xs tabular-nums font-semibold text-ink">
                {(monthlyTickets - automatedTickets).toLocaleString('en-US')} / mo
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={onOpenSummary}
            className="w-full px-4 py-2.5 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Generate client summary
          </button>
        </div>
      </section>

      {/* Transparent delivery roadmap */}
      <section id="roadmap-section" aria-labelledby="roadmap-heading" className="space-y-6">
        <div className="max-w-2xl">
          <h2 id="roadmap-heading" className="text-2xl font-semibold tracking-tight text-ink">
            What ships in your production build
          </h2>
          <p className="text-sm text-ink-secondary mt-1.5 leading-relaxed">
            This interactive demo runs in memory to prove the conversation brain and safety rules.
            Here is the exact four-step delivery scope for your live store deployment.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {DELIVERY_PHASES.map((step) => (
            <article
              key={step.phase}
              className="bg-canvas border border-border rounded-xl p-5 flex flex-col gap-2"
            >
              <h3 className="text-sm font-semibold text-ink">{step.phase}</h3>
              <p className="text-xs font-medium text-accent">{step.status}</p>
              <p className="text-sm leading-relaxed text-ink-secondary mt-1">{step.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
