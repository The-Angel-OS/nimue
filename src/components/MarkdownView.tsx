'use client'

/**
 * MarkdownView — renders Work markdown in Core's READING theme (see Core's
 * BookReader/SoulViewer): Georgia serif body, cream-on-near-black, gold (#C4956A)
 * accents, verse-number gold, drop-cap-free clean measure. Reader-only (both
 * modes of works/read); LCARS is retained for the app's nav chrome, not the
 * reading surface — this is the "conform the reader to Core" pass.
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

// Core's reading palette (src/components/Library/BookReader.tsx).
const gold = '#C4956A'
const cream = '#f5f2f0'
const bodyText = '#f5f2f0d9'
const serif = 'Georgia, "Iowan Old Style", "Times New Roman", serif'

export function MarkdownView({ body: text }: { body: string }) {
  return (
    <div style={{ fontFamily: serif, fontSize: '1.0625rem', lineHeight: 1.75, color: bodyText }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h1 style={{ fontFamily: serif, fontSize: '1.55rem', fontWeight: 600, color: cream, letterSpacing: '-0.01em', lineHeight: 1.2, margin: '1.4rem 0 0.8rem' }} {...p} />,
          h2: (p) => <h2 style={{ fontFamily: serif, fontSize: '1.3rem', fontWeight: 600, color: cream, letterSpacing: '-0.01em', margin: '1.5rem 0 0.7rem' }} {...p} />,
          h3: (p) => <h3 style={{ fontFamily: serif, fontSize: '1.12rem', fontWeight: 600, color: cream, margin: '1.3rem 0 0.5rem' }} {...p} />,
          h4: (p) => <h4 style={{ fontFamily: serif, fontSize: '1rem', fontWeight: 600, color: 'rgba(245,242,240,0.85)', margin: '1.1rem 0 0.4rem' }} {...p} />,
          p: (p) => <p style={{ margin: '0 0 1.15rem' }} {...p} />,
          a: ({ href, ...p }) => (
            <a href={href} target="_blank" rel="noreferrer" style={{ color: gold, textDecoration: 'underline', textUnderlineOffset: 2 }} {...p} />
          ),
          strong: (p) => <strong style={{ color: gold, fontWeight: 700 }} {...p} />,
          em: (p) => <em style={{ fontStyle: 'italic' }} {...p} />,
          ul: (p) => <ul style={{ margin: '0.6rem 0 1.15rem', paddingLeft: '1.4rem', listStyle: 'disc' }} {...p} />,
          ol: (p) => <ol style={{ margin: '0.6rem 0 1.15rem', paddingLeft: '1.5rem' }} {...p} />,
          li: (p) => <li style={{ margin: '0.3rem 0' }} {...p} />,
          blockquote: (p) => (
            <blockquote
              style={{ margin: '1rem 0', padding: '0.5rem 0.95rem', borderLeft: `4px solid ${gold}80`, color: 'rgba(245,242,240,0.72)', fontStyle: 'italic' }}
              {...p}
            />
          ),
          hr: () => <hr style={{ border: 'none', borderTop: `1px solid ${gold}33`, margin: '1.6rem 0' }} />,
          code: ({ children, className, ...p }) => {
            const isBlock = className?.includes('language-')
            if (isBlock) {
              return (
                <pre style={{ background: 'rgba(0,0,0,0.45)', border: `1px solid ${gold}33`, borderRadius: 8, padding: '0.85rem', overflowX: 'auto', margin: '1rem 0' }}>
                  <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.85rem', color: 'rgba(245,242,240,0.9)' }}>{children}</code>
                </pre>
              )
            }
            return (
              <code style={{ background: 'rgba(0,0,0,0.3)', padding: '0.1rem 0.4rem', borderRadius: 4, fontFamily: 'ui-monospace, monospace', fontSize: '0.85em', color: gold }} {...p}>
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
          th: (p) => <th style={{ borderBottom: `2px solid ${gold}4d`, padding: '0.45rem 0.6rem', textAlign: 'left', color: cream, fontFamily: serif, fontWeight: 600, fontSize: '0.9rem' }} {...p} />,
          td: (p) => <td style={{ borderBottom: `1px solid ${gold}1a`, padding: '0.45rem 0.6rem', verticalAlign: 'top' }} {...p} />,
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
