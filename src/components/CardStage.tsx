'use client'

/**
 * CardStage — the breathing Delta as a prioritized card surface (the Primer).
 *
 * The focal slot is ONE place. Idle → the Delta breathes and is your voice line to
 * Nimue (tap → speak → she answers aloud). When a feed emits a Card it materializes
 * in the slot; you swipe the queue, act, or dismiss, and it exhales back to the
 * Delta. Leo's spoken reply is itself a card (kind:'guardian'), so the voice turn
 * and the card surface are one truth.
 *
 * Same component, cropped to top-1, is the Nimue Wear watch face.
 * Spec: docs/CARD_STAGE.md (Core repo). Feeds: src/lib/cardFeeds.ts.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'
import { ReadAloudButton } from '@/components/ReadAloudButton'
import { ChatMarkdown } from '@/components/ChatMarkdown'
import { useDictation, useSpeech } from '@/lib/speech'
import { resolveNimueChannel, askLeo, loadHistory, type LeoChannel } from '@/lib/leo'
import { sendChannelMessage } from '@/lib/channels'
import { useCardStage, KIND_ACCENT, type Card } from '@/lib/cards'
import { makeDailyBreadFeed, makeResumeFeed, makeLatestImageFeed, makeDmFeed, makeDirectiveFeed } from '@/lib/cardFeeds'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

const RING: Record<Phase, { color: string; label: string; pulse: boolean }> = {
  idle: { color: 'var(--lcars-amber)', label: 'Tap to talk to Nimue', pulse: false },
  listening: { color: 'var(--lcars-green)', label: 'Listening…', pulse: true },
  thinking: { color: 'var(--lcars-blue)', label: 'Thinking…', pulse: true },
  speaking: { color: 'var(--lcars-amber)', label: 'Speaking…', pulse: true },
}

function readFlag(key: string, dflt: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key)
    return v == null ? dflt : v === '1'
  } catch {
    return dflt
  }
}

export function CardStage() {
  const router = useRouter()
  const nav = useCallback((href: string) => router.push(href), [router])

  // The feeds that populate the stage. Built once — self-contained producers.
  const feeds = useMemo(
    () => [makeDirectiveFeed({ nav }), makeDmFeed({ nav }), makeDailyBreadFeed({ nav }), makeResumeFeed({ nav }), makeLatestImageFeed({ nav })],
    [nav],
  )
  const stage = useCardStage(feeds)

  // ── Voice loop (the Delta's own line to the Guardian Angel) ──────────────────
  const [channel, setChannel] = useState<LeoChannel | null>(null)
  const [thinking, setThinking] = useState(false)
  // Tapping "talk to Nimue" swaps the focal slot back to the breathing Delta,
  // because the Delta IS the status display — listening / thinking / speaking.
  // Speaking into a card that just sits there gave no sign anything had been
  // heard, which is why an auto-submitted turn read as a dead button.
  const [focusDelta, setFocusDelta] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [auto, setAuto] = useState(false)
  const channelRef = useRef<LeoChannel | null>(null)
  channelRef.current = channel
  const autoRef = useRef(false)
  autoRef.current = auto
  const { speaking, toggle: toggleSpeak } = useSpeech()

  useEffect(() => {
    setVoiceEnabled(readFlag('nimue.deltaGuardianVoice', true))
    setAuto(readFlag('nimue.deltaAuto', false))
    let cancelled = false
    resolveNimueChannel()
      .then((ch) => {
        if (!cancelled && ch) setChannel(ch)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const openGuardianThread = useCallback(() => {
    const ch = channelRef.current
    if (!ch) return
    router.push(
      `/chat?space=${encodeURIComponent(ch.spaceId)}&channel=${encodeURIComponent(ch.channelSlug)}&name=${encodeURIComponent('Nimue')}&space_name=${encodeURIComponent('Direct Messages')}&reserved=1`,
    )
  }, [router])

  // A spoken turn → emit the question + answer as a guardian card in the stage.
  const onHeard = useCallback(
    async (heard: string) => {
      const text = heard.trim()
      const ch = channelRef.current
      if (!text || !ch) return
      setThinking(true)
      const since = new Date().toISOString()
      try {
        await sendChannelMessage(ch.spaceId, ch.channelSlug, text)
      } catch {
        /* non-fatal */
      }
      const fast = await askLeo(text, { spaceId: ch.spaceId, channelSlug: ch.channelSlug })
        .then((r) => r.text?.trim() || '')
        .catch(() => '')
      let reply = fast
      if (!reply) {
        for (let i = 0; i < 6 && !reply; i++) {
          await new Promise((r) => setTimeout(r, 1500))
          try {
            const page = await loadHistory(ch, undefined, 4)
            const leoMsg = [...page.messages].reverse().find((m) => m.role === 'leo' && m.createdAt > since && m.text.trim())
            if (leoMsg) reply = leoMsg.text.trim()
          } catch {
            /* keep polling */
          }
        }
      }
      setThinking(false)
      // The answer is here — exhale from the status Delta back to the cards.
      setFocusDelta(false)
      const answered = reply || 'Your guardian didn’t answer that time — tap to open the thread and try again.'
      stage.emit({
        // UNIQUE id → every reply is its OWN card and ACCUMULATES (swipe the queue
        // left/right through the session's responses — a compact message viewer).
        id: `guardian-${Date.now()}`,
        kind: 'guardian',
        source: 'guardian:voice',
        eyebrow: `👼 NIMUE · YOU ASKED: ${text.slice(0, 42)}${text.length > 42 ? '…' : ''}`,
        title: '',
        body: answered,
        createdAt: Date.now(),
        ttlMs: 1000 * 60 * 90, // session responses persist ~90 min, then self-prune
        actions: [
          { label: 'OPEN THREAD ▸', kind: 'primary', run: openGuardianThread },
          { label: 'Minimize', kind: 'dismiss', run: () => {} },
        ],
      })
      if (reply) toggleSpeak(reply)
    },
    [stage, toggleSpeak, openGuardianThread],
  )

  const { listening, supported: dictationSupported, toggle: toggleDictation, stop: stopDictation } = useDictation(onHeard, {
    spaceId: channel?.spaceId,
  })

  // Hands-free relisten.
  const prevSpeaking = useRef(false)
  useEffect(() => {
    if (prevSpeaking.current && !speaking && autoRef.current && !listening) {
      const t = setTimeout(() => toggleDictation(), 350)
      return () => clearTimeout(t)
    }
    prevSpeaking.current = speaking
  }, [speaking, listening, toggleDictation])

  const phase: Phase = listening ? 'listening' : thinking ? 'thinking' : speaking ? 'speaking' : 'idle'
  const ring = RING[phase]

  async function haptic() {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({ style: ImpactStyle.Medium })
    } catch {
      /* web / unavailable */
    }
  }

  const onTapDelta = useCallback(() => {
    void haptic()
    setFocusDelta(true)
    if (!voiceEnabled || !dictationSupported) return
    if (speaking) return void toggleSpeak('')
    if (listening) return stopDictation()
    toggleDictation()
  }, [voiceEnabled, dictationSupported, speaking, listening, toggleSpeak, stopDictation, toggleDictation])

  function toggleFlag(key: string, cur: boolean, set: (v: boolean) => void) {
    const next = !cur
    set(next)
    try {
      window.localStorage.setItem(key, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  // ── Swipe handling for the card queue ────────────────────────────────────────
  // HORIZONTAL only. Vertical is reserved for SCROLLING the card body (a long
  // guardian reply). We deliberately do NOT dismiss on a vertical swipe — that
  // stole the scroll gesture (Ken: "scrolling down makes the card disappear").
  // Dismiss lives on the ✕ and the Minimize action; nav on ‹ › and h-swipe.
  const touch = useRef<{ x: number; y: number } | null>(null)
  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0]
    touch.current = { x: t.clientX, y: t.clientY }
  }
  function onTouchEnd(e: React.TouchEvent, _card: Card) {
    const s = touch.current
    touch.current = null
    if (!s) return
    const t = e.changedTouches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    // A committed HORIZONTAL swipe (dominant x, small y) pages the queue; anything
    // vertical falls through untouched so the content region scrolls normally.
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      void haptic()
      if (dx < 0) stage.next()
      else stage.prev()
    }
  }

  const current = stage.current
  const count = stage.cards.length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}>
      {/* Focal slot — a FIXED-height stage so the layout never jumps as you swipe
          between a tall image card, a short resume card, or the breathing Delta.
          Everything below stays put; cards/Delta center within this fixed box. */}
      <div style={{ position: 'relative', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', height: 'min(56vh, 440px)', justifyContent: 'center' }}>
        {current && !focusDelta ? (
          <CardView
            card={current}
            accent={KIND_ACCENT[current.kind]}
            count={count}
            index={stage.index}
            onDismiss={() => stage.dismiss(current.id)}
            onPrev={stage.prev}
            onNext={stage.next}
            onTouchStart={onTouchStart}
            onTouchEnd={(e) => onTouchEnd(e, current)}
            onOpenDetail={() => current.detailHref && nav(current.detailHref)}
          />
        ) : (
          <button
            type="button"
            onClick={onTapDelta}
            aria-label={voiceEnabled ? 'Talk to your guardian angel' : 'Pulse the delta'}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              width: 'min(42vh, 52vw, 220px)',
              maxWidth: 220,
              borderRadius: '50%',
              WebkitTapHighlightColor: 'transparent',
              boxShadow: `0 0 0 1px ${ring.color}22, 0 0 34px ${ring.color}${phase === 'idle' ? '22' : '55'}`,
              transition: 'box-shadow 300ms ease',
              animation: ring.pulse ? 'lcars-heartbeat 1.6s ease-in-out infinite' : 'lcars-fade-up 500ms ease-out both',
            }}
          >
            <StarfleetSacredSVG className="w-full h-auto" />
          </button>
        )}
      </div>

      {/* Presence + state — always shows the live voice phase (on either face). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.55rem', letterSpacing: '0.16em', color: channel ? 'var(--lcars-green)' : 'var(--lcars-text-muted)' }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: channel ? 'var(--lcars-green)' : 'var(--lcars-text-muted)', animation: channel ? 'lcars-heartbeat 2s ease-in-out infinite' : undefined }} />
        {channel ? 'NIMUE · CONNECTED' : 'WAKING NIMUE…'}
      </div>

      {/* When a card is shown, a small Delta pill keeps the voice line one tap away. */}
      {current && !focusDelta ? (
        <button
          type="button"
          onClick={onTapDelta}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0.4rem 0.9rem', borderRadius: 999,
            border: `1px solid ${ring.color}`, background: `${ring.color}18`, color: ring.color,
            fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.14em', cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
            animation: ring.pulse ? 'lcars-heartbeat 1.6s ease-in-out infinite' : undefined,
          }}
        >
          <span style={{ width: 16 }}><StarfleetSacredSVG className="w-full h-auto" /></span>
          {phase === 'idle' ? 'TALK TO NIMUE' : ring.label.toUpperCase()}
        </button>
      ) : (
        <div style={{ fontSize: '0.6rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: phase === 'idle' ? 'var(--lcars-text-muted)' : ring.color, minHeight: '0.9rem' }}>
          {voiceEnabled ? ring.label : 'Home'}
        </div>
      )}

      {/* Minimized-cards glyph — a dismissed card isn't gone, it minimizes to this
          little stacked-cards glyph. Tap it and the cards animate back up (fade-up).
          Always present while anything is minimized, so a card is never lost. */}
      {stage.dismissedCount > 0 && (
        <button
          type="button"
          onClick={stage.resurface}
          aria-label={`Bring back ${stage.dismissedCount} minimized card${stage.dismissedCount === 1 ? '' : 's'}`}
          title="Bring your cards back"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 7, padding: '0.34rem 0.7rem', borderRadius: 12,
            border: '1px solid rgba(153,204,255,0.28)', background: 'rgba(17,17,34,0.55)', color: 'var(--lcars-blue)',
            fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent', animation: 'lcars-heartbeat 2.6s ease-in-out infinite',
          }}
        >
          {/* mini stacked-cards glyph (renders reliably vs an emoji) */}
          <span style={{ position: 'relative', width: 16, height: 13, display: 'inline-block', flexShrink: 0 }}>
            <span style={{ position: 'absolute', left: 0, top: 3, width: 11, height: 8, borderRadius: 2, border: '1px solid var(--lcars-blue)', opacity: 0.45 }} />
            <span style={{ position: 'absolute', left: 4, top: 0, width: 11, height: 8, borderRadius: 2, border: '1px solid var(--lcars-blue)', background: 'rgba(10,10,20,0.9)' }} />
          </span>
          {stage.dismissedCount} ↑
        </button>
      )}

      {/* Controls: AUTO + voice/haptic (only meaningful when the mic exists). */}
      {dictationSupported && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => toggleFlag('nimue.deltaAuto', auto, setAuto)} aria-pressed={auto} style={chip(auto, 'var(--lcars-green)')}>
            {auto ? 'AUTO ●' : 'AUTO ○'}
          </button>
          <button type="button" onClick={() => toggleFlag('nimue.deltaGuardianVoice', voiceEnabled, setVoiceEnabled)} aria-pressed={voiceEnabled} style={chip(voiceEnabled, 'var(--lcars-amber)')}>
            {voiceEnabled ? '🎙 VOICE' : '○ VOICE'}
          </button>
        </div>
      )}
    </div>
  )
}

/** A single card in the focal slot: eyebrow · title · image/body · actions · dots. */
function CardView({
  card,
  accent,
  count,
  index,
  onDismiss,
  onPrev,
  onNext,
  onTouchStart,
  onTouchEnd,
  onOpenDetail,
}: {
  card: Card
  accent: string
  count: number
  index: number
  onDismiss: () => void
  onPrev: () => void
  onNext: () => void
  onTouchStart: (e: React.TouchEvent) => void
  onTouchEnd: (e: React.TouchEvent) => void
  onOpenDetail: () => void
}) {
  const primary = card.actions.find((a) => a.kind === 'primary')
  const others = card.actions.filter((a) => a.kind !== 'primary' && a.kind !== 'dismiss')
  return (
    <div
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{
        width: 'min(90vw, 420px)',
        // EVERY card is the full height of the focal slot. It used to be
        // maxHeight, so a one-line card and a long reply were different objects
        // and the controls under them moved. The stage is a screen, not a
        // shrink-wrap: fixed frame, content scrolls inside it.
        height: '100%',
        textAlign: 'left', // the shell centers everything; a message is not centered
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 18,
        border: `1px solid ${accent}44`,
        background: 'linear-gradient(180deg, rgba(17,17,34,0.86), rgba(10,10,20,0.92))',
        boxShadow: `0 0 0 1px ${accent}18, 0 10px 40px rgba(0,0,0,0.45), 0 0 34px ${accent}22`,
        overflow: 'hidden',
        animation: 'lcars-fade-up 320ms ease-out both',
        position: 'relative',
      }}
    >
      {/* accent spine */}
      <div style={{ height: 4, background: `linear-gradient(90deg, ${accent}, transparent)` }} />

      {/* dismiss ✕ */}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss card"
        style={{ position: 'absolute', top: 10, right: 10, width: 26, height: 26, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.06)', color: 'var(--lcars-text-muted)', fontSize: '0.8rem', cursor: 'pointer', lineHeight: 1, WebkitTapHighlightColor: 'transparent' }}
      >
        ✕
      </button>

      {card.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.imageUrl} alt={card.title || ''} onClick={onOpenDetail} style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block', flexShrink: 0, cursor: 'pointer', background: '#0a0a14' }} />
      )}

      {/* content region — scrolls within the card's fixed frame */}
      <div style={{ padding: '0.9rem 1rem 0.6rem', flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
        {card.eyebrow && (
          <div style={{ fontSize: '0.56rem', letterSpacing: '0.14em', fontWeight: 700, color: accent, marginBottom: 6, textTransform: 'uppercase' }}>{card.eyebrow}</div>
        )}
        {card.title && (
          <h2 onClick={onOpenDetail} style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--lcars-amber)', lineHeight: 1.25, cursor: card.detailHref ? 'pointer' : 'default' }}>{card.title}</h2>
        )}
        {card.body && (
          // The same renderer the chat thread uses, so a reply on the stage reads
          // exactly like a reply in the thread — **bold** is bold, lists are
          // lists, links are tappable. It was a raw <p>, so LEO's markdown
          // arrived as literal asterisks. No collapse: this region scrolls.
          <div style={{ marginTop: card.title ? 6 : 0, fontSize: '0.82rem', lineHeight: 1.5, color: '#cdd6f4' }}>
            <ChatMarkdown text={card.body} collapse={false} />
          </div>
        )}

      </div>

      {/* Action bar — PINNED under the scroll region. It used to sit at the end
          of the scrolling content, which put LISTEN below the fold of a long
          reply: the one control you want for a long answer was the one you had
          to read the whole answer to reach. */}
      <div style={{ flexShrink: 0, borderTop: '1px solid rgba(255,255,255,0.07)', padding: '0.6rem 1rem 0.7rem' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {primary && (
            <button
              type="button"
              onClick={() => void primary.run()}
              style={{ flex: 1, padding: '0.6rem 0.9rem', borderRadius: 999, border: 'none', background: accent, color: '#0a0a14', fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.14em', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
            >
              {primary.label}
            </button>
          )}
          {others.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => void a.run()}
              style={{ padding: '0.6rem 0.8rem', borderRadius: 999, border: `1px solid ${accent}55`, background: 'transparent', color: accent, fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.12em', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
            >
              {a.label}
            </button>
          ))}
          {/* Read-aloud — restores the Listen control the original HomeReaderWidget
              carried, now on EVERY text card (Daily Bread, DMs, guardian replies).
              Self-stops when the card body changes, so it never outlives its card. */}
          {card.body && <ReadAloudButton text={card.body} label="LISTEN" feminine />}
        </div>
      </div>

      {/* Navigation — discreet ‹ › flanking the stack dots. Only with a queue. */}
      {count > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '0 0 12px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={onPrev}
            disabled={index <= 0}
            aria-label="Previous card"
            style={navBtn(accent, index <= 0)}
          >
            ‹
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            {Array.from({ length: count }).map((_, i) => (
              <span key={i} style={{ width: i === index ? 16 : 6, height: 6, borderRadius: 999, background: i === index ? accent : 'rgba(255,255,255,0.18)', transition: 'width 200ms ease' }} />
            ))}
          </div>
          <button
            type="button"
            onClick={onNext}
            disabled={index >= count - 1}
            aria-label="Next card"
            style={navBtn(accent, index >= count - 1)}
          >
            ›
          </button>
        </div>
      )}
    </div>
  )
}

function navBtn(accent: string, disabled: boolean): React.CSSProperties {
  return {
    width: 26,
    height: 26,
    borderRadius: '50%',
    border: `1px solid ${disabled ? 'rgba(255,255,255,0.12)' : `${accent}66`}`,
    background: 'transparent',
    color: disabled ? 'rgba(255,255,255,0.2)' : accent,
    fontSize: '1rem',
    lineHeight: 1,
    fontWeight: 700,
    cursor: disabled ? 'default' : 'pointer',
    WebkitTapHighlightColor: 'transparent',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 2,
  }
}

function chip(active: boolean, color: string): React.CSSProperties {
  return {
    padding: '0.25rem 0.6rem',
    height: 26,
    borderRadius: 999,
    border: `1px solid ${active ? color : 'rgba(153,204,255,0.3)'}`,
    background: active ? `${color}22` : 'transparent',
    color: active ? color : 'var(--lcars-text-muted)',
    fontSize: '0.52rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    cursor: 'pointer',
  }
}
