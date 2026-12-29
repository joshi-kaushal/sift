import { Fragment, memo, type ReactNode } from 'react'

// User text stays in React text nodes. Only these fixed tags can be emitted.
const styles = { '*': 'strong', _: 'em', '~': 's' } as const
type Marker = keyof typeof styles
type Frame = { marker?: Marker; parts: ReactNode[] }
const boundary = /[\p{L}\p{N}]/u

function inline(text: string, leaf: (value: string) => ReactNode) {
  const root: Frame = { parts: [] }
  const stack = [root]
  let start = 0
  function flush(end: number) {
    if (end > start)
      stack.at(-1)!.parts.push(<Fragment key={start}>{leaf(text.slice(start, end))}</Fragment>)
    start = end + 1
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '`') {
      const end = text.indexOf('`', i + 1)
      if (end < 0) break
      if (end === i + 1) {
        i = end
        continue
      }
      flush(i)
      stack.at(-1)!.parts.push(
        <code className="message-code" key={i}>
          {leaf(text.slice(i + 1, end))}
        </code>,
      )
      i = end
      start = end + 1
      continue
    }
    if (char !== '*' && char !== '_' && char !== '~') continue
    const prev = text[i - 1] ?? ''
    const next = text[i + 1] ?? ''
    const frame = stack.at(-1)!
    if (
      frame.marker === char &&
      frame.parts.length + i - start > 0 &&
      !/\s/.test(prev) &&
      !boundary.test(next)
    ) {
      flush(i)
      stack.pop()
      const Tag = styles[char]
      stack.at(-1)!.parts.push(<Tag key={i}>{frame.parts}</Tag>)
    } else if (
      next &&
      next !== char &&
      !/\s/.test(next) &&
      !boundary.test(prev) &&
      !stack.some((f) => f.marker === char)
    ) {
      flush(i)
      stack.push({ marker: char, parts: [] })
    }
  }
  flush(text.length)
  while (stack.length > 1) {
    const frame = stack.pop()!
    stack.at(-1)!.parts.push(frame.marker, frame.parts)
  }
  return root.parts
}

export const Highlight = memo(function Highlight({ text, term }: { text: string; term: string }) {
  if (!term || !text.toLowerCase().includes(term.toLowerCase())) return text
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text
    .split(new RegExp('(' + literal + ')', 'iu'))
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))
})

export const Formatted = memo(function Formatted({
  text,
  term = '',
  names,
}: {
  text: string
  term?: string
  names?: Map<string, string>
}) {
  const highlight = (value: string) => (term ? <Highlight text={value} term={term} /> : value)
  const leaf = (value: string) =>
    !names?.size
      ? highlight(value)
      : value.split(/(@\d+\b)/g).map((part, i) =>
          names.has(part) ? (
            <strong key={i} className="mention-name">
              @{names.get(part)}
            </strong>
          ) : (
            <Fragment key={i}>{highlight(part)}</Fragment>
          ),
        )
  if (!/[*_~`]|^(?:>|-) /m.test(text)) return leaf(text)
  return text.split(/(```[\s\S]*?```)/g).map((chunk, i) =>
    i % 2 ? (
      <code key={i} className="message-code">
        {highlight(chunk.slice(3, -3))}
      </code>
    ) : (
      <Fragment key={i}>
        {chunk.split('\n').map((line, j) => {
          const quote = line.startsWith('> ')
          const bullet = /^[-*] /.test(line)
          const content = inline(quote || bullet ? line.slice(2) : line, leaf)
          return (
            <Fragment key={j}>
              {j > 0 && '\n'}
              {quote ? (
                <span className="message-quotation">{content}</span>
              ) : (
                <>
                  {bullet && '• '}
                  {content}
                </>
              )}
            </Fragment>
          )
        })}
      </Fragment>
    ),
  )
})
