import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { ProductItem } from '../types';
import {
  buildPlaygroundCatalog,
  PLAYGROUND_CATEGORIES,
  PLAYGROUND_PROMO_CODES,
  type DeliveryZone,
  type PlaygroundCategory,
  type PlaygroundProduct,
  type PlaygroundSort,
} from './mockStoreData';

export interface PlaygroundCartItem {
  sku: string;
  qty: number;
}

export interface PlaygroundCheckoutDraft {
  customerName: string;
  phone: string;
  address: string;
  paymentMethod: 'COD' | 'bKash' | 'Card';
}

export interface PlaygroundStateProps {
  baseProducts: ProductItem[];
  category: PlaygroundCategory;
  searchQuery: string;
  sort: PlaygroundSort;
  compareSkus: string[];
  deliveryZone: DeliveryZone;
  cart: PlaygroundCartItem[];
  appliedPromo: string | null;
  checkoutDraft: PlaygroundCheckoutDraft;
  loading: boolean;
  onCategoryChange: (cat: PlaygroundCategory) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: PlaygroundSort) => void;
  onCompareChange: (skus: string[]) => void;
  onDeliveryZoneChange: (zone: DeliveryZone) => void;
  onCartChange: (cart: PlaygroundCartItem[]) => void;
  onAppliedPromoChange: (code: string | null) => void;
  onCheckoutDraftChange: (draft: PlaygroundCheckoutDraft) => void;
  onAskAgent: (prompt: string) => void;
  onShowProduct: (product: ProductItem) => void;
}

const PLAYGROUND_WEBMCP_EXAMPLES = [
  {
    label: 'Filter Power',
    prompt: 'Filter the playground to Power products.',
  },
  {
    label: 'Search Fast Charge',
    prompt: 'Search the playground for charging.',
  },
  {
    label: 'Sort Low → High',
    prompt: 'Sort playground products by price low to high.',
  },
  {
    label: 'Compare (Chat)',
    prompt: 'Compare SoundPeak Wireless Earbuds and AeroQuiet ANC Over-Ear Headphones directly from your catalog data.',
  },
  {
    label: 'Compare (UI)',
    prompt: 'Show SoundPeak Wireless Earbuds and VoltCore 20000mAh Power Bank side by side in the Playground compare UI.',
  },
  {
    label: 'Open Checkout',
    prompt: 'Open the mock checkout in the playground for outside Dhaka.',
  },
];

export function PlaygroundView({
  baseProducts,
  category,
  searchQuery,
  sort,
  compareSkus,
  deliveryZone,
  cart,
  appliedPromo,
  checkoutDraft,
  loading,
  onCategoryChange,
  onSearchChange,
  onSortChange,
  onCompareChange,
  onDeliveryZoneChange,
  onCartChange,
  onAppliedPromoChange,
  onCheckoutDraftChange,
  onAskAgent,
  onShowProduct,
}: PlaygroundStateProps) {
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [mockOrderId, setMockOrderId] = useState<string | null>(null);

  const allProducts = useMemo(() => buildPlaygroundCatalog(baseProducts), [baseProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allProducts.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name_en.toLowerCase().includes(q) ||
        item.name_bn.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description_en.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sort === 'price_asc') sorted.sort((a, b) => a.price_bdt - b.price_bdt);
    else if (sort === 'price_desc') sorted.sort((a, b) => b.price_bdt - a.price_bdt);
    else if (sort === 'stock_desc') sorted.sort((a, b) => b.stock_qty - a.stock_qty);
    return sorted;
  }, [allProducts, category, searchQuery, sort]);

  const comparedProducts = useMemo(
    () =>
      compareSkus
        .map((sku) => allProducts.find((item) => item.sku.toUpperCase() === sku.toUpperCase()))
        .filter((item): item is PlaygroundProduct => Boolean(item)),
    [allProducts, compareSkus],
  );

  const cartLines = useMemo(
    () =>
      cart
        .map((entry) => {
          const product = allProducts.find((p) => p.sku === entry.sku);
          return product ? { product, qty: entry.qty } : null;
        })
        .filter((x): x is { product: PlaygroundProduct; qty: number } => x !== null),
    [allProducts, cart],
  );

  const subtotal = cartLines.reduce((sum, line) => sum + line.product.price_bdt * line.qty, 0);
  const promoMeta = appliedPromo ? PLAYGROUND_PROMO_CODES[appliedPromo] : null;
  const discount = promoMeta?.pctOff ? Math.round((subtotal * promoMeta.pctOff) / 100) : 0;
  const baseDeliveryFee = deliveryZone === 'dhaka' ? 60 : 120;
  const deliveryFee = cartLines.length === 0 || promoMeta?.freeShip ? 0 : baseDeliveryFee;
  const total = Math.max(0, subtotal - discount + deliveryFee);

  const addToCart = (sku: string) => {
    setMockOrderId(null);
    const existing = cart.find((c) => c.sku === sku);
    if (existing) {
      onCartChange(cart.map((c) => (c.sku === sku ? { ...c, qty: Math.min(9, c.qty + 1) } : c)));
    } else {
      onCartChange([...cart, { sku, qty: 1 }]);
    }
  };

  const updateQty = (sku: string, delta: number) => {
    setMockOrderId(null);
    onCartChange(
      cart
        .map((c) => (c.sku === sku ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0),
    );
  };

  const toggleCompare = (sku: string) => {
    if (compareSkus.includes(sku)) {
      onCompareChange(compareSkus.filter((item) => item !== sku));
    } else {
      onCompareChange([...compareSkus, sku].slice(-2));
    }
  };

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (!PLAYGROUND_PROMO_CODES[code]) {
      setPromoError('Try DHAKA10 or FREESHIP');
      return;
    }
    setPromoError(null);
    onAppliedPromoChange(code);
  };

  const handlePlaceMockOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) return;
    const suffix = Math.floor(4000 + Math.random() * 5000);
    setMockOrderId(`MOCK-ORD-${suffix}`);
  };

  return (
    <div className="space-y-8">
      {/* Strippable sandbox notice + heading */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-border">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-medium text-accent">
            Playground · Isolated mock storefront (src/playground/)
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-ink">
            Test the AI agent like a real e-commerce store
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Browse categories, compare specs, add items to a mock bag, and try checkout while the
            persistent agent bubble drives this page via read-only WebMCP tools. Remove{' '}
            <code className="font-mono text-xs text-ink">src/playground/</code> anytime when
            packaging a standalone client control panel.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onCategoryChange('All');
            onSearchChange('');
            onSortChange('featured');
            onCompareChange([]);
          }}
          className="self-start lg:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink-secondary bg-surface hover:text-ink border border-border rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset filters
        </button>
      </section>

      {/* One-click WebMCP storefront tests */}
      <section className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary pr-1">
          <Wrench className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          Try via Agent Bubble:
        </span>
        {PLAYGROUND_WEBMCP_EXAMPLES.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={loading}
            onClick={() => onAskAgent(item.prompt)}
            className="px-3 py-1.5 text-xs font-medium text-accent bg-accent-soft border border-border hover:border-accent rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {item.label}
          </button>
        ))}
      </section>

      {/* Side-by-side comparison tray (driven by compare_playground_products) */}
      {comparedProducts.length > 0 && (
        <section
          id="playground-compare-section"
          aria-label="Product comparison"
          className="bg-surface border border-border rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">Side-by-side comparison</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Controlled manually or by the agent&apos;s <code className="font-mono">compare_playground_products</code> tool.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {comparedProducts.length === 2 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    onAskAgent(
                      `Compare ${comparedProducts[0].name_en} (${comparedProducts[0].sku}) and ${comparedProducts[1].name_en} (${comparedProducts[1].sku}) directly from your catalog data, including price, stock, and warranty.`,
                    )
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-accent bg-accent-soft border border-border hover:border-accent rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  Explain in chat
                </button>
              )}
              <button
                type="button"
                onClick={() => onCompareChange([])}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition-colors"
                aria-label="Clear comparison"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {comparedProducts.map((item) => (
              <div
                key={item.sku}
                className="bg-canvas border border-border rounded-lg p-4 flex items-start gap-4"
              >
                <img
                  src={item.image}
                  alt={item.name_en}
                  className="w-20 h-16 object-cover rounded-md shrink-0 bg-surface-muted"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] font-mono text-ink-muted">
                    {item.sku} · {item.category}
                  </div>
                  <div className="text-sm font-semibold text-ink truncate">{item.name_en}</div>
                  <div className="text-xs text-ink-secondary">
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      ৳ {item.price_bdt.toLocaleString('en-US')}
                    </span>
                    {' · '}
                    <span className="font-mono tabular-nums">{item.stock_qty} in stock</span>
                    {' · '}
                    {item.warranty_label}
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed pt-1">
                    {item.description_en}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main split: Storefront catalog + Mock Cart/Checkout */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_370px] gap-6 items-start">
        <section id="playground-catalog-section" className="space-y-5">
          {/* Category + Search + Sort toolbar */}
          <div className="bg-surface border border-border rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by category">
              {PLAYGROUND_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onCategoryChange(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-[#0b1120] text-white'
                      : 'bg-canvas text-ink-secondary border border-border hover:text-ink hover:border-border-strong'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <label className="relative flex-1">
                <span className="sr-only">Search mock catalog</span>
                <Search
                  className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search SKU, English or বাংলা name, feature..."
                  className="w-full h-10 pl-9 pr-3 text-sm bg-canvas border border-border rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>

              <label className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-ink-secondary whitespace-nowrap">Sort</span>
                <select
                  value={sort}
                  onChange={(e) => onSortChange(e.target.value as PlaygroundSort)}
                  className="h-10 px-3 text-xs font-medium bg-canvas border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <option value="featured">Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="stock_desc">Most in stock</option>
                </select>
              </label>
            </div>
          </div>

          {/* Product grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-surface border border-border rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-ink">No matching mock products</p>
              <p className="text-xs text-ink-secondary">
                Try clearing your search or switching back to All categories.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((item) => {
                const isCompared = compareSkus.includes(item.sku);
                return (
                  <article
                    key={item.sku}
                    className="bg-canvas border border-border rounded-xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onShowProduct(item)}
                      className="block aspect-[4/3] w-full overflow-hidden bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                    >
                      <img
                        src={item.image}
                        alt={item.name_en}
                        className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                      />
                    </button>

                    <div className="p-4 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="truncate">
                          {item.category} · {item.sku}
                        </span>
                        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                          {item.stock_qty} left
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-ink leading-snug">
                          {item.name_en}
                        </h3>
                        <p className="text-xs text-ink-muted truncate mt-0.5">{item.name_bn}</p>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <span className="text-base font-semibold font-mono tabular-nums text-ink">
                          ৳ {item.price_bdt.toLocaleString('en-US')}
                        </span>
                        <span className="text-[11px] text-ink-secondary">{item.warranty_label}</span>
                      </div>

                      <div className="mt-auto pt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addToCart(item.sku)}
                          className="flex-1 h-9 px-3 text-xs font-medium text-white bg-[#0b1120] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Add to bag
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAskAgent(
                              `Tell me the price, stock, and warranty for ${item.name_en} (${item.sku}).`,
                            )
                          }
                          className="h-9 px-3 text-xs font-medium text-accent bg-accent-soft border border-border hover:border-accent rounded-lg transition-colors whitespace-nowrap"
                        >
                          Ask AI
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleCompare(item.sku)}
                        className="text-[11px] font-medium text-ink-secondary hover:text-ink underline underline-offset-4 self-start"
                      >
                        {isCompared ? 'Remove from compare' : 'Compare item'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Mock Bag & Checkout Sidebar */}
        <aside
          id="playground-checkout-section"
          aria-label="Mock shopping bag and checkout"
          className="bg-canvas border border-border rounded-xl overflow-hidden xl:sticky xl:top-20"
        >
          <div className="px-5 py-4 bg-surface border-b border-border flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink">Mock Checkout</h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {cartLines.reduce((n, l) => n + l.qty, 0)} items
            </span>
          </div>

          <div className="p-5 space-y-5">
            {cartLines.length === 0 ? (
              <div className="py-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-ink">Your mock bag is empty</p>
                <p className="text-xs text-ink-secondary">
                  Add any item from the storefront to test delivery fees, promo codes, and checkout.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {cartLines.map(({ product, qty }) => (
                  <li key={product.sku} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink truncate">
                        {product.name_en}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-ink-muted mt-0.5">
                        ৳ {product.price_bdt.toLocaleString('en-US')} × {qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${product.name_en}`}
                        onClick={() => updateQty(product.sku, -1)}
                        className="w-7 h-7 inline-flex items-center justify-center rounded border border-border text-ink-secondary hover:text-ink"
                      >
                        <Minus className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <span className="w-5 text-center font-mono text-xs tabular-nums text-ink">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${product.name_en}`}
                        onClick={() => updateQty(product.sku, 1)}
                        className="w-7 h-7 inline-flex items-center justify-center rounded border border-border text-ink-secondary hover:text-ink"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${product.name_en}`}
                        onClick={() => updateQty(product.sku, -qty)}
                        className="w-7 h-7 inline-flex items-center justify-center rounded text-ink-muted hover:text-danger ml-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Delivery zone selector synced to delivery_bn.txt rules */}
            <div className="space-y-2 pt-3 border-t border-border">
              <div className="text-xs font-medium text-ink">Delivery zone</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-muted rounded-lg">
                <button
                  type="button"
                  onClick={() => onDeliveryZoneChange('dhaka')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    deliveryZone === 'dhaka'
                      ? 'bg-canvas text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Dhaka · ৳60
                </button>
                <button
                  type="button"
                  onClick={() => onDeliveryZoneChange('outside_dhaka')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    deliveryZone === 'outside_dhaka'
                      ? 'bg-canvas text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Outside · ৳120
                </button>
              </div>
            </div>

            {/* Promo code */}
            <form onSubmit={handleApplyPromo} className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(e.target.value);
                    setPromoError(null);
                  }}
                  placeholder="Promo: DHAKA10 or FREESHIP"
                  className="flex-1 h-9 px-3 text-xs bg-surface border border-border rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <button
                  type="submit"
                  className="h-9 px-3 text-xs font-medium text-ink bg-surface border border-border hover:border-border-strong rounded-lg whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
              {promoError && <p className="text-[11px] text-danger">{promoError}</p>}
              {appliedPromo && promoMeta && (
                <p className="text-[11px] text-ok">
                  Applied {appliedPromo} — {promoMeta.label}
                </p>
              )}
            </form>

            {/* Totals */}
            <dl className="space-y-2 text-xs pt-3 border-t border-border">
              <div className="flex justify-between text-ink-secondary">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums text-ink">
                  ৳ {subtotal.toLocaleString('en-US')}
                </dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-ok">
                  <dt>Discount ({appliedPromo})</dt>
                  <dd className="font-mono tabular-nums">-৳ {discount.toLocaleString('en-US')}</dd>
                </div>
              )}
              <div className="flex justify-between text-ink-secondary">
                <dt>Delivery ({deliveryZone === 'dhaka' ? '24 hrs' : '2-3 days'})</dt>
                <dd className="font-mono tabular-nums text-ink">
                  ৳ {deliveryFee.toLocaleString('en-US')}
                </dd>
              </div>
              <div className="flex justify-between text-sm font-semibold text-ink pt-2 border-t border-border">
                <dt>Total</dt>
                <dd className="font-mono tabular-nums">৳ {total.toLocaleString('en-US')}</dd>
              </div>
            </dl>

            {/* Synthetic checkout form */}
            <form onSubmit={handlePlaceMockOrder} className="space-y-2.5 pt-3 border-t border-border">
              <div className="text-[11px] text-ink-muted">
                Sandbox checkout — stays strictly in browser memory, zero real charge.
              </div>
              <input
                type="text"
                value={checkoutDraft.customerName}
                onChange={(e) =>
                  onCheckoutDraftChange({ ...checkoutDraft, customerName: e.target.value })
                }
                placeholder="Full name"
                className="w-full h-9 px-3 text-xs bg-surface border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <input
                type="text"
                value={checkoutDraft.phone}
                onChange={(e) =>
                  onCheckoutDraftChange({ ...checkoutDraft, phone: e.target.value })
                }
                placeholder="01XXXXXXXXX"
                className="w-full h-9 px-3 text-xs font-mono bg-surface border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <input
                type="text"
                value={checkoutDraft.address}
                onChange={(e) =>
                  onCheckoutDraftChange({ ...checkoutDraft, address: e.target.value })
                }
                placeholder="Delivery address"
                className="w-full h-9 px-3 text-xs bg-surface border border-border rounded-lg text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(['COD', 'bKash', 'Card'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() =>
                      onCheckoutDraftChange({ ...checkoutDraft, paymentMethod: method })
                    }
                    className={`h-8 text-xs font-medium rounded-md border transition-colors ${
                      checkoutDraft.paymentMethod === method
                        ? 'bg-accent-soft border-accent text-accent'
                        : 'bg-canvas border-border text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={cartLines.length === 0}
                className="w-full h-10 text-xs font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Place mock order ({checkoutDraft.paymentMethod})
              </button>
            </form>

            {mockOrderId && (
              <div className="p-3.5 bg-accent-soft border border-border rounded-lg space-y-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-ok">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Mock order created: {mockOrderId}</span>
                </div>
                <p className="text-ink-secondary leading-relaxed">
                  Local sandbox only (not saved to production DB). Test asking the AI agent about
                  delivery time or return policy:
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAskAgent(
                      deliveryZone === 'dhaka'
                        ? 'ঢাকার ভিতরে ডেলিভারি চার্জ এবং সময় কত?'
                        : 'What is the delivery fee and time outside Dhaka?',
                    )
                  }
                  className="text-xs font-medium text-accent underline underline-offset-4"
                >
                  Ask agent about delivery ETA
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
