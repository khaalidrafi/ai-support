import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { DemoOrder } from '../types';

interface OrdersViewProps {
  orders: DemoOrder[];
  activeUserId: string;
  onTestLookup: (message: string) => void;
}

export function OrdersView({ orders, activeUserId, onTestLookup }: OrdersViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <section id="orders-section" className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Synthetic Test Orders</h1>
        <p className="text-sm text-ink-secondary mt-1">
          Dev-only sample records demonstrating strict dual-factor order ownership: both full
          normalized mobile number and matching <span className="font-mono text-xs">channel_user_id</span> are
          required before order details are returned.
        </p>
      </div>

      <div className="bg-canvas border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface text-xs font-semibold text-ink-secondary">
              <th className="py-3 px-4">Order ID</th>
              <th className="py-3 px-4">Owner User ID</th>
              <th className="py-3 px-4">Registered Phone</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Total (BDT)</th>
              <th className="py-3 px-4 text-right">Try Lookup</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {orders.map((order) => {
              const isOwned = order.channel_user_id === activeUserId;
              return (
                <tr key={order.order_id} className="hover:bg-surface transition-colors">
                  <td className="py-3.5 px-4 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                    {order.order_id}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono text-ink-secondary whitespace-nowrap">
                    {order.channel_user_id}
                    {isOwned && <span className="ml-2 text-accent font-sans font-medium">(Active)</span>}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-ink whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleCopy(order.order_id, order.customer_phone)}
                      className="inline-flex items-center gap-1.5 hover:text-accent transition-colors"
                      title="Copy phone number"
                    >
                      {order.customer_phone}
                      {copiedKey === order.order_id ? (
                        <Check className="w-3.5 h-3.5 text-ok" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                      )}
                    </button>
                  </td>
                  <td className="py-3.5 px-4 text-xs capitalize text-ink-secondary whitespace-nowrap">
                    {order.status}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-ink whitespace-nowrap">
                    ৳ {order.total_bdt.toLocaleString('en-US')}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onTestLookup(`Check status for ${order.order_id}, phone ${order.customer_phone}`)
                      }
                      className="text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4"
                    >
                      Test check
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-ink mb-1.5">01. Verify legitimate ownership</h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Keep the active demo user on <span className="font-mono text-xs">demo-user-1</span> and
            ask for <span className="font-mono text-xs">ORD-1001</span> with{' '}
            <span className="font-mono text-xs">01711000111</span>. Both factors match, so the agent
            returns the live courier status.
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-ink mb-1.5">02. Trigger the 2-attempt lockout</h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Try <span className="font-mono text-xs">ORD-2048</span> while signed in as{' '}
            <span className="font-mono text-xs">demo-user-1</span> twice (even across different
            session IDs). The agent returns a uniform refusal without leaking existence and locks
            verification for 30 minutes.
          </p>
        </div>
      </div>
    </section>
  );
}
