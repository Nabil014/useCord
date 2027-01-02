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
    <div className={'formats' + (pinned ? ' pinned' : '')} role="toolbar" aria-label="Formato">
      <div>{BUTTONS.map(([format, name, key]) => (
        <button key={format} type="button" className="square" aria-label={name} title={key ? `${name} (${MOD}${format === 'strike' ? 'Mayús+' : ''}${key})` : name}
          // Without this the box would lose the selection before the click.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => { const area = box(); if (area) write(area, toggle(area.value, area.selectionStart, area.selectionEnd, format)) }}>
          {format === 'bold' || format === 'italic' || format === 'strike' ? LETTERS[format] : <Icon name={format} size={18} />}
        </button>
      ))}</div>
      {pinned && <p>Enter: línea nueva · {MOD}Enter: enviar</p>}
    </div>
  )
}
