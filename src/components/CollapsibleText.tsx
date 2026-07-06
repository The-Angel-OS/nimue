'use client'

/**
 * CollapsibleText — compacts long chat messages behind a "Show more" toggle,
 * mirroring the Core/Merlin console cleanup. Short messages render as-is; long
 * ones clamp to a preview with an inline expand/collapse control so a wall of
 * text (a LEO tool dump, a pasted block) doesn't dominate the thread.
 */
import { useState } from 'react'

const LIMIT = 600 // chars before we collapse

export function CollapsibleText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  if (text.length <= LIMIT) return <>{text}</>

  const shown = expanded ? text : text.slice(0, LIMIT).trimEnd() + '…'
  return (
    <>
      {shown}{' '}
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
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
    </>
  )
}
