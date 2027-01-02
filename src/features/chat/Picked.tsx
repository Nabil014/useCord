// A file chosen for the next message, before it is sent.
import { useEffect, useState } from 'react'
import { size } from '../../lib/api.ts'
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
    <li>
      {preview ? <img src={preview} alt="" /> : <Icon name="file" />}
      <span><b>{file.name}</b><small>{size(file.size)}</small></span>
      <button type="button" className="icon" aria-label={`Quitar ${file.name}`} title="Quitar" onClick={onRemove}><Icon name="close" size={16} /></button>
    </li>
  )
}
