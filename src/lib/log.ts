/**
 * log.ts — Nimue's common client logging path.
 *
 * One place every user-action failure flows through, so it bubbles up to BOTH
 * the user (a friendly message) AND Core's central error log for review. Posts
 * to Core's POST /api/log-ops/client-error → logError → application-logs + the
 * AI Bus `errors` channel (tenant resolved server-side from spaceId).
 *
 * Rule (mirrors Core's project_deep_link_navigation): user actions → logError;
 * high-frequency polls → console.error only (don't spam the bus). Use
 * logClientError for the former, plain console.error for the latter.
 *
 * Fail-soft: logging never throws and never blocks the UI. Always console.errors
 * locally too, so a failure is visible even if the network log doesn't land
 * (e.g. unauthenticated — the endpoint needs a signed-in user).
 *
 * @see angels-os/src/endpoints/client-error.ts
 */
import { apiFetch } from './payload-client'
import { dispatch } from './events'

export interface ClientErrorInput {
  /** Stable source tag, e.g. 'nimue/voice' or 'nimue/chat'. */
  source: string
  /** Short human-readable summary. */
  message: string
  /** Full detail — stack, underlying error, context JSON. */
  details?: string
  /** The surface the user was on (route + query). Defaults to current URL. */
  url?: string
  /** Space context, so Core can resolve the tenant and route to its AI Bus. */
  spaceId?: string | number
  /** Pop a visible toast too (default true). Set false for noisy/expected errors. */
  toast?: boolean
}

/** Normalize any thrown value into a { message, details } pair. */
export function describeError(e: unknown): { message: string; details: string } {
  if (e instanceof Error) {
    return { message: e.message || e.name || 'Error', details: e.stack || String(e) }
  }
  if (typeof e === 'string') return { message: e, details: e }
  try {
    return { message: 'Non-Error thrown', details: JSON.stringify(e) }
  } catch {
    return { message: 'Non-Error thrown', details: String(e) }
  }
}

/**
 * Log a user-action failure to Core's central error log AND the local console.
 * Returns the synthesized message so callers can reuse it. Never throws.
 */
export async function logClientError(input: ClientErrorInput): Promise<void> {
  const url = input.url ?? (typeof window !== 'undefined' ? window.location.href : undefined)
  // Local first — always visible even if the network call can't land.
  // eslint-disable-next-line no-console
  console.error(`[${input.source}] ${input.message}`, input.details || '')
  // Surface a visible toast so failures are readily seen (the "bubble up" rule).
  if (input.toast !== false && typeof window !== 'undefined') {
    void dispatch({
      type: 'error.logged',
      actor: 'system',
      source: 'nimue',
      payload: { source: input.source, message: input.message },
      status: 'failed',
    }).catch(() => {})
  }
  try {
    await apiFetch('/api/log-ops/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: input.source,
        message: input.message,
        details: input.details,
        url,
        spaceId: input.spaceId,
      }),
    })
  } catch {
    // Network/auth failure — already console.error'd above; never block the UI.
  }
}
