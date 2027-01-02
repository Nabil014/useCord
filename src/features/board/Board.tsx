// A channel's whiteboard: Excalidraw, kept the same for everyone who has it open.
// Changes are saved over HTTP and arrive over the WebSocket; pointers only use the WebSocket.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CaptureUpdateAction, Excalidraw, isInvisiblySmallElement, MainMenu, reconcileElements, restoreElements,
} from '@excalidraw/excalidraw'
import {
  BOARD_BATCH, BOARD_BATCH_CHARS, BOARD_TYPES, MAX_BOARD_IMAGE_MB, type BoardElement, type Channel, type ClientEvent, type Member, type Board as Saved,
} from '../../../shared/schema.ts'
import { api, ApiError, messageOf } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'
import { themeNow } from '../../store/selectors.ts'
import { useApp } from '../../store/store.ts'
import { Icon } from '../../ui/Icon.tsx'
import { Empty } from '../../ui/Text.tsx'
import '@excalidraw/excalidraw/index.css'

// Excalidraw's own types don't resolve with this project's module settings: this is what is used of them.
type Elements = readonly BoardElement[]

interface Picture { id: string; mimeType: string; dataURL: string; created: number }
interface Cursor { id: string; username: string; pointer: { x: number; y: number; tool: 'pointer' | 'laser' }; button: 'up' | 'down' }

interface Canvas {
  updateScene(scene: { elements?: Elements; collaborators?: Map<string, Cursor>; captureUpdate?: unknown }): void
  getSceneElementsIncludingDeleted(): Elements
  getAppState(): object
  getFiles(): Record<string, Picture>
  addFiles(files: Picture[]): void
}
const restore = restoreElements as unknown as (elements: Elements, local: null) => Elements
const reconcile = reconcileElements as unknown as (local: Elements, remote: Elements, state: object) => Elements
const tiny = isInvisiblySmallElement as unknown as (e: BoardElement) => boolean

const SAVE_MS = 150, POINTER_MS = 50, RETRY_MS = 3000
const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const stamp = (e: BoardElement) => `${e.version}:${e.versionNonce}`
const allowed = (e: BoardElement) => (BOARD_TYPES as readonly string[]).includes(e.type)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const dataUrl = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(reader.result as string)
  reader.onerror = () => fail(new Error('No se pudo leer la imagen.'))
  reader.readAsDataURL(blob)
})
/** The server only keeps formats that can't carry scripts. An SVG, for example, travels as a PNG. */
async function toBlob(picture: Picture) {
  if (PICTURES.includes(picture.mimeType)) return (await fetch(picture.dataURL)).blob()
  const img = new Image()
  img.src = picture.dataURL
  await img.decode()
  const width = img.naturalWidth || 300, height = img.naturalHeight || 300
  const scale = Math.max(1, 1440 / Math.max(width, height)) // A drawing made of lines can grow without blurring.
  const canvas = Object.assign(document.createElement('canvas'), { width: width * scale, height: height * scale })
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No se pudo leer la imagen.'))), 'image/png'))
}

/** One visit to one board. It outlives the component until everything is saved. */
class Sync {
  canvas: Canvas | null = null
  /** Excalidraw has drawn what it started with: before that it would overwrite any change. */
  ready = false
  closed = false
  private path: string
  private report: (problem: string) => void
  private scene: Elements = []
  private files: Record<string, Picture> = {}
  /** What the server has, by element. */
  private known = new Map<string, string>()
  private images = new Set<string>()
  private fetching = new Set<string>()
  private arrived: BoardElement[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private saving = false

  constructor(channelId: string, report: (problem: string) => void) {
    this.path = `/channels/${channelId}/board`
    this.report = report
  }

  /** The whole board: at the start, and again after losing the connection. */
  async load() {
    const { elements, images } = await api<Saved>(this.path)
    this.images = new Set([...this.images, ...images])
    if (!this.ready && !this.known.size) {
      for (const e of elements) this.known.set(e.id, stamp(e))
      return restore(elements, null)
    }
    this.receive(elements)
    this.schedule()
    return null
  }

  receive(elements: Elements) {
    if (!this.ready) return void this.arrived.push(...elements)
    if (!this.canvas || this.closed) return
    const local = this.canvas.getSceneElementsIncludingDeleted()
    const mine = new Map(local.map((e) => [e.id, stamp(e)]))
    for (const e of elements) this.known.set(e.id, stamp(e))
    const news = elements.filter((e) => mine.get(e.id) !== stamp(e)) // Our own changes come back too.
    if (news.length) {
      // Someone else's change is not a step to undo here.
      this.canvas.updateScene({ elements: reconcile(local, restore(news, null), this.canvas.getAppState()), captureUpdate: CaptureUpdateAction.NEVER })
    }
    this.fetchImages()
  }

  changed(elements: Elements) {
    if (!this.canvas || this.closed) return
    this.files = this.canvas.getFiles()
    if (!this.ready) {
      this.ready = true
      this.scene = elements
      this.receive(this.arrived.splice(0))
      this.fetchImages()
      return
    }
    // Opening a file replaces the drawing: here it is added to what the others are using.
    const ids = new Set(elements.map((e) => e.id))
    const lost = this.scene.filter((e) => !e.isDeleted && !ids.has(e.id) && this.known.has(e.id) && !tiny(e))
    const banned = elements.some((e) => !e.isDeleted && !allowed(e))
    if (lost.length || banned) {
      this.scene = [...lost, ...elements].map((e) => (allowed(e) ? e : { ...e, isDeleted: true }))
      if (banned) this.report('La pizarra no admite páginas web incrustadas.')
      this.canvas.updateScene({ elements: this.scene, captureUpdate: CaptureUpdateAction.NEVER })
    } else this.scene = elements
    this.schedule()
  }

  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.timer = undefined
    void this.save()
  }

  /** Anything not saved yet, except what is half made. */
  private pending() {
    return this.scene.filter((e) => allowed(e) && this.known.get(e.id) !== stamp(e)
      && (this.known.has(e.id) || (!e.isDeleted && !tiny(e)))
      && (e.isDeleted || e.type !== 'image' || (!!e.fileId && (this.images.has(e.fileId) || !!this.files[e.fileId]))))
  }
  get dirty() { return this.saving || this.pending().length > 0 }

  private schedule(ms = SAVE_MS) {
    if (this.closed) return
    this.timer ??= setTimeout(() => { this.timer = undefined; void this.save() }, ms)
  }

  private async save() {
    if (this.saving) return // It looks again when it ends.
    this.saving = true
    let tries = 0
    try {
      for (let list = this.pending(); list.length; list = this.pending()) {
        const batch: BoardElement[] = []
        let size = 0
        for (const e of list) {
          size += JSON.stringify(e).length
          if (batch.length && (batch.length === BOARD_BATCH || size > BOARD_BATCH_CHARS)) break
          batch.push(e)
        }
        // The stamps now: Excalidraw changes its elements in place while they travel.
        const sent = batch.map((e) => [e.id, stamp(e)] as const)
        const body = { elements: structuredClone(batch) }
        try {
          // Images first, so that nobody receives an element whose image isn't there.
          for (const e of batch) if (!e.isDeleted && e.fileId) await this.upload(e.fileId)
          const { newer } = await api<{ newer: BoardElement[] }>(this.path, { method: 'POST', body })
          for (const [id, s] of sent) this.known.set(id, s)
          for (const e of newer) this.known.set(e.id, stamp(e))
          if (this.closed) this.scene = this.scene.map((e) => newer.find((n) => n.id === e.id) ?? e)
          else this.receive(newer)
          tries = 0
          this.report('')
        } catch (e) {
          this.report(`No se guardó el último cambio. ${messageOf(e)}`)
          const refused = e instanceof ApiError && e.status < 500 && e.status !== 429
          if (refused || (this.closed && ++tries > 5)) return // The next change tries again.
          await wait(RETRY_MS)
        }
        if (!this.closed) await wait(SAVE_MS)
      }
    } finally {
      this.saving = false
    }
  }

  private async upload(id: string) {
    const picture = this.files[id]
    if (this.images.has(id) || !picture) return
    const blob = await toBlob(picture)
    if (blob.size > MAX_BOARD_IMAGE_MB * 1048576) throw new ApiError(413, `La imagen supera el límite de ${MAX_BOARD_IMAGE_MB} MB.`)
    const res = await fetch(`/api${this.path}/images/${id}`, { method: 'PUT', body: blob, headers: { 'content-type': 'application/octet-stream' } })
      .catch(() => { throw new Error('No hay conexión con el servidor.') })
    if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? 'No se pudo subir la imagen.')
    this.images.add(id)
  }

  private fetchImages() {
    const have = this.canvas!.getFiles()
    for (const e of this.canvas!.getSceneElementsIncludingDeleted()) {
      const id = e.fileId
      if (e.isDeleted || !id || have[id] || this.fetching.has(id)) continue
      this.fetching.add(id)
      fetch(`/api${this.path}/images/${id}`).then(async (res) => {
        if (!res.ok) throw new Error()
        const blob = await res.blob()
        this.images.add(id)
        const dataURL = await dataUrl(blob)
        if (!this.closed) this.canvas!.addFiles([{ id, mimeType: blob.type, dataURL, created: Date.now() }])
      }).catch(() => {}).finally(() => this.fetching.delete(id)) // Tried again with the next change or connection.
    }
  }
}

export default function Board({ channel, members, subscribe, tell }: { channel: Channel; members: Member[]; subscribe: Subscribe; tell: (e: ClientEvent) => void }) {
  const light = useApp(themeNow) === 'oficina'
  const [problem, setProblem] = useState('')
  const [failed, setFailed] = useState('')
  const [start, setStart] = useState<{ elements: Elements } | null>(null)
  const sync = useRef<Sync | null>(null)
  const cursors = useRef(new Map<string, Cursor>())
  const names = useRef(new Map<string, string>())
  names.current = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members])

  useEffect(() => {
    let gone = false
    const mine = sync.current = new Sync(channel.id, (text) => { if (!gone) setProblem(text) })
    const load = () => mine.load().then((elements) => {
      if (gone) return
      setFailed('')
      if (elements) setStart((s) => s ?? { elements })
    }, (e) => { if (!gone) setFailed(messageOf(e)) })
    const paint = () => { if (mine.ready) mine.canvas?.updateScene({ collaborators: new Map(cursors.current) }) }
    const open = () => tell({ t: 'board', channelId: channel.id })
    const stop = subscribe((e) => {
      if (e.t === 'reconnected') { cursors.current.clear(); paint(); open() }
      // Loading only now: from here on no change can be missed in between.
      if (e.t === 'board-open' && e.channelId === channel.id) void load()
      if (e.t === 'board' && e.channelId === channel.id) mine.receive(e.elements)
      if (e.t === 'pointer' && e.channelId === channel.id) {
        cursors.current.set(e.key, { id: e.userId, username: names.current.get(e.userId) ?? '', pointer: { x: e.x, y: e.y, tool: e.laser ? 'laser' : 'pointer' }, button: e.down ? 'down' : 'up' })
        paint()
      }
      if (e.t === 'pointer-gone' && cursors.current.delete(e.key)) paint()
    })
    open()
    const leaving = (e: BeforeUnloadEvent) => { if (mine.dirty) e.preventDefault() }
    addEventListener('beforeunload', leaving)
    return () => {
      gone = true
      stop()
      removeEventListener('beforeunload', leaving)
      mine.close()
      tell({ t: 'board', channelId: null })
    }
  }, [channel.id])

  // The last position always arrives, even if the pointer stops.
  const pointer = useRef<{ next: ClientEvent | null; timer: ReturnType<typeof setTimeout> | undefined }>({ next: null, timer: undefined })
  useEffect(() => () => clearTimeout(pointer.current.timer), [])
  const point = (e: { pointer: { x: number; y: number; tool: string }; button: string }) => {
    const p = pointer.current
    p.next = { t: 'pointer', x: e.pointer.x, y: e.pointer.y, laser: e.pointer.tool === 'laser', down: e.button === 'down' }
    p.timer ??= setTimeout(() => { p.timer = undefined; if (p.next) tell(p.next) }, POINTER_MS)
  }

  const box = useRef<HTMLDivElement>(null)
  const change = (elements: unknown) => {
    // Excalidraw leaves this button without a name, and makes another one when the size changes.
    box.current?.querySelector('.main-menu-trigger:not([aria-label])')?.setAttribute('aria-label', 'Menú de la pizarra')
    sync.current?.changed(elements as Elements)
  }

  return (
    <section className="whiteboard" aria-label={`Pizarra de ${channel.name}`}>
      {problem && <p className="notice" role="alert">{problem}<button className="icon" aria-label="Cerrar aviso" onClick={() => setProblem('')}><Icon name="close" size={16} /></button></p>}
      {!start ? <Empty role="status">{failed || 'Abriendo la pizarra…'}</Empty> : (
        <div className="whiteboard-canvas" ref={box}>
          <Excalidraw excalidrawAPI={(c: unknown) => { if (sync.current) sync.current.canvas = c as Canvas }}
            initialData={{ elements: start.elements as never, scrollToContent: true }}
            onChange={change} onPointerUpdate={point}
            theme={light ? 'light' : 'dark'} langCode="es-ES" name={channel.name} isCollaborating aiEnabled={false} validateEmbeddable={false}
            UIOptions={{ canvasActions: { loadScene: false, clearCanvas: false, changeViewBackgroundColor: false, saveToActiveFile: false, toggleTheme: false } }}>
            <MainMenu>
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.Export />
              <MainMenu.DefaultItems.SearchMenu />
              <MainMenu.DefaultItems.Help />
            </MainMenu>
          </Excalidraw>
        </div>
      )}
    </section>
  )
}
