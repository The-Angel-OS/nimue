'use client'

/**
 * MarkdownView — renders Work markdown in the reading theme (mirrors Core's
 * Answer53 reader: Orbitron headings, Rajdhani body, high-contrast text).
 *
 * react-markdown + remark-gfm (tables, strikethrough, task lists). Relative
 * media URLs are absolutized against the active enterprise via absUrl() so
 * images resolve from Nimue's https://localhost origin; images open in the
 * zoomable Lightbox.
 */

import React from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { absUrl } from '@/lib/payload-client'
import { ZoomImage } from '@/components/Lightbox'

const link = 'var(--lcars-blue)'
const amber = 'var(--lcars-amber)'
const body = 'rgba(245,242,240,0.92)'
const head = "var(--font-orbitron), 'Orbitron', sans-serif"
const prose = "var(--font-rajdhani), 'Rajdhani', system-ui, sans-serif"

export function MarkdownView({ body: text }: { body: string }) {
  return (
    <div style={{ fontFamily: prose, fontSize: '1.05rem', lineHeight: 1.72, color: body }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h1 style={{ fontFamily: head, fontSize: '1.6rem', fontWeight: 700, color: amber, letterSpacing: '0.03em', margin: '1.5rem 0 0.8rem', paddingBottom: '0.5rem', borderBottom: '2px solid rgba(245,166,35,0.27)' }} {...p} />,
          h2: (p) => <h2 style={{ fontFamily: head, fontSize: '1.28rem', fontWeight: 700, color: amber, letterSpacing: '0.02em', margin: '1.6rem 0 0.7rem' }} {...p} />,
          h3: (p) => <h3 style={{ fontFamily: head, fontSize: '1.1rem', fontWeight: 700, color: 'var(--lcars-lavender)', margin: '1.3rem 0 0.5rem' }} {...p} />,
          h4: (p) => <h4 style={{ fontFamily: head, fontSize: '1rem', fontWeight: 700, color: 'var(--lcars-blue)', margin: '1.1rem 0 0.4rem' }} {...p} />,
          p: (p) => <p style={{ margin: '0 0 1rem' }} {...p} />,
          a: ({ href, ...p }) => (
            <a href={href} target="_blank" rel="noreferrer" style={{ color: link, textDecoration: 'underline', textUnderlineOffset: 2 }} {...p} />
          ),
          strong: (p) => <strong style={{ color: amber, fontWeight: 700 }} {...p} />,
          em: (p) => <em style={{ color: 'var(--lcars-lavender)' }} {...p} />,
          ul: (p) => <ul style={{ margin: '0.6rem 0 1rem', paddingLeft: '1.4rem', listStyle: 'disc' }} {...p} />,
          ol: (p) => <ol style={{ margin: '0.6rem 0 1rem', paddingLeft: '1.5rem' }} {...p} />,
          li: (p) => <li style={{ margin: '0.3rem 0' }} {...p} />,
          blockquote: (p) => (
            <blockquote
              style={{ margin: '1rem 0', padding: '0.5rem 0.95rem', borderLeft: '4px solid rgba(245,166,35,0.5)', color: 'rgba(245,242,240,0.72)', fontStyle: 'italic' }}
              {...p}
            />
          ),
          hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(245,166,35,0.2)', margin: '1.6rem 0' }} />,
          code: ({ children, className, ...p }) => {
            const isBlock = className?.includes('language-')
            if (isBlock) {
              return (
                <pre style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(245,166,35,0.2)', borderRadius: 8, padding: '0.85rem', overflowX: 'auto', margin: '1rem 0' }}>
                  <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.85rem', color: 'var(--lcars-green)' }}>{children}</code>
                </pre>
              )
            }
            return (
              <code style={{ background: 'rgba(0,0,0,0.3)', padding: '0.1rem 0.4rem', borderRadius: 4, fontFamily: 'ui-monospace, monospace', fontSize: '0.85em', color: 'var(--lcars-green)' }} {...p}>
                {children}
              </code>
            )
          },
          pre: (p) => <>{p.children}</>,
          table: (p) => (
            <div style={{ overflowX: 'auto', margin: '1rem 0' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.9rem' }} {...p} />
            </div>
          ),
          th: (p) => <th style={{ borderBottom: '2px solid rgba(245,166,35,0.3)', padding: '0.45rem 0.6rem', textAlign: 'left', color: amber, fontFamily: head, fontSize: '0.78rem', letterSpacing: '0.04em' }} {...p} />,
          td: (p) => <td style={{ borderBottom: '1px solid rgba(245,166,35,0.1)', padding: '0.45rem 0.6rem', verticalAlign: 'top' }} {...p} />,
          img: ({ src, alt }) => (
            <ZoomImage src={src ? absUrl(String(src)) : ''} alt={alt} style={{ maxWidth: '100%', borderRadius: 8, margin: '0.9rem 0' }} />
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
