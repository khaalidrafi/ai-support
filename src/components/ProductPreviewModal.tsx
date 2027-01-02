import { X } from 'lucide-react';
import type { ProductItem } from '../types';

interface ProductPreviewModalProps {
  product: ProductItem | null;
  onClose: () => void;
  onPrefillQuestion: (query: string) => void;
}

export function ProductPreviewModal({
  product,
  onClose,
  onPrefillQuestion,
}: ProductPreviewModalProps) {
  if (!product) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-canvas border border-border rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-border bg-surface">
          <div>
            <div className="text-[11px] font-mono text-ink-muted uppercase tracking-wide">
              {product.sku} · {product.category}
            </div>
            <h2
              id="product-preview-title"
              className="text-lg font-semibold tracking-tight text-ink mt-0.5"
            >
              {product.name_en}
            </h2>
            {product.name_bn && (
              <p className="text-xs text-ink-secondary mt-0.5">{product.name_bn}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product preview"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4 py-3 border-y border-border">
            <div>
              <div className="text-xs text-ink-muted">Price (BDT)</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-ink mt-0.5">
                ৳ {product.price_bdt.toLocaleString('en-US')}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">Available Stock</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-ok mt-0.5">
                {product.stock_qty} units
              </div>
            </div>
          </div>

          <div className="space-y-2 text-sm leading-relaxed text-ink-secondary">
            <p>{product.description_en}</p>
            {product.description_bn && (
              <p className="text-xs text-ink-muted">{product.description_bn}</p>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-border bg-surface flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onPrefillQuestion(`What is the warranty and delivery time for ${product.name_en} (${product.sku})?`);
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors"
          >
            Prefill question in chat
          </button>
        </div>
      </div>
    </div>
  );
}
