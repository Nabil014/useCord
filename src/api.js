export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  }).catch(() => { throw new Error('No hay conexión con el servidor.') })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Algo ha fallado.'), { status: res.status })
  return data
}

// fetch can't report upload progress, XMLHttpRequest can.
export function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/files?name=' + encodeURIComponent(file.name))
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onerror = () => reject(new Error('No se pudo subir el archivo.'))
    xhr.onload = () => {
      let data = {}
      try { data = JSON.parse(xhr.responseText) } catch { /* handled by status */ }
      if (xhr.status === 201) resolve(data)
      else reject(new Error(data.error ?? 'No se pudo subir el archivo.'))
    }
    xhr.send(file)
  })
}

export const size = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`)
