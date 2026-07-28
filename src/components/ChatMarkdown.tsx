'use client'

/**
 * ChatMarkdown — renders a chat message as markdown at BUBBLE scale (compact,
 * inherits the bubble's color + size), so LEO's **bold**, lists, `code`, and
 * links render as rich text instead of raw stars. This replaces the plain-text
 * CollapsibleText in the thread.
 *
 * Distinct from MarkdownView (the Work READER theme — Georgia serif, cream). A
 * chat bubble needs tight margins and the bubble's own foreground color, not a
 * reading surface. Long messages collapse via a CSS max-height clamp (+ fade +
 * Show more) so we never slice markdown mid-token and break its syntax.
 *
 * react-markdown + remark-gfm are already deps (used by the reader).
 */
import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const COLLAPSE_CHARS = 600 // above this, clamp height until expanded
const COLLAPSED_MAXHEIGHT = 220 // px

const components: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  p: (p) => <p style={{ margin: '0 0 0.5rem' }} {...p} />,
  strong: (p) => <strong style={{ fontWeight: 700 }} {...p} />,
  em: (p) => <em style={{ fontStyle: 'italic' }} {...p} />,
  a: ({ href, ...p }) => (
    <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--lcars-blue, #7fb0ff)', textDecoration: 'underline', textUnderlineOffset: 2, wordBreak: 'break-word' }} {...p} />
  ),
  ul: (p) => <ul style={{ margin: '0.3rem 0 0.5rem', paddingLeft: '1.2rem', listStyle: 'disc' }} {...p} />,
  ol: (p) => <ol style={{ margin: '0.3rem 0 0.5rem', paddingLeft: '1.35rem' }} {...p} />,
  li: (p) => <li style={{ margin: '0.15rem 0' }} {...p} />,
  h1: (p) => <div style={{ fontWeight: 700, fontSize: '1.05em', margin: '0.4rem 0 0.3rem' }} {...p} />,
  h2: (p) => <div style={{ fontWeight: 700, fontSize: '1.02em', margin: '0.4rem 0 0.3rem' }} {...p} />,
  h3: (p) => <div style={{ fontWeight: 700, margin: '0.35rem 0 0.25rem' }} {...p} />,
  h4: (p) => <div style={{ fontWeight: 700, margin: '0.35rem 0 0.25rem' }} {...p} />,
  blockquote: (p) => (
    <blockquote style={{ margin: '0.4rem 0', padding: '0.15rem 0.7rem', borderLeft: '3px solid rgba(153,204,255,0.4)', color: 'inherit', opacity: 0.85, fontStyle: 'italic' }} {...p} />
  ),
  hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(153,204,255,0.2)', margin: '0.6rem 0' }} />,
  code: ({ children, className }) => {
    const isBlock = className?.includes('language-')
    if (isBlock) {
      return (
        <pre style={{ background: 'rgba(0,0,0,0.35)', borderRadius: 6, padding: '0.6rem', overflowX: 'auto', margin: '0.4rem 0' }}>
          <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.82em' }}>{children}</code>
        </pre>
      )
    }
    return (
      <code style={{ background: 'rgba(0,0,0,0.25)', padding: '0.05rem 0.3rem', borderRadius: 4, fontFamily: 'ui-monospace, monospace', fontSize: '0.85em' }}>
        {children}
      </code>
    )
  },
  pre: (p) => <>{p.children}</>,
  table: (p) => (
    <div style={{ overflowX: 'auto', margin: '0.4rem 0' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.9em' }} {...p} />
    </div>
  ),
  th: (p) => <th style={{ borderBottom: '2px solid rgba(153,204,255,0.35)', padding: '0.3rem 0.45rem', textAlign: 'left', fontWeight: 600 }} {...p} />,
  td: (p) => <td style={{ borderBottom: '1px solid rgba(153,204,255,0.15)', padding: '0.3rem 0.45rem', verticalAlign: 'top' }} {...p} />,
}

export function ChatMarkdown({ text, collapse = true }: { text: string; collapse?: boolean }) {
  const [expanded, setExpanded] = useState(false)
  // A surface that already scrolls (the card stage) wants the whole message, not
  // a clamp with a Show-more inside a scroll region.
  const long = collapse && text.length > COLLAPSE_CHARS

  return (
    <div style={{ position: 'relative' }}>
      <div
        style={
          long && !expanded
            ? { maxHeight: COLLAPSED_MAXHEIGHT, overflow: 'hidden', position: 'relative', maskImage: 'linear-gradient(to bottom, #000 65%, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, #000 65%, transparent)' }
            : undefined
        }
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {text}
        </ReactMarkdown>
      </div>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          style={{
            background: 'none',
            border: 'none',
            padding: '2px 0 0',
            margin: 0,
            font: 'inherit',
            fontWeight: 700,
            color: 'var(--lcars-blue, #7fb0ff)',
            cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}
