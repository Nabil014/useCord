// The buttons that format what is selected in the message box.
import { Icon } from '../../ui/Icon.tsx'
import { MOD, toggle, write, type Format } from './compose.ts'

const BUTTONS: [Format, string, string?][] = [
  ['bold', 'Negrita', 'B'], ['italic', 'Cursiva', 'I'], ['strike', 'Tachado', 'X'], ['code', 'Código', 'E'],
  ['bullet', 'Lista'], ['number', 'Lista numerada'], ['quote', 'Cita'],
]
const LETTERS = { bold: <b>B</b>, italic: <i>I</i>, strike: <s>S</s> }

export function FormatBar({ box, pinned }: { box: () => HTMLTextAreaElement | null; pinned: boolean }) {
  return (
    // Shown for a selection it floats over the messages, so nothing moves; kept open with «Aa» it has its own row.
    <div role="toolbar" aria-label="Formato" className={pinned ? 'flex basis-full flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-1'
      : 'absolute bottom-[calc(100%+6px)] left-0 z-2 max-w-full rounded-lg border border-line bg-surface p-0.5 shadow-pop'}>
      <div className="flex flex-wrap gap-0.5">{BUTTONS.map(([format, name, key]) => (
        <button data-slot="button" key={format} type="button" className="grid size-8.5 place-items-center rounded-md text-dim hover:bg-raised hover:text-ink pointer-coarse:size-11" aria-label={name} title={key ? `${name} (${MOD}${format === 'strike' ? 'Mayús+' : ''}${key})` : name}
          // Without this the box would lose the selection before the click.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => { const area = box(); if (area) write(area, toggle(area.value, area.selectionStart, area.selectionEnd, format)) }}>
          {format === 'bold' || format === 'italic' || format === 'strike' ? LETTERS[format] : <Icon name={format} size={18} />}
        </button>
      ))}</div>
      {pinned && <p className="mr-1.5 ml-auto text-xs whitespace-nowrap text-dim pointer-coarse:hidden">Enter: línea nueva · {MOD}Enter: enviar</p>}
    </div>
  )
}
