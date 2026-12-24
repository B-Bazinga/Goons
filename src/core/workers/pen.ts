import { dlopen, FFIType, ptr } from 'bun:ffi'

/** Everything a bot's program starts stays in one pen (a Windows job object). Git Bash cuts its commands loose from their parent, so ending a "tree" would miss them.
 * Windows itself empties the pen when Goons ends, also after a crash. */
const h = FFIType.u64, u = FFIType.u32
function open() {
  return dlopen('kernel32.dll', {
    CreateJobObjectW: { args: [h, h], returns: h }, SetInformationJobObject: { args: [h, u, FFIType.ptr, u], returns: u }, AssignProcessToJobObject: { args: [h, h], returns: u },
    TerminateJobObject: { args: [h, u], returns: u }, OpenProcess: { args: [u, u, u], returns: h }, CloseHandle: { args: [h], returns: u },
  }).symbols
}
let k: ReturnType<typeof open> | undefined
/** Call it right after the program starts. The answer ends the program and all it started. */
export function pen(p: { pid: number; kill(): void }): () => void {
  if (process.platform !== 'win32') return () => p.kill()
  k ||= open()
  const job = k.CreateJobObjectW(0n, 0n), rules = new Uint8Array(144)
  new DataView(rules.buffer).setUint32(16, 0x2000, true) // empty the pen when the last handle closes
  const it = job && k.SetInformationJobObject(job, 9, ptr(rules), rules.length) ? k.OpenProcess(0x0101, 0, p.pid) : 0n // may set its limits, may end it
  const inside = it ? k.AssignProcessToJobObject(job, it) : 0
  if (it) k.CloseHandle(it)
  let done = false
  return () => {
    if (done) return
    done = true
    if (inside) k!.TerminateJobObject(job, 1)
    else p.kill()
    if (job) k!.CloseHandle(job)
  }
}
