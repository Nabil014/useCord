// A call: voice, cameras, blur, focus and the soundboard.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { problems } from '../support/a11y.ts'
import { board, heard, openBoard } from '../support/actions.ts'
import { inRoom, playing, scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  const caro = await t.person('Caro', code)

  for (const p of [ana, beto, caro]) await t.join(p)
  // The preview sends nothing: cancelling leaves the camera off.
  await ana.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
  await playing(ana, 'dialog.camera video')
  if (shots) await ana.screenshot({ path: join(shots, 'modal.png') })
  assert.equal(await beto.locator('.call video').count(), 0)
  await ana.getByRole('button', { name: 'Cancelar' }).click()
  await ana.getByRole('main').getByRole('button', { name: 'Encender cámara' }).waitFor()
  for (const p of [ana, beto]) {
    await p.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
    await p.getByRole('button', { name: 'Activar cámara' }).click()
  }
  await playing(ana, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  await playing(beto, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  await ana.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && !a.paused))
  step('voz y cámaras en los dos sentidos')

  // The camera shows in the channel list.
  await beto.getByRole('list', { name: 'En Sala principal' }).getByRole('listitem').filter({ hasText: 'Ana' }).getByRole('img', { name: 'Cámara encendida' }).waitFor()
  // Blur: on a live camera, then from the start after turning it off and on. Nothing is fetched from outside.
  const outside: string[] = []
  ana.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(t.base)) outside.push(r.url()) })
  const own = '.tile:has(video.mirror) video'
  const options = () => ana.getByRole('main').getByRole('button', { name: 'Opciones de cámara' }).click()
  const blurBox = ana.getByRole('checkbox', { name: 'Desenfocar fondo' })
  // From the menu, on a live camera.
  await options()
  await blurBox.click()
  await ana.locator('.options input:checked').waitFor()
  await playing(ana, own)
  await playing(beto, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  await blurBox.click()
  await ana.locator('.options input[type=checkbox]:not(:checked)').waitFor()
  await ana.keyboard.press('Escape')
  await blurBox.waitFor({ state: 'detached' })
  // From the preview: on a live camera, and before turning it on.
  const preview = async (blur: string, confirm: string) => {
    await ana.getByRole('combobox', { name: 'Fondo' }).selectOption({ label: blur })
    await playing(ana, 'dialog.camera video')
    await ana.getByRole('button', { name: confirm }).click()
    await ana.locator('dialog.camera').waitFor({ state: 'detached' })
    await playing(ana, own)
  }
  await options()
  await ana.getByRole('button', { name: 'Vista previa de la cámara' }).click()
  await preview('Desenfoque suave', 'Aplicar cambios')
  if (shots) await ana.screenshot({ path: join(shots, 'desenfoque.png') })
  await ana.getByRole('main').getByRole('button', { name: 'Apagar cámara' }).click()
  await ana.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
  await preview('Desenfoque fuerte', 'Activar cámara')
  await ana.getByRole('main').getByRole('button', { name: 'Apagar cámara' }).click()
  await ana.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
  await preview('Sin desenfoque', 'Activar cámara')
  await options()
  if (shots) await ana.screenshot({ path: join(shots, 'menu.png') })
  await ana.keyboard.press('Escape')
  assert.deepEqual(outside, [])
  assert.equal(await ana.getByRole('alert').count(), 0)
  step('desenfocar el fondo')

  const anaTile = beto.locator('.tile', { hasText: 'Ana' })
  await anaTile.locator('video').waitFor()
  await anaTile.hover()
  if (shots) await beto.screenshot({ path: join(shots, 'acciones.png') })
  await beto.getByRole('button', { name: 'Ocultar el video de Ana' }).click()
  await anaTile.locator('video').waitFor({ state: 'detached' })
  await anaTile.getByRole('img', { name: 'Video oculto para ti' }).waitFor()
  await beto.getByRole('button', { name: 'Mostrar el video de Ana' }).click()
  await playing(beto, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  step('ocultar el video de alguien solo para ti')
  await ana.getByRole('button', { name: 'Enfocar a Beto' }).click()
  await playing(ana, '.stage.focused video')
  assert.equal(await ana.locator('.tiles.strip .tile').count(), 2)
  if (shots) await ana.screenshot({ path: join(shots, 'foco.png') })
  await ana.getByRole('button', { name: 'Quitar foco de Beto' }).click()
  await ana.locator('.stage').waitFor({ state: 'detached' })
  step('hacer foco en una cámara')

  await heard(ana, 'join')
  await ana.waitForTimeout(500) // The same sound isn't repeated at once.
  await ana.getByRole('main').getByRole('button', { name: 'Silenciar' }).click()
  await heard(ana, 'mute')
  await ana.getByRole('main').getByRole('button', { name: 'Activar micro' }).click()
  await heard(ana, 'unmute')

  // The soundboard: one of ours, and one that Beto adds and Ana plays.
  await openBoard(ana)
  await board(ana).getByRole('button', { name: 'Celebración' }).click()
  await beto.getByRole('img', { name: 'Sonido de Ana' }).waitFor()
  await heard(beto, 'board')
  await heard(ana, 'board')
  await openBoard(beto)
  await board(beto).getByRole('button', { name: 'Añadir' }).click()
  const wav = (seconds: number) => { // Silence, 8 kHz.
    const head = Buffer.alloc(44), size = 8000 * seconds
    head.write('RIFF', 0); head.writeUInt32LE(36 + size, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
    head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28)
    head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write('data', 36); head.writeUInt32LE(size, 40)
    return Buffer.concat([head, Buffer.alloc(size, 128)])
  }
  const adding = beto.getByRole('dialog', { name: 'Añadir un sonido' })
  await adding.getByLabel('Nombre del sonido').fill('Pato propio')
  await adding.getByLabel('Emoji').fill('🦆')
  const pick = (seconds: number) => adding.getByLabel('Archivo de audio').setInputFiles({ name: 'pato.wav', mimeType: 'audio/wav', buffer: wav(seconds) })
  await pick(8)
  await adding.getByRole('button', { name: 'Guardar' }).click()
  await adding.getByText('dura más de 5 segundos').waitFor()
  assert.deepEqual(await problems(beto), [])
  await pick(1)
  await adding.getByRole('button', { name: 'Guardar' }).click()
  await adding.waitFor({ state: 'detached' })
  await ana.waitForTimeout(1000) // One sound per second each.
  await board(ana).getByRole('button', { name: 'Pato propio', exact: true }).click()
  await heard(beto, 'board')
  await heard(ana, 'board')
  await beto.getByRole('img', { name: 'Sonido de Ana' }).waitFor()
  if (shots) await beto.screenshot({ path: join(shots, 'sonidos.png') })
  // At zero it is silent, but you still see who played it.
  await board(beto).getByLabel('Volumen del panel de sonidos').fill('0')
  await beto.getByRole('img', { name: 'Sonido de Ana' }).waitFor({ state: 'detached' })
  // Marked as if she were talking, with her microphone off, on the camera and in the channel list.
  await ana.getByRole('main').getByRole('button', { name: 'Silenciar' }).click()
  const marked = beto.locator('.tile.speaking', { hasText: 'Ana' })
  const inList = beto.getByRole('list', { name: 'En Sala principal' }).locator('li.speaking', { hasText: 'Ana' })
  await marked.waitFor({ state: 'detached' })
  if (!(await board(ana).isVisible())) await openBoard(ana)
  await board(ana).getByRole('button', { name: 'Campana' }).click()
  await beto.getByRole('img', { name: 'Sonido de Ana' }).waitFor()
  await marked.waitFor()
  await inList.waitFor()
  if (shots) await beto.screenshot({ path: join(shots, 'sonido-marcado.png') })
  await marked.waitFor({ state: 'detached' })
  await inList.waitFor({ state: 'detached' })
  await heard(ana, 'board')
  assert.ok(!(await beto.evaluate(() => (window as unknown as { sounds: string[] }).sounds.includes('board'))))
  await ana.getByRole('main').getByRole('button', { name: 'Activar micro' }).click()
  await openBoard(ana)
  await board(ana).getByRole('button', { name: 'Borrar el sonido Pato propio' }).click()
  await board(beto).getByRole('button', { name: 'Pato propio', exact: true }).waitFor({ state: 'detached' })
  for (const p of [ana, beto]) { await p.keyboard.press('Escape'); await board(p).waitFor({ state: 'detached' }) }
  step('panel de sonidos')

  await ana.getByRole('button', { name: 'Miembros' }).click() // The list starts closed during a call.
  await ana.getByRole('button', { name: 'Expulsar a Caro' }).click({ force: true })
  await caro.getByRole('button', { name: 'Entrar', exact: true }).waitFor()
  await inRoom(ana, 2)
  await heard(ana, 'leave') // Someone else went.
  await heard(caro, 'leave') // And she was taken out.
  step('expulsar a un miembro durante la llamada')
})
