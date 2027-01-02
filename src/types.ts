export type LanguageCode = 'en' | 'bn' | 'mixed';

export type SupportIntent =
  | 'greeting'
  | 'product_inquiry'
  | 'policy_faq'
  | 'order_status'
  | 'complaint_refund'
  | 'human_handoff'
  | 'general_other';

export type CustomerSentiment = 'positive' | 'neutral' | 'frustrated';

export type EscalationReason =
  | 'explicit_human_request'
  | 'frustrated_sentiment'
  | 'complaint_refund_intent'
  | 'missing_rag_context'
  | 'order_verification_failed'
  | 'system_timeout_fallback';

export type WebMcpPermissionScope = 'cart' | 'checkout' | 'preferences' | 'proof';

export interface WebMcpToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    permissionScope?: WebMcpPermissionScope;
  };
}

export interface WebMcpToolCall {
  name: string;
  arguments: Record<string, unknown>;
  requires_permission?: boolean;
  permission_scope?: WebMcpPermissionScope | null;
  summary?: string;
}

export interface WebMcpToolResult {
  name: string;
  ok: boolean;
  result: Record<string, unknown>;
}

export interface WebMcpActivityEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  denied?: boolean;
  permissionScope?: WebMcpPermissionScope | null;
  durationMs: number;
  result: Record<string, unknown>;
  timestamp: string;
}

export interface PendingWebMcpPermission {
  id: string;
  externalId: string;
  message: string;
  calls: WebMcpToolCall[];
  scopes: WebMcpPermissionScope[];
}

export interface ChatRequest {
  session_id: string;
  channel_user_id: string;
  message: string;
  channel: 'telegram' | 'curl';
  external_message_id?: string | null;
  provided_phone?: string | null;
  webmcp_tools?: WebMcpToolSchema[];
  tool_results?: WebMcpToolResult[];
}

export interface ChatResponse {
  session_id: string;
  channel_user_id: string;
  reply: string;
  language: LanguageCode;
  intent: SupportIntent;
  escalated_to_human: boolean;
  escalation_reason: EscalationReason | null;
  cited_sources: string[];
  injection_suspected: boolean;
  is_duplicate: boolean;
  latency_ms: number;
  tool_calls?: WebMcpToolCall[];
}

export interface ProductItem {
  sku: string;
  name_en: string;
  name_bn: string;
  category: string;
  description_en: string;
  description_bn: string;
  price_bdt: number;
  stock_qty: number;
}

export interface PolicyChunk {
  source_filename: string;
  doc_language: LanguageCode;
  chunk_index: number;
  heading: string;
  content: string;
}

export interface DemoOrder {
  order_id: string;
  channel_user_id: string;
  customer_phone: string;
  customer_phone_normalized: string;
  customer_name: string;
  status:
    | 'pending'
    | 'confirmed'
    | 'packed'
    | 'shipped'
    | 'delivered'
    | 'cancelled'
    | 'refunded';
  total_bdt: number;
  items_summary: Array<{ sku: string; name: string; qty: number; unit_price_bdt: number }>;
  tracking_note: string | null;
  expected_delivery_date: string | null;
}

export interface ChatLogEntry {
  id: number;
  session_id: string;
  channel_user_id: string;
  channel: 'telegram' | 'curl';
  external_message_id: string | null;
  role: 'user' | 'assistant';
  message_text: string;
  language: LanguageCode | null;
  intent: SupportIntent | null;
  sentiment: CustomerSentiment | null;
  injection_suspected: boolean;
  escalated_to_human: boolean;
  escalation_reason: EscalationReason | null;
  cited_sources: string[];
  is_duplicate: boolean;
  latency_ms: number | null;
  created_at: string;
}

export interface LockoutState {
  channel: 'telegram' | 'curl';
  channel_user_id: string;
  failed_attempts: number;
  max_attempts: number;
  locked_until: string | null;
  is_locked: boolean;
}

export interface CatalogResponse {
  products: ProductItem[];
  policies: PolicyChunk[];
  orders: DemoOrder[];
}

export type ProofCheckStatus = 'idle' | 'running' | 'passed' | 'failed' | 'error';

export interface ProofCheckResult {
  id: string;
  title: string;
  category: 'security' | 'reliability' | 'escalation' | 'bilingual';
  businessValue: string;
  assertionSummary: string;
  status: ProofCheckStatus;
  latencyMs: number | null;
  detail: string;
  rawResponse: ChatResponse | null;
  ranAt: string | null;
}

export type ReplyTone = 'professional' | 'friendly' | 'concise';
export type LanguageMode = 'auto' | 'bn_preferred' | 'en_preferred';
export type ReplyLength = 'short' | 'balanced' | 'detailed';

export interface AgentConfig {
  store_name: string;
  reply_tone: ReplyTone;
  language_mode: LanguageMode;
  reply_length: ReplyLength;
  max_rag_chunks: number;
  greeting_en: string;
  greeting_bn: string;
  out_of_scope_en: string;
  out_of_scope_bn: string;
  handoff_eta_en: string;
  handoff_eta_bn: string;
}

export interface LockedSafetySpec {
  model_aliases: {
    chat: string;
    analysis: string;
    embedding: string;
  };
  order_id_pattern: string;
  bd_phone_pattern: string;
  lockout_policy: string;
  history_window: number;
  allow_curl_channel: boolean;
  embedding_dimensions: number;
  escalation_trigger_count: number;
}

export interface ConfigResponse {
  config: AgentConfig;
  locked: LockedSafetySpec;
}


