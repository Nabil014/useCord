// Shares useCord with people in your Tailscale network. See deploy/TAILSCALE.md.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:net'

const fail = (message: string): never => { console.error(message); process.exit(1) }
const run = (command: string, args: string[]) => execFileSync(command, args, { encoding: 'utf8' })
const tailscaleJson = (args: string[]) => {
  try { return JSON.parse(run('tailscale', args) || '{}') }
  catch { return fail('No se pudo usar Tailscale. Instálalo, ábrelo e inicia sesión.') }
}

const status = tailscaleJson(['status', '--json'])
if (status.BackendState !== 'Running') fail('Tailscale está apagado o sin sesión. Actívalo y vuelve a intentarlo.')
const host: string = status.Self.DNSName.replace(/\.$/, '')
const ip: string = status.Self.TailscaleIPs.find((address: string) => address.includes('.'))
if (!status.CertDomains?.includes(host)) {
  fail('Falta activar HTTPS en Tailscale: https://login.tailscale.com/admin/dns (MagicDNS y «HTTPS Certificates»).')
}

const port = Number(process.env.PORT) || 3000
const serve = [[443, port], [8443, 7880]] as const

// Never replace something else already published with Tailscale Serve.
const published = tailscaleJson(['serve', 'status', '--json'])
for (const [https, local] of serve) {
  const proxy = published.Web?.[`${host}:${https}`]?.Handlers?.['/']?.Proxy
  if (published.TCP?.[https] && proxy !== `http://127.0.0.1:${local}`) {
    fail(`Tailscale Serve ya usa el puerto ${https} para otra cosa. Revisa: tailscale serve status`)
  }
}
// Otherwise Tailscale would publish whatever is already listening there.
await new Promise<void>((resolve) => {
  const probe = createServer()
  probe.once('error', () => fail(`El puerto ${port} está ocupado. Cierra la otra copia de useCord.`))
  probe.listen(port, '127.0.0.1', () => probe.close(() => resolve()))
})

process.env.TAILSCALE_IP = ip
execFileSync('docker', ['compose', '-f', 'compose.yml', '-f', 'compose.tailscale.yml', 'up', '-d', 'livekit'],
  { stdio: 'inherit' })

process.on('exit', () => {
  for (const [https] of serve) {
    try { run('tailscale', ['serve', `--https=${https}`, 'off']) } catch { /* it was never published */ }
  }
})
for (const [https, local] of serve) {
  execFileSync('tailscale', ['serve', '--bg', `--https=${https}`, `http://127.0.0.1:${local}`], { stdio: 'inherit' })
}

process.env.HOST = '127.0.0.1'
process.env.PUBLIC_HTTPS = '1'
process.env.PUSH_CONTACT = `https://${host}`
process.env.LIVEKIT_URL = `wss://${host}:8443`
process.env.LIVEKIT_INTERNAL_URL = 'http://127.0.0.1:7880'
process.env.DATA_DIR ??= 'data-tailscale' // Testers do not see your development data.
await import('../server/index.ts')
console.log(`\nComparte este enlace: https://${host}\nPara terminar, pulsa Ctrl+C.`)
