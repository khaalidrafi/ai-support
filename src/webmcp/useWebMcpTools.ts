import { useEffect, useRef } from 'react';
import type { ProductItem } from '../types';
import {
  ALLOWED_SECTION_IDS,
  ALLOWED_SECTION_VIEW_MAP,
  ALLOWED_VIEWS,
  ensureDocumentModelContext,
  type ActiveView,
  type AllowedSectionId,
} from './modelContext';

export interface PlaygroundToolHandlers {
  onFilterCategory: (category: 'All' | 'Audio' | 'Power' | 'Accessories' | 'Bags' | 'Home') => void;
  onSearchCatalog: (query: string) => void;
  onSetSort: (sort: 'featured' | 'price_asc' | 'price_desc' | 'stock_desc') => void;
  onCompareProducts: (skus: string[]) => void;
  onSetDeliveryZone: (zone: 'dhaka' | 'outside_dhaka') => void;
}

interface UseWebMcpToolsParams {
  products: ProductItem[];
  onNavigate: (view: ActiveView) => void;
  onShowProduct: (product: ProductItem) => void;
  onPrefillQuery: (query: string) => void;
  playground?: PlaygroundToolHandlers;
}

const HIGHLIGHT_DURATION_MS = 2600;
const MAX_PREFILL_LENGTH = 2000;
const PLAYGROUND_CATEGORIES = new Set(['All', 'Audio', 'Power', 'Accessories', 'Bags', 'Home']);
const PLAYGROUND_SORTS = new Set(['featured', 'price_asc', 'price_desc', 'stock_desc']);

export function useWebMcpTools({
  products,
  onNavigate,
  onShowProduct,
  onPrefillQuery,
  playground,
}: UseWebMcpToolsParams) {
  const productsRef = useRef(products);
  const navigateRef = useRef(onNavigate);
  const showProductRef = useRef(onShowProduct);
  const prefillRef = useRef(onPrefillQuery);
  const playgroundRef = useRef(playground);
  const highlightTimerRef = useRef<number | null>(null);
  const lastHighlightedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  useEffect(() => {
    navigateRef.current = onNavigate;
  }, [onNavigate]);
  useEffect(() => {
    showProductRef.current = onShowProduct;
  }, [onShowProduct]);
  useEffect(() => {
    prefillRef.current = onPrefillQuery;
  }, [onPrefillQuery]);
  useEffect(() => {
    playgroundRef.current = playground;
  }, [playground]);

  useEffect(() => {
    const ctx = ensureDocumentModelContext();
    const controller = new AbortController();
    const { signal } = controller;

    const applyHighlight = (sectionId: AllowedSectionId) => {
      const target = document.getElementById(sectionId);
      if (!target) return false;
      if (lastHighlightedRef.current && lastHighlightedRef.current !== target) {
        lastHighlightedRef.current.classList.remove('webmcp-highlight');
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.remove('webmcp-highlight');
      // Force reflow so repeating the same section highlight restarts the ring cleanly.
      void target.offsetWidth;
      target.classList.add('webmcp-highlight');
      lastHighlightedRef.current = target;
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        target.classList.remove('webmcp-highlight');
        if (lastHighlightedRef.current === target) {
          lastHighlightedRef.current = null;
        }
      }, HIGHLIGHT_DURATION_MS);
      return true;
    };

    ctx.registerTool(
      {
        name: 'navigate_to',
        description: 'Switch the visible demo tab to an allowlisted view.',
        annotations: { readOnlyHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            view: {
              type: 'string',
              enum: [...ALLOWED_VIEWS],
            },
          },
          required: ['view'],
          additionalProperties: false,
        },
        execute: (input) => {
          const requested = typeof input.view === 'string' ? input.view.trim() : '';
          if (!ALLOWED_VIEWS.includes(requested as ActiveView)) {
            return { ok: false, error: 'View is not allowlisted.' };
          }
          navigateRef.current(requested as ActiveView);
          return { ok: true, view: requested };
        },
      },
      { signal },
    );

    ctx.registerTool(
      {
        name: 'highlight_section',
        description: 'Scroll to an allowlisted page section and briefly highlight it.',
        annotations: { readOnlyHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            section_id: {
              type: 'string',
              enum: [...ALLOWED_SECTION_IDS],
            },
          },
          required: ['section_id'],
          additionalProperties: false,
        },
        execute: async (input) => {
          const rawId = typeof input.section_id === 'string' ? input.section_id.trim() : '';
          if (!(rawId in ALLOWED_SECTION_VIEW_MAP)) {
            return { ok: false, error: 'Section ID is not allowlisted.' };
          }
          const sectionId = rawId as AllowedSectionId;
          const targetView = ALLOWED_SECTION_VIEW_MAP[sectionId];
          navigateRef.current(targetView);
          // Give React one animation frame to mount the destination view if it switched.
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
          const highlighted = applyHighlight(sectionId);
          return highlighted
            ? { ok: true, section_id: sectionId, view: targetView }
            : { ok: false, error: 'Section element is not currently visible.' };
        },
      },
      { signal },
    );

    ctx.registerTool(
      {
        name: 'show_product',
        description: 'Open a read-only product preview card for an existing catalog SKU.',
        annotations: { readOnlyHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            sku: { type: 'string' },
          },
          required: ['sku'],
          additionalProperties: false,
        },
        execute: (input) => {
          const requestedSku = typeof input.sku === 'string' ? input.sku.trim().toUpperCase() : '';
          if (!requestedSku) {
            return { ok: false, error: 'SKU is required.' };
          }
          const match = productsRef.current.find(
            (item) => item.sku.toUpperCase() === requestedSku,
          );
          if (!match) {
            return { ok: false, error: `No catalog product found for SKU ${requestedSku}.` };
          }
          showProductRef.current(match);
          return {
            ok: true,
            sku: match.sku,
            name_en: match.name_en,
            price_bdt: match.price_bdt,
            stock_qty: match.stock_qty,
          };
        },
      },
      { signal },
    );

    ctx.registerTool(
      {
        name: 'prefill_demo_query',
        description: 'Fill example text into the chat input box without submitting it.',
        annotations: { readOnlyHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', maxLength: MAX_PREFILL_LENGTH },
          },
          required: ['query'],
          additionalProperties: false,
        },
        execute: (input) => {
          const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
          if (!rawQuery) {
            return { ok: false, error: 'Query text is required.' };
          }
          const bounded = rawQuery.slice(0, MAX_PREFILL_LENGTH);
          prefillRef.current(bounded);
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              const el = document.getElementById('support-message-input') as HTMLInputElement | null;
              el?.focus();
            });
          });
          return { ok: true, prefilled: true, length: bounded.length };
        },
      },
      { signal },
    );

    if (playgroundRef.current) {
      ctx.registerTool(
        {
          name: 'filter_playground_category',
          description: 'Switch the Playground storefront view and filter products by category.',
          annotations: { readOnlyHint: true },
          inputSchema: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: [...PLAYGROUND_CATEGORIES] },
            },
            required: ['category'],
            additionalProperties: false,
          },
          execute: async (input) => {
            const cat = typeof input.category === 'string' ? input.category.trim() : '';
            if (!PLAYGROUND_CATEGORIES.has(cat)) {
              return { ok: false, error: 'Category is not allowlisted.' };
            }
            navigateRef.current('playground');
            playgroundRef.current?.onFilterCategory(
              cat as 'All' | 'Audio' | 'Power' | 'Accessories' | 'Bags' | 'Home',
            );
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            applyHighlight('playground-catalog-section');
            return { ok: true, view: 'playground', category: cat };
          },
        },
        { signal },
      );

      ctx.registerTool(
        {
          name: 'search_playground_catalog',
          description: 'Open the Playground storefront and filter products by a search phrase.',
          annotations: { readOnlyHint: true },
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string', maxLength: 120 } },
            required: ['query'],
            additionalProperties: false,
          },
          execute: async (input) => {
            const query = typeof input.query === 'string' ? input.query.trim().slice(0, 120) : '';
            navigateRef.current('playground');
            playgroundRef.current?.onFilterCategory('All');
            playgroundRef.current?.onSearchCatalog(query);
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            applyHighlight('playground-catalog-section');
            return { ok: true, view: 'playground', query };
          },
        },
        { signal },
      );

      ctx.registerTool(
        {
          name: 'set_playground_sort',
          description: 'Sort products in the Playground storefront without leaving the bubble.',
          annotations: { readOnlyHint: true },
          inputSchema: {
            type: 'object',
            properties: { sort: { type: 'string', enum: [...PLAYGROUND_SORTS] } },
            required: ['sort'],
            additionalProperties: false,
          },
          execute: async (input) => {
            const sort = typeof input.sort === 'string' ? input.sort.trim() : '';
            if (!PLAYGROUND_SORTS.has(sort)) {
              return { ok: false, error: 'Sort mode is not allowlisted.' };
            }
            navigateRef.current('playground');
            playgroundRef.current?.onSetSort(
              sort as 'featured' | 'price_asc' | 'price_desc' | 'stock_desc',
            );
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            applyHighlight('playground-catalog-section');
            return { ok: true, view: 'playground', sort };
          },
        },
        { signal },
      );

      ctx.registerTool(
        {
          name: 'compare_playground_products',
          description: 'Open side-by-side comparison of two mock products in Playground.',
          annotations: { readOnlyHint: true },
          inputSchema: {
            type: 'object',
            properties: {
              skus: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 },
            },
            required: ['skus'],
            additionalProperties: false,
          },
          execute: async (input) => {
            const raw = Array.isArray(input.skus) ? input.skus : [];
            const skus = raw
              .map((v) => String(v ?? '').trim().toUpperCase())
              .filter((v) => /^[A-Z0-9-]{4,20}$/.test(v))
              .slice(0, 2);
            if (skus.length === 0) {
              return { ok: false, error: 'At least one valid SKU is required.' };
            }
            navigateRef.current('playground');
            playgroundRef.current?.onCompareProducts(skus);
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            applyHighlight('playground-compare-section');
            return { ok: true, view: 'playground', skus };
          },
        },
        { signal },
      );

      ctx.registerTool(
        {
          name: 'open_playground_checkout',
          description: 'Jump to the mock checkout panel and optionally select delivery zone.',
          annotations: { readOnlyHint: true },
          inputSchema: {
            type: 'object',
            properties: {
              delivery_zone: { type: 'string', enum: ['dhaka', 'outside_dhaka'] },
            },
            additionalProperties: false,
          },
          execute: async (input) => {
            navigateRef.current('playground');
            const zone =
              input.delivery_zone === 'outside_dhaka' || input.delivery_zone === 'dhaka'
                ? input.delivery_zone
                : undefined;
            if (zone) {
              playgroundRef.current?.onSetDeliveryZone(zone);
            }
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
            applyHighlight('playground-checkout-section');
            return { ok: true, view: 'playground', delivery_zone: zone ?? 'unchanged' };
          },
        },
        { signal },
      );
    }

    return () => {
      controller.abort();
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (lastHighlightedRef.current) {
        lastHighlightedRef.current.classList.remove('webmcp-highlight');
        lastHighlightedRef.current = null;
      }
    };
  }, []);
}
