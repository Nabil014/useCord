// The room's board: what has to be done, what is going on and what is finished.
import { useState, type FormEvent } from 'react'
import { COLUMNS, type Card, type Column, type MeetingTask } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field, box } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

const ORDER = Object.keys(COLUMNS) as Column[]
const MIME = 'application/x-usecord-card'

export function Cards({ channelId, cards, pending, nameOf }: { channelId: string; cards: Card[]; pending: MeetingTask[]; nameOf: (id: string) => string }) {
  const [over, setOver] = useState<Column | null>(null)
  const [editing, setEditing] = useState<Card | null>(null)
  const [error, setError] = useState('')
  const act = (work: Promise<unknown>) => work.then(() => setError(''), (e) => setError(messageOf(e)))
  const move = (id: string, column: Column) => act(api('/cards/' + id, { method: 'PATCH', body: { column } }))
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, text = String(new FormData(form).get('text')).trim()
    if (text) act(api(`/voice/${channelId}/cards`, { method: 'POST', body: { text } }).then(() => form.reset()))
  }
  return <>
    <form onSubmit={add} className="flex gap-2"><input data-slot="input" name="text" aria-label="Nueva tarjeta" placeholder="Nueva tarjeta" maxLength={300} autoComplete="off" className={cn(box, 'h-11 min-w-0 flex-1')} /><Button type="submit" size="sm" className="h-11">Añadir</Button></form>
    <ErrorText>{error}</ErrorText>
    {!!pending.length && <section aria-label="Quedó pendiente" className="rounded-lg border border-line p-3 text-sm">
      <h4 className="mb-1 font-semibold text-dim">Quedó pendiente de otras reuniones</h4>
      <ul className="grid gap-1">{pending.map((t) => <li key={t.id} className="wrap-anywhere">{t.text}{t.userId && <span className="text-dim"> · {nameOf(t.userId)}</span>}</li>)}</ul>
    </section>}
    <div className="grid gap-3 @min-[520px]:flex-1 @min-[520px]:grid-cols-3">
      {ORDER.map((column, i) => {
        const list = cards.filter((c) => c.column === column)
        return (
          <section key={column} aria-label={COLUMNS[column]} className={cn('grid content-start gap-2 rounded-lg bg-rail p-2', over === column && 'outline-2 outline-focus')}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME)) { e.preventDefault(); setOver(column) } }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData(MIME); if (id) { e.preventDefault(); if (!list.some((c) => c.id === id)) move(id, column) } }}>
            <h4 className="px-1 text-sm font-semibold text-dim">{COLUMNS[column]} <span className="tabular-nums">{list.length}</span></h4>
            {list.map((c) => (
              <article key={c.id} aria-label={c.text} draggable onDragStart={(e) => { e.dataTransfer.setData(MIME, c.id); e.dataTransfer.effectAllowed = 'move' }} className="cursor-grab rounded-md bg-raised p-1.5">
                <button data-slot="button" type="button" title="Editar" className="min-h-9 w-full rounded-sm px-1.5 py-1 text-left text-sm wrap-anywhere hover:bg-high pointer-coarse:min-h-11" onClick={() => setEditing(c)}>{c.text}</button>
                <div className="flex justify-end">
                  {i > 0 && <IconButton icon="left" size={16} label={`Pasar a ${COLUMNS[ORDER[i - 1]!]}: ${c.text}`} title={`Pasar a ${COLUMNS[ORDER[i - 1]!]}`} className="mr-auto hover:bg-high" onClick={() => move(c.id, ORDER[i - 1]!)} />}
                  {i < 2 && <IconButton icon="right" size={16} label={`Pasar a ${COLUMNS[ORDER[i + 1]!]}: ${c.text}`} title={`Pasar a ${COLUMNS[ORDER[i + 1]!]}`} className="hover:bg-high" onClick={() => move(c.id, ORDER[i + 1]!)} />}
                </div>
              </article>
            ))}
            {!list.length && <Hint className="px-1 pb-1">Nada aquí.</Hint>}
          </section>
        )
      })}
    </div>
    {editing && <Dialog title="Editar tarjeta" onClose={() => setEditing(null)} onSave={(data) => api('/cards/' + editing.id, { method: 'PATCH', body: { text: data.get('text') } })}
      danger={{ label: 'Borrar', confirm: '¿Borrar esta tarjeta?', run: () => api('/cards/' + editing.id, { method: 'DELETE' }) }}>
      <Field label="Tarjeta" name="text" defaultValue={editing.text} required maxLength={300} autoFocus />
    </Dialog>}
  </>
}
