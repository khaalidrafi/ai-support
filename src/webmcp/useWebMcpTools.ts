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

interface UseWebMcpToolsParams {
  products: ProductItem[];
  onNavigate: (view: ActiveView) => void;
  onShowProduct: (product: ProductItem) => void;
  onPrefillQuery: (query: string) => void;
}

const HIGHLIGHT_DURATION_MS = 2600;
const MAX_PREFILL_LENGTH = 2000;

export function useWebMcpTools({
  products,
  onNavigate,
  onShowProduct,
  onPrefillQuery,
}: UseWebMcpToolsParams) {
  const productsRef = useRef(products);
  const navigateRef = useRef(onNavigate);
  const showProductRef = useRef(onShowProduct);
  const prefillRef = useRef(onPrefillQuery);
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
