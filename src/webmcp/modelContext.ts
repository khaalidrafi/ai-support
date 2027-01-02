/**
 * Read-only WebMCP helper backed by document.modelContext (never deprecated navigator.modelContext).
 * Installs a tiny in-page fallback when the browser does not expose document.modelContext natively.
 */

import type { WebMcpPermissionScope, WebMcpToolResult, WebMcpToolSchema } from '../types';

export type ActiveView = 'demo' | 'playground' | 'control' | 'proof' | 'products' | 'policies' | 'orders';

export const ALLOWED_WEBMCP_TOOL_NAMES = [
  // Read-only tools (auto-approved)
  'navigate_to',
  'highlight_section',
  'show_product',
  'prefill_demo_query',
  'filter_playground_category',
  'search_playground_catalog',
  'set_playground_sort',
  'compare_playground_products',
  'open_playground_checkout',
  'reset_playground_filters',
  // Action tools (gated by WebMCP permission prompt or session grant)
  'add_to_playground_cart',
  'remove_from_playground_cart',
  'clear_playground_cart',
  'apply_playground_promo',
  'fill_playground_checkout',
  'update_demo_preferences',
  'run_proof_check',
] as const;

export type AllowedWebMcpToolName = (typeof ALLOWED_WEBMCP_TOOL_NAMES)[number];

export const TOOL_PERMISSION_SCOPES: Partial<Record<AllowedWebMcpToolName, WebMcpPermissionScope>> = {
  add_to_playground_cart: 'cart',
  remove_from_playground_cart: 'cart',
  clear_playground_cart: 'cart',
  apply_playground_promo: 'cart',
  fill_playground_checkout: 'checkout',
  update_demo_preferences: 'preferences',
  run_proof_check: 'proof',
};

const ALLOWED_TOOL_SET = new Set<string>(ALLOWED_WEBMCP_TOOL_NAMES);

export const ALLOWED_VIEWS: readonly ActiveView[] = [
  'demo',
  'playground',
  'control',
  'proof',
  'products',
  'policies',
  'orders',
] as const;

export const ALLOWED_SECTION_VIEW_MAP = {
  'chat-workspace': 'demo',
  'audit-inspector': 'demo',
  'session-snapshot-section': 'demo',
  'comparison-section': 'demo',
  'roi-section': 'demo',
  'roadmap-section': 'demo',
  'playground-catalog-section': 'playground',
  'playground-compare-section': 'playground',
  'playground-checkout-section': 'playground',
  'catalog-section': 'products',
  'policies-section': 'policies',
  'orders-section': 'orders',
  'proof-section': 'proof',
  'control-section': 'control',
} as const satisfies Record<string, ActiveView>;

export type AllowedSectionId = keyof typeof ALLOWED_SECTION_VIEW_MAP;

export const ALLOWED_SECTION_IDS = Object.keys(ALLOWED_SECTION_VIEW_MAP) as AllowedSectionId[];

export interface RegisteredWebMcpTool extends WebMcpToolSchema {
  execute: (input: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

export interface RegisterToolOptions {
  signal?: AbortSignal;
}

export interface ModelContextLike {
  registerTool: (tool: RegisteredWebMcpTool, options?: RegisterToolOptions) => void;
  getTools: () => Promise<WebMcpToolSchema[]> | WebMcpToolSchema[];
  executeTool: (name: string, input: unknown) => Promise<unknown> | unknown;
}

declare global {
  interface Document {
    modelContext?: ModelContextLike;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseInputObject(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) {
      throw new Error('Failed to parse input: expected a JSON object');
    }
    return parsed;
  }
  if (isPlainRecord(raw)) {
    return raw;
  }
  throw new Error('Failed to parse input: expected an object or JSON string');
}

function createInPageFallback(): ModelContextLike {
  const registry = new Map<string, RegisteredWebMcpTool>();

  return {
    registerTool(tool: RegisteredWebMcpTool, options?: RegisterToolOptions) {
      if (!ALLOWED_TOOL_SET.has(tool.name)) {
        throw new Error(`Rejected non-allowlisted WebMCP tool: ${tool.name}`);
      }
      if (tool.annotations?.readOnlyHint !== true && !tool.annotations?.permissionScope) {
        throw new Error(`Write WebMCP tool must declare permissionScope: ${tool.name}`);
      }
      if (options?.signal?.aborted) {
        return;
      }
      registry.set(tool.name, tool);
      if (options?.signal) {
        options.signal.addEventListener(
          'abort',
          () => {
            if (registry.get(tool.name) === tool) {
              registry.delete(tool.name);
            }
          },
          { once: true },
        );
      }
    },

    getTools(): WebMcpToolSchema[] {
      return Array.from(registry.values())
        .filter((tool) => ALLOWED_TOOL_SET.has(tool.name))
        .map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: {
            readOnlyHint: tool.annotations?.readOnlyHint === true,
            ...(tool.annotations?.permissionScope
              ? { permissionScope: tool.annotations.permissionScope }
              : {}),
          },
        }));
    },

    async executeTool(name: string, input: unknown): Promise<unknown> {
      const tool = registry.get(name);
      if (!tool || !ALLOWED_TOOL_SET.has(name)) {
        throw new Error(`Tool is not registered or not allowlisted: ${name}`);
      }
      const parsed = parseInputObject(input);
      return await tool.execute(parsed);
    },
  };
}

/**
 * Return document.modelContext, installing the tiny in-page fallback if unavailable.
 */
export function ensureDocumentModelContext(): ModelContextLike {
  if (document.modelContext) {
    return document.modelContext;
  }
  const fallback = createInPageFallback();
  document.modelContext = fallback;
  return fallback;
}

/**
 * Discover active tools via document.modelContext.getTools() and keep only allowlisted
 * schemas (both read-only and permission-scoped action tools) safe to share with the backend.
 */
export async function discoverAllowlistedTools(): Promise<WebMcpToolSchema[]> {
  const ctx = ensureDocumentModelContext();
  const discovered = await ctx.getTools();
  if (!Array.isArray(discovered)) return [];
  return discovered
    .filter((tool) => tool && typeof tool.name === 'string' && ALLOWED_TOOL_SET.has(tool.name))
    .map((tool) => {
      const fallbackScope = TOOL_PERMISSION_SCOPES[tool.name as AllowedWebMcpToolName];
      const isReadOnly = tool.annotations?.readOnlyHint === true && !fallbackScope;
      const scope = tool.annotations?.permissionScope ?? fallbackScope;
      return {
        name: tool.name,
        description: String(tool.description ?? '').slice(0, 300),
        inputSchema: isPlainRecord(tool.inputSchema) ? tool.inputSchema : { type: 'object' },
        annotations: {
          readOnlyHint: isReadOnly,
          ...(scope ? { permissionScope: scope } : {}),
        },
      };
    });
}

/**
 * Keep tool outputs strictly bounded plain data before sending them back into a chat turn.
 */
export function sanitizeToolOutput(value: unknown): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    return { value: String(value ?? '').slice(0, 500) };
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      cleaned[key] = entry.slice(0, 500);
    } else if (typeof entry === 'number' || typeof entry === 'boolean' || entry === null) {
      cleaned[key] = entry;
    } else if (Array.isArray(entry)) {
      cleaned[key] = entry.slice(0, 10).map((item) => String(item).slice(0, 120));
    }
  }
  return cleaned;
}

/**
 * Execute an allowlisted read-only tool via document.modelContext.executeTool().
 * Handles Chrome 155+ plain-object arguments first, falling back to JSON.stringify
 * for Chrome <155 when "Failed to parse input" is thrown.
 */
export async function executeModelContextTool(
  name: string,
  args: Record<string, unknown>,
): Promise<WebMcpToolResult> {
  if (!ALLOWED_TOOL_SET.has(name)) {
    return {
      name,
      ok: false,
      result: { error: 'Tool is not allowlisted.' },
    };
  }
  const ctx = ensureDocumentModelContext();
  try {
    const rawResult = await ctx.executeTool(name, args);
    return {
      name,
      ok: !(isPlainRecord(rawResult) && rawResult.ok === false),
      result: sanitizeToolOutput(rawResult),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('Failed to parse input')) {
      try {
        const retryResult = await ctx.executeTool(name, JSON.stringify(args));
        return {
          name,
          ok: !(isPlainRecord(retryResult) && retryResult.ok === false),
          result: sanitizeToolOutput(retryResult),
        };
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : 'Tool execution failed';
        return {
          name,
          ok: false,
          result: { error: retryMsg.slice(0, 200) },
        };
      }
    }
    return {
      name,
      ok: false,
      result: { error: msg.slice(0, 200) },
    };
  }
}
