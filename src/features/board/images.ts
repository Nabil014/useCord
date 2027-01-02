export const dataUrl = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(reader.result as string)
  reader.onerror = () => fail(new Error('No se pudo leer la imagen.'))
  reader.readAsDataURL(blob)
})
