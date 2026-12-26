import { Fragment, type ReactNode } from 'react'
import type { SourceCitation } from '../../types'

interface MessageContentProps {
  content: string
  sources?: SourceCitation[]
  activeSourceId: number | null
  onCitationClick: (sourceId: number) => void
}

function renderInline(
  text: string,
  validSourceIds: Set<number>,
  activeSourceId: number | null,
  onCitationClick: (id: number) => void,
  keyPrefix: string,
): ReactNode[] {
  // Split on inline citations like [1], [2], and simple **bold** or `code`
  const tokenRegex = /(\[\d+(?:\s*,\s*\d+)*\]|\*\*[^*]+\*\*|`[^`]+`)/g
  const parts = text.split(tokenRegex)

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`

    const citationMatch = part.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
    if (citationMatch) {
      const ids = citationMatch[1].split(',').map((n) => Number(n.trim())).filter((id) => validSourceIds.has(id))
      if (ids.length > 0) {
        return (
          <Fragment key={key}>
            {ids.map((id) => {
              const isActive = activeSourceId === id;
              return (
                <button
                  key={`${key}-${id}`}
                  type="button"
                  onClick={() => onCitationClick(id)}
                  title={`Inspect source ${id}`}
                  className={`mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-0.5 items-center justify-center rounded-md px-1 align-middle text-[10px] font-semibold transition-all ${
                    isActive
                      ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
                      : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                  }`}>
                  {id}
                </button>
              );
            })}
          </Fragment>
        );
      }
      return <Fragment key={key}>{part}</Fragment>
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-zinc-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      )
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.88em] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
        >
          {part.slice(1, -1)}
        </code>
      )
    }

    return <Fragment key={key}>{part}</Fragment>
  })
}

export function MessageContent({
  content,
  sources = [],
  activeSourceId,
  onCitationClick,
}: MessageContentProps) {
  const validSourceIds = new Set(sources.map((s) => s.id))
  const lines = content.split(/\r?\n/)

  const blocks: ReactNode[] = []
  let listItems: { type: 'ul' | 'ol'; items: string[] } | null = null

  const flushList = (keyIdx: number) => {
    if (!listItems) return
    const current = listItems
    listItems = null

    if (current.type === 'ul') {
      blocks.push(
        <ul
          key={`list-${keyIdx}`}
          className="my-2 list-disc space-y-1 pl-5 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200"
        >
          {current.items.map((item, idx) => (
            <li key={idx}>
              {renderInline(
                item,
                validSourceIds,
                activeSourceId,
                onCitationClick,
                `ul-${keyIdx}-${idx}`,
              )}
            </li>
          ))}
        </ul>,
      )
    } else {
      blocks.push(
        <ol
          key={`list-${keyIdx}`}
          className="my-2 list-decimal space-y-1 pl-5 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200"
        >
          {current.items.map((item, idx) => (
            <li key={idx}>
              {renderInline(
                item,
                validSourceIds,
                activeSourceId,
                onCitationClick,
                `ol-${keyIdx}-${idx}`,
              )}
            </li>
          ))}
        </ol>,
      )
    }
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim()
    if (!line) {
      flushList(idx)
      return
    }

    const bulletMatch = line.match(/^[-*]\s+(.*)$/)
    if (bulletMatch) {
      if (!listItems || listItems.type !== 'ul') {
        flushList(idx)
        listItems = { type: 'ul', items: [] }
      }
      listItems.items.push(bulletMatch[1])
      return
    }

    const orderedMatch = line.match(/^\d+\.\s+(.*)$/)
    if (orderedMatch) {
      if (!listItems || listItems.type !== 'ol') {
        flushList(idx)
        listItems = { type: 'ol', items: [] }
      }
      listItems.items.push(orderedMatch[1])
      return
    }

    flushList(idx)
    blocks.push(
      <p
        key={`p-${idx}`}
        className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-200"
      >
        {renderInline(
          line,
          validSourceIds,
          activeSourceId,
          onCitationClick,
          `p-${idx}`,
        )}
      </p>,
    )
  })

  flushList(lines.length)

  return <div className="space-y-2">{blocks}</div>
}
