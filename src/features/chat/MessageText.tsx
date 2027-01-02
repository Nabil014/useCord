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
    <div className="code my-1.5 rounded-lg border border-line bg-side whitespace-normal">
      <div className="flex items-center justify-between border-b border-line py-0.5 pr-1 pl-3 text-xs text-dim"><span>{lang ?? 'código'}</span>
        <button data-slot="button" type="button" aria-label="Copiar código" className="min-h-7 rounded-sm px-2 font-semibold hover:bg-high hover:text-ink pointer-coarse:min-h-11" onClick={copy}>{copied || 'Copiar'}</button></div>
      <pre tabIndex={0} className="max-h-90 overflow-auto px-3 py-2.5 text-sm whitespace-pre [overflow-wrap:normal]"><code>{code}</code></pre>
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
    if (part.kind === 'code') return <code key={i} className="rounded-sm bg-raised px-1.5 py-px text-[.9em]">{part.text}</code>
    if (part.kind === 'mention') return <b key={i} className="mention rounded-sm bg-mention px-1 font-semibold text-ink">{part.text}</b>
    return <a key={i} className="underline underline-offset-2" href={part.text} target="_blank" rel="noreferrer noopener">{part.text}</a>
  })
}

export function draw(blocks: Block[]): ReactNode {
  return blocks.map((block, i) => {
    if (block.kind === 'text') return <Fragment key={i}>{inline(block.children)}</Fragment>
    if (block.kind === 'code') return <CodeBlock key={i} code={block.text} lang={block.lang} />
    if (block.kind === 'quote') return <blockquote key={i} className="my-1 border-l-3 border-field pl-3">{draw(block.children)}</blockquote>
    const items = block.items.map((item, n) => <li key={n}>{inline(item)}</li>)
    return block.start === null ? <ul key={i} className="my-1 list-disc pl-6">{items}</ul> : <ol key={i} className="my-1 list-decimal pl-6" start={block.start}>{items}</ol>
  })
}

/** Several pictures sit side by side, smaller than one alone. */
export function Attachment({ file, several }: { file: Attached; several: boolean }) {
  const media = 'block rounded-lg ' + (several ? 'max-h-60 max-w-60' : 'max-h-90 max-w-[min(480px,100%)]')
  const url = '/api/files/' + file.id
  if (file.mime === TRANSCRIPT_MIME) return <TranscriptCard file={file} />
  if (/^image\/(png|jpeg|gif|webp)$/.test(file.mime)) {
    return <a href={url} target="_blank" rel="noreferrer" className={several ? 'w-min min-w-min max-w-full' : undefined}><img src={url} alt={file.name} loading="lazy" className={media} /></a>
  }
  if (/^video\/(mp4|webm)$/.test(file.mime)) return <video src={url} controls preload="metadata" className={media} />
  return <a className="inline-flex max-w-full items-center gap-3 rounded-lg border border-line bg-side px-3.5 py-3 font-semibold hover:bg-raised" href={url} download={file.name}><Icon name="file" /><span className="min-w-0 wrap-anywhere">{file.name}</span> <small className="whitespace-nowrap">{size(file.size)}</small></a>
}
