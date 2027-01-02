// What someone wrote, drawn: its format, its code and its files.
import { Fragment, useState, type ReactNode } from 'react'
import type { Attached } from '../../../shared/schema.ts'
import { TRANSCRIPT_MIME } from '../../../shared/transcription.ts'
import { size } from '../../lib/api.ts'
import { Icon } from '../../ui/Icon.tsx'
import { TranscriptCard } from '../transcription/index.ts'
import type { Block, Inline } from './format.ts'

function CodeBlock({ code, lang }: { code: string; lang?: string | undefined }) {
  const [copied, setCopied] = useState('')
  const copy = () => navigator.clipboard.writeText(code).then(() => 'Copiado', () => 'No se pudo copiar').then((result) => {
    setCopied(result)
    setTimeout(() => setCopied(''), 2000)
  })
  return (
    <div className="code">
      <div><span>{lang ?? 'código'}</span><button type="button" aria-label="Copiar código" onClick={copy}>{copied || 'Copiar'}</button></div>
      <pre tabIndex={0}><code>{code}</code></pre>
    </div>
  )
}

const TAGS = { bold: 'strong', italic: 'em', strike: 's' } as const

function inline(parts: Inline[]): ReactNode {
  return parts.map((part, i) => {
    if (typeof part === 'string') return part
    if ('children' in part) {
      const Tag = TAGS[part.kind]
      return <Tag key={i}>{inline(part.children)}</Tag>
    }
    if (part.kind === 'code') return <code key={i}>{part.text}</code>
    if (part.kind === 'mention') return <b key={i} className="mention">{part.text}</b>
    return <a key={i} href={part.text} target="_blank" rel="noreferrer noopener">{part.text}</a>
  })
}

export function draw(blocks: Block[]): ReactNode {
  return blocks.map((block, i) => {
    if (block.kind === 'text') return <Fragment key={i}>{inline(block.children)}</Fragment>
    if (block.kind === 'code') return <CodeBlock key={i} code={block.text} lang={block.lang} />
    if (block.kind === 'quote') return <blockquote key={i}>{draw(block.children)}</blockquote>
    const items = block.items.map((item, n) => <li key={n}>{inline(item)}</li>)
    return block.start === null ? <ul key={i}>{items}</ul> : <ol key={i} start={block.start}>{items}</ol>
  })
}

export function Attachment({ file }: { file: Attached }) {
  const url = '/api/files/' + file.id
  if (file.mime === TRANSCRIPT_MIME) return <TranscriptCard file={file} />
  if (/^image\/(png|jpeg|gif|webp)$/.test(file.mime)) {
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={file.name} loading="lazy" /></a>
  }
  if (/^video\/(mp4|webm)$/.test(file.mime)) return <video src={url} controls preload="metadata" />
  return <a className="file" href={url} download={file.name}><Icon name="file" /><span>{file.name}</span> <small>{size(file.size)}</small></a>
}
