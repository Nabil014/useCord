export class ApiError extends Error {
  status: number
  /** Signing in also needs the code of the second step. */
  needCode: boolean
  constructor(status: number, message: string, needCode = false) { super(message); this.status = status; this.needCode = needCode }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function api<T = unknown>(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => { throw new Error('No hay conexión con el servidor.') })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo ha fallado.', !!data.needCode)
  return data as T
}

// fetch can't report upload progress, XMLHttpRequest can.
export function upload(file: File, onProgress: (done: number) => void) {
  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/files?name=' + encodeURIComponent(file.name))
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onerror = () => reject(new Error('No se pudo subir el archivo.'))
    xhr.onload = () => {
      let data: { id?: string; error?: string } = {}
      try { data = JSON.parse(xhr.responseText) } catch { /* handled by status */ }
      if (xhr.status === 201 && data.id) resolve({ id: data.id })
      else reject(new Error(data.error ?? 'No se pudo subir el archivo.'))
    }
    xhr.send(file)
  })
}

export const size = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`)
