// The look of the whole server, the same for everyone. The colors of each theme are in src/styles/themes.css, under [data-theme].
import { Fragment, useLayoutEffect, useState } from 'react'
import { THEMES, type Theme } from '../../../shared/schema.ts'
import { Moving } from '../../ui/Moving.tsx'
import { Option } from '../../ui/Option.tsx'
import { Hint } from '../../ui/Text.tsx'

const GROUPS: { title: string; themes: Theme[] }[] = [
  { title: 'De useCord', themes: ['oficina', 'classic', 'trasnoche', 'orbita', 'abisal', 'cordillera', 'cancha'] },
  { title: 'De VS Code', themes: ['modern', 'onedark', 'dracula', 'monokai', 'nightowl', 'solarized'] },
]
const fromEditor = (theme: Theme) => GROUPS[1]!.themes.includes(theme)
/** Ours, except the plain one, take their colors from a banner of the same name, and show it. */
const bannerFor = (theme: Theme) => (theme === 'oficina' || theme === 'classic' || fromEditor(theme) ? '' : `/banners/${theme}.gif`)

/** A bit of code with the colors of the editor. Only decoration. */
const Lines = () => (
  <code className="lines">
    <span><b className="key">import</b> {'{ equipo }'} <b className="key">from</b> <b className="str">'useCord'</b></span>
    <span><b className="note">// Nos vemos en la sala</b></span>
    <span><b className="key">async function</b> <b className="fn">unir</b>(sala: <b className="type">Sala</b>) {'{'}</span>
    <span className="here">  <b className="key">await</b> equipo.<b className="fn">llamar</b>(sala)</span>
    <span>{'}'}</span>
  </code>
)

export function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    const root = document.documentElement, bar = document.querySelector<HTMLMetaElement>('meta[name=theme-color]')
    const paint = () => { if (bar) bar.content = getComputedStyle(root).getPropertyValue(theme === 'oficina' ? '--shell' : '--rail').trim() }
    root.dataset.theme = theme
    paint()
    return () => { delete root.dataset.theme; paint() }
  }, [theme])
}

/** Over the channels. It only moves under the pointer: it is on screen all day. */
export function ServerBanner({ theme }: { theme: Theme }) {
  const [over, setOver] = useState(false)
  const src = bannerFor(theme)
  if (fromEditor(theme)) return <div className="banner editing" aria-hidden="true"><Lines /></div>
  return src && (
    <div className="banner" aria-hidden="true" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      <Moving key={src} src={src} still={!over} />
    </div>
  )
}

/** Each option is painted with its own colors, whatever the current theme is. */
export function ThemePicker({ value, onChange }: { value: Theme; onChange: (theme: Theme) => void }) {
  return (
    <div role="group" aria-labelledby="server-theme" className="grid gap-2.5">
      <h3 id="server-theme" className="font-bold">Tema</h3>
      {GROUPS.map(({ title, themes }) => <Fragment key={title}>
        <h4 className="text-sm font-semibold text-dim">{title}</h4>
        <div className="grid grid-cols-3 gap-2.5 md:grid-cols-6">
          {themes.map((id) => (
            <Option key={id} className="p-0" aria-pressed={value === id} onClick={() => onChange(id)}><span data-theme={id} className="grid size-full content-start gap-1.5 rounded-lg bg-side p-1.5 pb-2 text-ink">
              <span className="scene" aria-hidden="true">{fromEditor(id) ? <Lines /> : bannerFor(id) && <Moving src={bannerFor(id)} still />}<i /><i /><i /></span>{THEMES[id]}
            </span></Option>
          ))}
        </div>
      </Fragment>)}
      <Hint>Lo verá todo el equipo cuando guardes.</Hint>
    </div>
  )
}
