import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ProductItem } from '../types';

interface CatalogViewProps {
  products: ProductItem[];
  onAskAboutProduct: (message: string) => void;
}

export function CatalogView({ products, onAskAboutProduct }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category)))],
    [products],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return `${item.sku} ${item.name_en} ${item.name_bn} ${item.category} ${item.description_en}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, query, category]);

  return (
    <section id="catalog-section" className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Product Catalog</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Authoritative prices and inventory read by AI Support. Unknown items escalate instead
            of guessing a price.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU or name"
              aria-label="Search products"
              className="h-10 pl-9 pr-3 text-sm bg-canvas border border-border rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-lg overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-canvas text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-canvas border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface text-xs font-semibold text-ink-secondary">
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4">Product (English / বাংলা)</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4 text-right">Stock</th>
              <th className="py-3 px-4 text-right">Price (BDT)</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-ink-muted">
                  No products match that filter. Try clearing the search field.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.sku} className="hover:bg-surface transition-colors">
                  <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary whitespace-nowrap">
                    {item.sku}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-ink">{item.name_en}</div>
                    <div className="text-xs text-ink-muted mt-0.5">{item.name_bn}</div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-ink-secondary whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-ink">
                    {item.stock_qty}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums font-medium text-ink whitespace-nowrap">
                    ৳ {item.price_bdt.toLocaleString('en-US')}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onAskAboutProduct(`What is the price and stock for ${item.name_en} (${item.sku})?`)
                      }
                      className="text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4"
                    >
                      Ask agent
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
