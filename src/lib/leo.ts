/**
 * leo.ts — talk to LEO, the constitutional AI guardian, on the active enterprise.
 *
 * Uses the non-streaming /api/leo batch endpoint (single request/response). On
 * native this is the reliable path: CapacitorHttp buffers responses, so true
 * token-by-token SSE (/api/leo/stream) doesn't tick incrementally through the
 * native HTTP layer. Tenant context comes from the subdomain we're talking to.
 */

import { apiFetch } from './payload-client'

export interface LeoReply {
  text: string
  agentName?: string
  conversationId?: string
  messageId?: number | string
}

export async function askLeo(message: string, conversationId?: string): Promise<LeoReply> {
  const res = await apiFetch('/api/leo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, ...(conversationId ? { conversationId } : {}) }),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new Error((data?.message as string) || `LEO is unavailable (HTTP ${res.status})`)
  }
  return {
    text: typeof data.text === 'string' ? data.text : '',
    agentName: typeof data.agentName === 'string' ? data.agentName : 'LEO',
    conversationId: typeof data.conversationId === 'string' ? data.conversationId : undefined,
    messageId: data.messageId as number | string | undefined,
  }
}
