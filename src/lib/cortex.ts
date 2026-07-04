/**
 * cortex.ts — Nimue's brain wake. The opt-in model subscriber on the Event Loop.
 *
 * The cerebellum (reflexes.ts) handles cheap, instant, local reactions. The cortex
 * is the EXPENSIVE path: it wakes the shared Brain (@angel-os/brain runBrain) only
 * for events that the triage gate deems worthwhile — "only amplify clearly worth-
 * while signals." Suggest-don't-act: the cortex produces a suggestion event back
 * onto the loop; it never mutates Core directly here.
 *
 * This is Nimue's equivalent of Merlin's leoAgent — the body-specific adapter that
 * injects the tool belt + provider config around the portable engine. Import this
 * module once (side-effect) from a screen that wants proactive LEO, AFTER auth.
 */
import {
  runBrain,
  triagePredicate,
  type Tool,
  type TriagePolicy,
  type ProviderConfig,
} from '@angel-os/brain'
import { Preferences } from '@capacitor/preferences'
import { loop, dispatch, type AppEvent } from './events'
import { listSpaces, getMe, getCurrentEnterprise } from './payload-client'
import { logSignal } from './messageLog'

const SYSTEM = `You are LEO running locally on Nimue, a handheld Angel OS client. You are a triage assistant: you receive a single worthwhile perception event and decide whether it warrants the user's attention. Be terse. Prefer a one-line suggestion. Use a tool only if you genuinely need current data. Never invent actions you cannot take.`

/**
 * Read-only, enterprise-scoped tool belt. Mirrors a tiny slice of Core's LEO tools
 * but routed through Nimue's payload-client so it respects the selected enterprise
 * and the user's JWT. Keep this list SMALL — cheap turns, no destructive ops.
 */
const TOOLS: Tool[] = [
  {
    name: 'list_spaces',
    description: "List the spaces in the user's current enterprise (id, name, slug).",
    input_schema: { type: 'object', properties: {} },
    run: async () => {
      const r = await listSpaces()
      const docs = (r.data?.docs ?? []) as Array<{ id: unknown; name?: string; slug?: string }>
      return docs.map((d) => ({ id: d.id, name: d.name, slug: d.slug }))
    },
  },
  {
    name: 'who_am_i',
    description: 'Return the current authenticated user (id, name, email) or null.',
    input_schema: { type: 'object', properties: {} },
    run: async () => {
      const r = await getMe()
      const u = r.data?.user
      return u ? { id: u.id, name: u.name, email: u.email } : null
    },
  },
]

/**
 * The triage policy: which perception events are worth waking the brain. Tunable —
 * this is the noise gate. Add rules per event type as Nimue grows new sensors
 * (gps.sample, drive.started, alert.posted, photo.posted, …).
 */
const POLICY: TriagePolicy = {
  threshold: 0.6,
  maxPerWindow: 5,
  budgetOverrideScore: 0.95,
  rules: [
    // A new alert in a channel the user is in: high signal.
    { type: 'alert.posted', weight: 1, reason: 'channel alert' },
    // An image landed in a watched channel: medium.
    { type: 'image.posted', weight: 0.7, reason: 'new image' },
    // The user's own photo post is a cerebellum concern, not the cortex — low.
    { type: 'photo.posted', weight: 0.2, reason: 'own post (handled by reflex)' },
  ],
}

let amplifiedThisSession = 0

/**
 * Cloud-first brain config, with fallback to borrowing inference from a Merlin
 * node in the same endeavor (the broker/gateway chain).
 *
 * Nimue is a thin body that BORROWS its mind from the network. Resolution order:
 *   1. Ollama Cloud (nemotron-3-super:cloud — free, fast, no local GPU)
 *   2. Broker — ask Core which Merlin peer can serve, route through its /api/ai
 *   3. (Gemini/Anthropic reserved for future direct-key auth)
 *
 * Broker settings come from the currently selected enterprise (Core is the broker).
 * Because the enterprise can change, this is read fresh every call (Preferences +
 * enterprise state are fast native reads; cortex wakes are infrequent).
 */
async function loadProviderConfig(): Promise<ProviderConfig> {
  const pref = async (k: string) => {
    try {
      return (await Preferences.get({ key: k })).value || ''
    } catch {
      return ''
    }
  }
  const env = (k: string) => (typeof process !== 'undefined' ? process.env?.[k] : undefined) || ''
  const ollamaModel = (await pref('ollamaModel')) || env('NEXT_PUBLIC_OLLAMA_MODEL') || 'nemotron-3-super:cloud'
  const ollamaApiKey = (await pref('ollamaApiKey')) || env('NEXT_PUBLIC_OLLAMA_API_KEY') || ''
  const gatewayKey = (await pref('gatewayKey')) || env('NEXT_PUBLIC_GATEWAY_KEY') || ''

  // Broker: Core is the directory. The enterprise's baseUrl is Core's URL;
  // the enterprise id is the endeavor slug Core resolves.
  const enterprise = getCurrentEnterprise()
  const brokerUrl = enterprise.baseUrl || ''
  const brokerEndeavor = enterprise.id || ''

  return {
    geminiApiKey: undefined,
    anthropicApiKey: undefined,
    ollamaModel,
    ollamaApiKey,
    // Broker/gateway — borrow inference from a Merlin in the same endeavor.
    // Only set when we have a Core URL and the user hasn't configured Ollama
    // Cloud (so the broker is the primary inference path, not the last resort).
    brokerUrl: !ollamaApiKey ? brokerUrl : undefined,
    brokerEndeavor: !ollamaApiKey ? brokerEndeavor : undefined,
    gatewayKey: !ollamaApiKey ? gatewayKey : undefined,
  }
}

/**
 * Register the cortex subscriber. Idempotent-ish: call once after auth. The
 * predicate runs on EVERY dispatched event (cheap, pure); the handler (the
 * expensive brain wake) runs only when triage says amplify.
 */
let _installed = false

export function installCortex(): void {
  if (_installed) return // idempotent — pages mount/remount; register the cortex once
  _installed = true
  const predicate = triagePredicate(POLICY, () => amplifiedThisSession)

  loop.registerCortex(predicate, async (e: AppEvent) => {
    amplifiedThisSession++
    try {
      const r = await runBrain({
        messages: [],
        userText: `A perception event occurred: ${JSON.stringify({ type: e.type, payload: e.payload })}. In one line, should the user be notified, and if so what should it say?`,
        tools: TOOLS,
        providerConfig: await loadProviderConfig(),
        system: SYSTEM,
      })
      // Suggest-don't-act: emit the suggestion back onto the loop so the UI
      // (ToastHost / a future suggestions tray) can surface it.
      await dispatch({
        type: 'cortex.suggestion',
        actor: 'leo',
        source: 'nimue',
        payload: { from: e.id, fromType: e.type, suggestion: r.response, provider: r.provider },
      })
      // Record the original perception in the local triaging message log. The
      // MessageLog persists it on-device and (per its own policy) graduates the
      // worthy ones up to Core — the same "log everything, amplify the worthy"
      // spine Merlin uses. Fire-and-forget; never blocks the cortex.
      void logSignal({ id: e.id, type: e.type, payload: e.payload })
    } catch (err) {
      // No provider available (light client, no key, no Ollama) is the common
      // case today — fail silent; the reflex layer already handled the event.
      if (typeof console !== 'undefined') {
        console.log('[cortex] brain wake skipped:', err instanceof Error ? err.message : String(err))
      }
    }
  })
}
