import { afterAll, expect, test } from 'bun:test'
import { Phone } from '../src/core/phone'
import { Store } from '../src/core/store'
import { Vault } from '../src/core/vault'

const KEY = '12345678:AAE-made-up-for-this-test-only-1234', ME = { id: 7, first_name: 'Asha' }, OTHER = { id: 8, first_name: 'Stranger' }
let updates: any[] = [], sent: { method: string; body: any }[] = [], hook = '', n = 100, refuse = false
const telegram = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(r) {
  const [, key, method] = new URL(r.url).pathname.split('/'), body = (await r.json()) as any, ok = (result: unknown) => Response.json({ ok: true, result })
  if (key !== `bot${KEY}` || refuse) return Response.json({ ok: false, error_code: 401, description: 'Unauthorized' }, { status: 401 })
  if (method === 'getMe') return ok({ username: 'my_goons_bot' })
  if (method === 'getWebhookInfo') return ok({ url: hook })
  if (method === 'getUpdates') { if (body.offset === -1) return ok(updates.slice(-1)); for (let i = 0; i < 20; i++) { const l = updates.filter((u) => u.update_id >= body.offset); if (l.length) return ok(l); await Bun.sleep(5) } return ok([]) }
  sent.push({ method: method!, body })
  return ok(method === 'sendMessage' ? { message_id: ++n } : true)
} })
afterAll(() => { telegram.stop(true) })
let u = 1
const write = (from: object & { id: number }, text: string, more = {}) => updates.push({ update_id: ++u, message: { from, chat: { id: from.id, type: 'private' }, text, ...more } })
const press = (from: { id: number }, data: string, message_id: number) => updates.push({ update_id: ++u, callback_query: { id: 'q', from, data, message: { message_id, chat: { id: from.id, type: 'private' } } } })
const until = async (f: () => unknown) => { for (let i = 0; i < 300; i++) { if (f()) return; await Bun.sleep(5) } throw new Error('It never happened.') }
const ask = (store: Store, id: string, more = {}) => store.put('asks', { id, at: Date.now(), job: 'j', bot: 'boss', title: 'Send this mail?', detail: 'To Ravi: see you at 5', undo: 'A sent mail cannot be taken back.', canUndo: false, key: id, ...more })

async function set(paired = true) {
  updates = []; sent = []; hook = ''; refuse = false
  const store = new Store(':memory:'), did: string[] = [], look = { on: false }
  store.put('settings', { id: 'settings', at: 1, reserve: 10, started: true })
  const phone = new Phone(store, new Vault(store), { say: (t) => { did.push(`say ${t}`) }, answer: (id, yes, why) => { did.push(`${yes ? 'yes' : 'no'} ${id}${why ? ` ${why}` : ''}`); store.set('asks', id, { answer: yes ? 'yes' : 'no', reason: why || undefined }) }, flow: (id) => { did.push(`flow ${id}`); store.set('flows', id, { state: 'on' }) }, watched: () => look.on })
  phone.url = `http://127.0.0.1:${telegram.port}`
  store.onAlso = (t, r) => phone.row(t, r)
  const pair = (await phone.key(KEY))!
  if (paired) { write(ME, `/start ${pair.code}`); await until(() => store.get('settings', 'settings')!.phoneName); await until(() => sent.length); sent = [] }
  const last = (text: string) => sent.findLast((x) => x.body.text?.includes(text))
  return { store, phone, did, pair, last, look }
}
const only = process.platform === 'win32' ? test : test.skip

only('only the one who sends the code may use it, and guessing ends it', async () => {
  const s = await set(false)
  expect(s.store.get('settings', 'settings')).toMatchObject({ phone: '1234', phoneBot: 'my_goons_bot' }); expect(s.store.hidden('key:telegram')).not.toContain('made-up')
  write(OTHER, 'hello'); for (let i = 0; i < 5; i++) write(OTHER, `/start ${'0'.repeat(16)}`); write(ME, `/start ${s.pair.code}`)
  await Bun.sleep(150); expect(s.store.get('settings', 'settings')!.phoneName).toBeUndefined(); expect(sent).toEqual([])
  const again = s.phone.pair(); updates.push({ update_id: ++u, message: { from: ME, chat: { id: -5, type: 'group' }, text: `/start ${again.code}` } }); write(ME, `/start ${again.code}`)
  await until(() => s.store.get('settings', 'settings')!.phoneName === 'Asha')
  write(OTHER, `/start ${again.code}`); write(OTHER, 'delete everything'); write(ME, 'Plan my week'); await until(() => s.did.length)
  expect(s.did).toEqual(['say Plan my week']); expect(sent.every((x) => x.body.chat_id === 7)).toBe(true); s.phone.stop()
})
only('a yes counts for exactly the question it stands under', async () => {
  const s = await set(); ask(s.store, 'a1'); await until(() => s.last('To Ravi')); const one = n
  ask(s.store, 'a2', { detail: 'To Meera: hi' }); await until(() => s.last('To Meera')); const two = n
  press(OTHER, 'y|a1', one); press(ME, 'y|a2', one); press(ME, 'y|a1', one); press(ME, 'y|a1', one); await until(() => s.did.length); await Bun.sleep(60)
  expect(s.did).toEqual(['yes a1']); expect(s.store.get('asks', 'a2')!.answer).toBeUndefined()
  expect(sent.find((x) => x.method === 'editMessageText' && x.body.message_id === one)!.body.text).toContain('The answer was yes')
  // said no at the computer: the phone learns it and its button is dead
  s.store.set('asks', 'a2', { answer: 'no' }); await until(() => sent.some((x) => x.method === 'editMessageText' && x.body.message_id === two)); press(ME, 'y|a2', two); await Bun.sleep(60); expect(s.did.length).toBe(1); s.phone.stop()
})
only('what cannot be read in full can only be refused', async () => {
  const s = await set(); ask(s.store, 'a1', { detail: 'x'.repeat(5000) }); await until(() => s.last('too long'))
  expect(s.last('too long')!.body.reply_markup.inline_keyboard[0].map((b: any) => b.text)).toEqual(['No'])
  press(ME, 'y|a1', n); await Bun.sleep(60); expect(s.did).toEqual([]); press(ME, 'n|a1', n); await until(() => s.did.length); expect(s.did).toEqual(['no a1']); s.phone.stop()
})
only('questions in words, results and new workflows reach the phone; at the computer it stays quiet', async () => {
  const s = await set(); ask(s.store, 'w', { title: 'Which city?', detail: 'Which city?', words: true }); await until(() => s.last('Which city'))
  write(ME, 'Pune', { reply_to_message: { message_id: n } }); await until(() => s.did.length); expect(s.did).toEqual(['yes w Pune'])
  const say = (id: string, more: object) => s.store.put('messages', { id, at: Date.now(), room: 'boss', from: 'boss', kind: 'text', text: id, ...more } as any)
  s.store.put('jobs', { id: 'j', at: 1, title: 'Lamp', state: 'done' } as any); say('m1', { kind: 'result', job: 'j', text: '**Lamp B**, see [shop](https://a.b)' }); await until(() => s.last('done and checked')); expect(s.last('Lamp B')!.body.text).toContain('Lamp B, see shop (https://a.b)')
  s.store.put('flows', { id: 'f', at: 1, name: 'News', goal: 'g', steps: [{ text: 'Look' }, { text: 'Post', ask: true }], done: [], bot: 'boss', when: { every: 'no' }, state: 'draft' }); say('m2', { kind: 'flow', flow: 'f' }); await until(() => s.last('[asks you first] Post'))
  press(ME, 'f|f', n); await until(() => s.did.includes('flow f'))
  s.look.on = true; say('quiet one', {}); await Bun.sleep(40); expect(s.last('quiet one')).toBeUndefined()
  write(ME, 'and now?'); await until(() => s.did.includes('say and now?')); say('mine', { from: 'you', text: 'and now?' }); say('for the phone', {}); await until(() => s.last('for the phone')); s.phone.stop()
})
only('a bot of another program is left alone, a refused key is said, and cutting off forgets everything', async () => {
  const s = await set(); hook = 'https://other.example'; await expect(s.phone.key(KEY)).rejects.toThrow('another program'); await expect(s.phone.key('nonsense')).rejects.toThrow('not a key'); hook = ''
  let lost = ''; s.phone.onLost = (w) => { lost = w }; refuse = true; await until(() => lost); refuse = false
  await s.phone.key(null); expect(s.store.get('settings', 'settings')!.phoneName).toBeUndefined(); expect(s.store.hidden('key:telegram')).toBeUndefined(); expect(s.store.hidden('phone:who')).toBeUndefined()
})
