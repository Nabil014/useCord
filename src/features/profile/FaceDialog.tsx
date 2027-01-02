// Choosing a drawn face instead of a photo. It is saved as your photo.
import { useRef, useState } from 'react'
import { lookOf } from '../../lib/faces.ts'
import { fromCanvas, sendImage } from '../../lib/images.ts'
import { personColor } from '../../lib/people.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Face } from '../../ui/Face.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Option } from '../../ui/Option.tsx'

const SIZE = 256

async function drawn(svg: SVGElement) {
  const copy = svg.cloneNode(true) as SVGElement
  copy.setAttribute('width', String(SIZE)); copy.setAttribute('height', String(SIZE))
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  canvas.getContext('2d')!.drawImage(image, 0, 0, SIZE, SIZE)
  return fromCanvas(canvas)
}

export function FaceDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [round, setRound] = useState(0), [picked, setPicked] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  return (
    <Dialog title="Elegir avatar" saveLabel="Usar este" saveDisabled={picked === null} onClose={onClose}
      onSave={async () => sendImage(await drawn(list.current!.children[picked!]!.querySelector('svg')!), '/me/avatar')}>
      <div ref={list} role="group" aria-label="Avatares" className="grid grid-cols-4 gap-3 max-[359px]:grid-cols-3">{Array.from({ length: 12 }, (_, i) => (
        <Option key={i} aria-label={`Avatar ${i + 1}`} aria-pressed={picked === i} onClick={() => setPicked(i)} className="aspect-square rounded-full p-0">
          <Face look={lookOf(`${id}/${round}/${i}`, true)} back={personColor(id)} className="size-full rounded-full" />
        </Option>
      ))}</div>
      <Button size="sm" className="justify-self-start" onClick={() => { setRound(round + 1); setPicked(null) }}><Icon name="shuffle" size={16} />Ver otros</Button>
    </Dialog>
  )
}
