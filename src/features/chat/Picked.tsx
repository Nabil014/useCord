// A file chosen for the next message, before it is sent.
import { useEffect, useState } from 'react'
import { size } from '../../lib/api.ts'
import { IconButton } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'

export function Picked({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <li className="flex max-w-[min(260px,80%)] shrink-0 items-center gap-2.5 rounded-lg border border-line bg-side py-1.5 pr-1.5 pl-2.5">
      {preview ? <img src={preview} alt="" className="size-10 shrink-0 rounded-sm object-cover" /> : <Icon name="file" />}
      <span className="grid min-w-0"><b className="truncate text-sm font-semibold">{file.name}</b><small>{size(file.size)}</small></span>
      <IconButton icon="close" size={16} label={`Quitar ${file.name}`} title="Quitar" className="size-8" onClick={onRemove} />
    </li>
  )
}
