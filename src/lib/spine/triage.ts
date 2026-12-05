/**
 * triage.ts — the shared "battle computer" signal filter.
 *
 * Each body (Merlin, Nimue, Wear) is constantly perceiving — screen/camera deltas,
 * GPS samples, channel posts, alerts. Most of it is noise. triage() is the pure,
 * deterministic gate that scores an event and decides whether it is worth waking
 * the model (the cortex) or amplifying upward to Core. Keep it PURE (no IO, no
 * model) so it's cheap, testable, and runs on every event without cost.
 *
 * The model is never the gatekeeper of its own attention — this is. Pair it with
 * EventLoop.registerCortex(predicate, handler): predicate = triage(...).amplify.
 */
import type { AppEvent } from './loop'

export interface TriageRule {
  /** Event type this rule applies to (exact match), or '*' for any. */
  type: string
  /** Base importance contributed when this rule matches (0..1). */
  weight: number
  /**
   * Optional refinement: inspect the event payload and return a multiplier
   * (0 = suppress entirely, 1 = full weight, >1 = boost). Pure, no IO.
   */
  score?: (e: AppEvent) => number
  /** Human-readable reason surfaced in the result for observability. */
  reason?: string
}

export interface TriagePolicy {
  rules: TriageRule[]
  /** Score at/above which the signal is amplified (woken). Default 0.5. */
  threshold?: number
  /**
   * Noise budget: max amplifications allowed per window. The caller passes the
   * current count via `recentAmplifications`; when at/over budget, only signals
   * scoring >= `budgetOverrideScore` get through. Prevents alert storms.
   */
  maxPerWindow?: number
  budgetOverrideScore?: number
}

export interface TriageResult {
  amplify: boolean
  /** Final score in 0..1+ (boosts can exceed 1). */
  score: number
  reason: string
}

const DEFAULT_THRESHOLD = 0.5

/**
 * Score an event against a policy and decide whether to amplify it.
 * Pure and deterministic. `recentAmplifications` lets the caller enforce the
 * noise budget without triage holding any state.
 */
export function triage(
  e: AppEvent,
  policy: TriagePolicy,
  recentAmplifications = 0,
): TriageResult {
  const threshold = policy.threshold ?? DEFAULT_THRESHOLD

  let best = 0
  let reason = 'no matching rule'
  for (const rule of policy.rules) {
    if (rule.type !== '*' && rule.type !== e.type) continue
    let s = rule.weight
    if (rule.score) {
      let mult = 1
      try {
        mult = rule.score(e)
      } catch {
        mult = 0
      }
      s *= mult
    }
    if (s > best) {
      best = s
      reason = rule.reason ?? `matched ${rule.type}`
    }
  }

  // Noise budget: over budget, demand a higher bar.
  if (policy.maxPerWindow != null && recentAmplifications >= policy.maxPerWindow) {
    const overrideBar = policy.budgetOverrideScore ?? 0.9
    const amplify = best >= overrideBar
    return {
      amplify,
      score: best,
      reason: amplify
        ? `${reason} (over noise budget, but score >= ${overrideBar})`
        : `suppressed: noise budget reached (${recentAmplifications}/${policy.maxPerWindow})`,
    }
  }

  return { amplify: best >= threshold, score: best, reason }
}

/**
 * Convenience: build a cortex predicate from a triage policy. The predicate is
 * what EventLoop.registerCortex expects. `getRecent` lets you wire the live
 * amplification count for the noise budget (return 0 to disable budgeting).
 */
export function triagePredicate(
  policy: TriagePolicy,
  getRecent: () => number = () => 0,
): (e: AppEvent) => boolean {
  return (e: AppEvent) => triage(e, policy, getRecent()).amplify
}
