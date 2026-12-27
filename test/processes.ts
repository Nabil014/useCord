// Memory and CPU of other processes, for the measurements of PLAN-RUST.md. macOS and Windows.
import { execFileSync } from 'node:child_process'

const windows = process.platform === 'win32'
const run = (file: string, args: string[]) => execFileSync(file, args, { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }).toString()
function query<T>(command: string) {
  const out = run('powershell', ['-NoProfile', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; @(${command}) | ConvertTo-Json -Compress`])
  return [JSON.parse(out)].flat() as T[]
}

/** `ps` writes CPU time as [hours:]minutes:seconds. */
const seconds = (time: string) => time.split(':').reduce((n, part) => n * 60 + Number(part), 0)

/** Every process, with the CPU seconds it has used. */
export function processes() {
  if (windows) {
    // Times come in units of 100 nanoseconds.
    return query<{ ProcessId: number; ParentProcessId: number; KernelModeTime: number; UserModeTime: number; CommandLine: string | null }>(
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,KernelModeTime,UserModeTime,CommandLine')
      .map((p) => ({ pid: p.ProcessId, parent: p.ParentProcessId, cpu: (p.KernelModeTime + p.UserModeTime) / 1e7, command: p.CommandLine ?? '' }))
  }
  return run('ps', ['-axww', '-o', 'pid=,ppid=,time=,command=']).split('\n').flatMap((line) => {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/)
    return m ? [{ pid: Number(m[1]), parent: Number(m[2]), cpu: seconds(m[3]!), command: m[4]! }] : []
  })
}

/** Physical memory of these processes, in MB. On a Mac what they share counts once; on Windows it's their
 *  private working set, which leaves shared memory out. Don't compare one system with the other. */
export function memory(pids: number[]) {
  if (windows) {
    return query<{ IDProcess: number; WorkingSetPrivate: number }>('Get-CimInstance Win32_PerfRawData_PerfProc_Process | Select-Object IDProcess,WorkingSetPrivate')
      .filter((p) => pids.includes(p.IDProcess)).reduce((n, p) => n + Number(p.WorkingSetPrivate), 0) / 2 ** 20
  }
  const out = run('footprint', ['-f', 'bytes', ...pids.flatMap((p) => ['-p', String(p)])])
  const total = out.match(/Summary Footprint:\s*(\d+) B/) ?? out.match(/Footprint:\s*(\d+) B/)
  if (!total) throw new Error('footprint: ' + out.slice(0, 500))
  return Number(total[1]) / 2 ** 20
}

/** The graphics cards and the processor, to write next to the numbers. */
export function machine() {
  if (!windows) return run('sysctl', ['-n', 'machdep.cpu.brand_string']).trim()
  return query<string>("Get-CimInstance Win32_Processor | ForEach-Object Name; Get-CimInstance Win32_VideoController | ForEach-Object Name").join(' · ')
}
