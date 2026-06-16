'use client'

/**
 * MarkdownView — renders Work markdown in the LCARS reading theme.
 *
 * react-markdown + remark-gfm (tables, strikethrough, task lists). Relative
 * media URLs in the markdown are absolutized against the active enterprise via
 * absUrl() so images resolve from Nimue's https://localhost origin.
 */

import React from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { absUrl } from '@/lib/payload-client'

const link = 'var(--lcars-blue)'
const heading = 'var(--lcars-amber)'
const text = '#d7deef'

export function MarkdownView({ body }: { body: string }) {
  return (
    <div style={{ fontSize: '0.92rem', lineHeight: 1.7, color: text }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: heading, letterSpacing: '0.04em', margin: '1.4rem 0 0.7rem' }} {...p} />,
          h2: (p) => <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: heading, margin: '1.3rem 0 0.6rem' }} {...p} />,
          h3: (p) => <h3 style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--lcars-peach)', margin: '1.1rem 0 0.5rem' }} {...p} />,
          h4: (p) => <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--lcars-lavender)', margin: '1rem 0 0.4rem' }} {...p} />,
          p: (p) => <p style={{ margin: '0.7rem 0' }} {...p} />,
          a: ({ href, ...p }) => (
            <a href={href} target="_blank" rel="noreferrer" style={{ color: link, textDecoration: 'underline' }} {...p} />
          ),
          strong: (p) => <strong style={{ color: '#f0f3ff', fontWeight: 700 }} {...p} />,
          em: (p) => <em style={{ color: 'var(--lcars-peach)' }} {...p} />,
          ul: (p) => <ul style={{ margin: '0.6rem 0', paddingLeft: '1.3rem', listStyle: 'square' }} {...p} />,
          ol: (p) => <ol style={{ margin: '0.6rem 0', paddingLeft: '1.4rem' }} {...p} />,
          li: (p) => <li style={{ margin: '0.25rem 0' }} {...p} />,
          blockquote: (p) => (
            <blockquote
              style={{ margin: '0.9rem 0', padding: '0.5rem 0.9rem', borderLeft: '3px solid var(--lcars-lavender)', background: 'rgba(204,153,204,0.07)', color: '#c8cfe6', fontStyle: 'italic' }}
              {...p}
            />
          ),
          hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(245,166,35,0.18)', margin: '1.4rem 0' }} />,
          code: ({ children, ...p }) => (
            <code style={{ background: 'rgba(150,160,220,0.14)', padding: '0.1rem 0.35rem', borderRadius: 4, fontSize: '0.85em', color: '#e9ecff' }} {...p}>
              {children}
            </code>
          ),
          pre: (p) => (
            <pre style={{ background: 'rgba(10,10,20,0.7)', border: '1px solid rgba(245,166,35,0.14)', borderRadius: 8, padding: '0.8rem', overflowX: 'auto', fontSize: '0.8rem', margin: '0.9rem 0' }} {...p} />
          ),
          table: (p) => (
            <div style={{ overflowX: 'auto', margin: '0.9rem 0' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.82rem' }} {...p} />
            </div>
          ),
          th: (p) => <th style={{ border: '1px solid rgba(245,166,35,0.2)', padding: '0.4rem 0.55rem', textAlign: 'left', color: 'var(--lcars-amber)', background: 'rgba(245,166,35,0.07)' }} {...p} />,
          td: (p) => <td style={{ border: '1px solid rgba(245,166,35,0.12)', padding: '0.4rem 0.55rem' }} {...p} />,
          img: ({ src, alt }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src ? absUrl(String(src)) : ''} alt={alt || ''} style={{ maxWidth: '100%', borderRadius: 8, margin: '0.8rem 0' }} />
          ),
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  )
}
