import { Database } from 'bun:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { All, Table } from '../shared/types'

/** Where a folder really is, also when the way there is a link or a Windows short name. The rules compare real places, so these two must be real as well. */
export function truly(p: string): string {
  try { return realpathSync.native(p) } catch { /* not made yet */ }
  try { return join(realpathSync.native(dirname(p)), basename(p)) } catch { return p }
}
export const home = truly(process.env.GOONS_HOME || join(homedir(), '.goons'))
export const work = truly(process.env.GOONS_WORK || join(homedir(), 'Goons'))
export const newId = () => randomUUID().slice(0, 13)

const TABLES: Table[] = ['bots', 'jobs', 'messages', 'asks', 'deeds', 'plans', 'settings', 'usage', 'connections', 'flows', 'lessons', 'chats', 'projects']
type Row<T extends Table> = All[T][number]

/** Everything that must survive a restart. One small table per kind of thing, each row kept as JSON. */
export class Store {
  db: Database
  onChange: (table: Table, row: { id: string } | null, id: string) => void = () => {}
  /** the phone listens too */ onAlso: (table: Table, row: { id: string } | null) => void = () => {}
  constructor(file = join(home, 'goons.db')) {
    if (file !== ':memory:') mkdirSync(home, { recursive: true })
    this.db = new Database(file, { create: true })
    this.db.exec('pragma journal_mode=wal; pragma synchronous=normal; pragma busy_timeout=3000')
    for (const t of TABLES) this.db.exec(`create table if not exists ${t}(id text primary key, at integer not null, data text not null); create index if not exists ${t}_at on ${t}(at)`)
    // what the window never gets to see: keys, sign-ins and long descriptions of tools
    this.db.exec('create table if not exists hidden(id text primary key, data text not null)')
    // the record only grows
    this.db.exec(`create trigger if not exists deeds_stay before delete on deeds begin select raise(abort,'the record cannot be deleted'); end`)
  }
  put<T extends Table>(table: T, row: Row<T>): Row<T> {
    this.db.query(`insert into ${table}(id,at,data) values(?,?,?) on conflict(id) do update set data=excluded.data`).run(row.id, row.at, JSON.stringify(row))
    this.onChange(table, row, row.id); this.onAlso(table, row)
    return row
  }
  get<T extends Table>(table: T, id: string): Row<T> | undefined {
    const r = this.db.query(`select data from ${table} where id=?`).get(id) as { data: string } | null
    return r ? JSON.parse(r.data) : undefined
  }
  /** change some fields of a row and return it */
  set<T extends Table>(table: T, id: string, change: Partial<Row<T>>): Row<T> {
    const row = this.get(table, id)
    if (!row) throw new Error(`${table} ${id} is not there`)
    return this.put(table, { ...row, ...change, id })
  }
  all<T extends Table>(table: T, limit = 1000): Row<T>[] {
    return (this.db.query(`select data from (select data,at,rowid r from ${table} order by at desc, r desc limit ?) order by at, r`).all(limit) as { data: string }[]).map((r) => JSON.parse(r.data))
  }
  remove(table: Exclude<Table, 'deeds'>, id: string) {
    this.db.query(`delete from ${table} where id=?`).run(id)
    this.onChange(table, null, id)
  }
  hide(id: string, text: string | null) { if (text === null) this.db.query('delete from hidden where id=?').run(id); else this.db.query('insert into hidden(id,data) values(?,?) on conflict(id) do update set data=excluded.data').run(id, text) }
  hidden(id: string): string | undefined { return (this.db.query('select data from hidden where id=?').get(id) as { data: string } | null)?.data }
  everything(): All {
    return { bots: this.all('bots'), jobs: this.all('jobs', 400), messages: this.all('messages', 3000), asks: this.all('asks', 200), deeds: this.all('deeds', 1000), plans: this.all('plans'), settings: this.all('settings'), usage: this.all('usage', 4000), connections: this.all('connections'), flows: this.all('flows'), lessons: this.all('lessons'), chats: this.all('chats'), projects: this.all('projects') }
  }
  close() { this.db.close() }
}
