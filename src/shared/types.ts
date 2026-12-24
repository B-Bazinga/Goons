/** What the core and the window both know. */
export type Tool = 'read' | 'write' | 'run' | 'web'
/** one source of AI: a program with your own plan ('claude', 'chatgpt', 'gemini', 'opencode'), or a provider reached with a key */
export type PlanId = string
/** how a source of AI is spoken to */
export type Engines = 'claude' | 'chatgpt' | 'gemini' | 'opencode' | 'key'
export type JobState = 'planning' | 'working' | 'asking' | 'checking' | 'resting' | 'waiting' | 'paused' | 'done' | 'notdone' | 'stopped'

export interface Looks { kind: string; color: string; hat: string; face: string; eyes?: string; wear?: string; seed: number; tempo: number; energy?: number; cheer?: string; boss?: boolean }
export interface Bot { id: string; at: number; name: string; role: string; job: string; line: string; looks: Looks; tools: Tool[]
  /** how much it says, 0 to 2, and how much it jokes, 0 to 2 */ talk: { length: number; humour: number }
  /** made for one job, and leaves after it */ temp?: boolean
  /** when it left the team; its name and face stay for its old jobs, and it can be called back */ left?: number }
export interface Point { text: string; ok?: boolean; proof?: string }
export interface Job {
  id: string; at: number; request: string; title: string; bot: string; checker?: string; state: JobState; folder: string
  /** the room it was given in: 'boss', 'bot:' and the bot, or the id of a chat */ home?: string
  points: Point[]; rounds: number; plan?: PlanId; sessions: Partial<Record<PlanId, string>>
  /** folders the person opened for this job */ grants: string[]
  /** who had the job from when: a bot, or 'you' */ trail: { at: number; who: string }[]
  now?: string; why?: string; ended?: number; resumeAt?: number; model?: string
  /** the parts, when several goons share a job */ team?: string[]
  /** the job this one is a part of */ part?: string; /** parts that have to end first */ after?: string[]
  /** starts only when the person says so */ hold?: string
  /** what a part handed in */ answer?: string
  /** the workflow that started it */ flow?: string
  /** how often it was cut off because Goons closed */ cut?: number
  /** the person has wanted this often: offer a workflow at the end */ often?: boolean
}
/** a talk with the Concierge about one thing. Its id is also its room: 'chat:' and a number */
export interface Chat { id: string; at: number; title: string; /** when something was last said */ last: number; project?: string; /** put away, but not gone */ archived?: number; /** the person chose the title */ named?: boolean }
/** chats that belong together */
export interface Project { id: string; at: number; name: string; /** what every goon that works for it should know */ about?: string }
/** what the person can be asked about, or forbid altogether. Only stricter than Goons itself, never looser. */
export type RuleId = 'read' | 'web' | 'look' | 'folder' | 'app-look' | 'outside' | 'delete' | 'run' | 'app-change' | 'address'
export type MessageKind = 'text' | 'job' | 'result' | 'moved' | 'note' | 'flow' | 'goon'
export interface Message { id: string; at: number; room: string; from: string; kind: MessageKind; text: string; job?: string; flow?: string; /** the goon it is about */ bot?: string; plans?: [PlanId, PlanId]; /** files the person gave */ files?: { name: string; size: number }[]; /** what the bot answered, when it could not all be proven */ answer?: string }

/** One thing a bot wants to do, in one shape for every provider. */
export type Action =
  | { kind: 'read'; path: string; pattern?: string; search?: boolean }
  /** sizes and names only, never what is in a file */
  | { kind: 'measure'; path: string }
  | { kind: 'write'; path: string; text?: string; remove?: boolean; moveTo?: string }
  | { kind: 'run'; command: string; shell: 'bash' | 'powershell'; cwd: string; about?: string }
  | { kind: 'web'; url?: string; query?: string }
  /** a step in a connected app */
  | { kind: 'app'; app: string; title: string; tool: string; input: unknown; reads: boolean; /** the person wants to be asked about reading too */ strict?: boolean; /** the person lets this action happen without asking */ freed?: boolean }
  /** the bot wants to know something from the person */
  | { kind: 'question'; text: string; detail?: string }
  | { kind: 'other'; name: string }
export interface Ask { id: string; at: number; job: string; bot: string; title: string; detail: string; undo: string; canUndo: boolean; folder?: string; key: string; /** a question with an answer in words */ words?: boolean; /** the next step of a workflow waits for this */ hold?: boolean; answer?: 'yes' | 'folder' | 'no'; reason?: string; answered?: number }
export interface Deed { id: string; at: number; job: string; bot: string; plan?: PlanId; what: string; detail: string; verdict: 'free' | 'waiting' | 'yes' | 'refused' | 'note'; by: string; backup?: Backup[]; undone?: number; /** what a connected app answered */ gave?: string }
export interface Backup { path: string; copy: string | null }

export interface Meter { name: string; used: number; resets?: number }
export interface Plan { id: PlanId; at: number; name: string; program: string; found: boolean; signedIn: boolean; on: boolean; order: number; meters: Meter[]; seen?: number; outUntil?: number; note?: string; models: string[]; model: string
  /** missing means: the same as the id */ engine?: Engines; /** which provider, see makers.ts */ maker?: string; url?: string; /** the last letters of the key, the rest never leaves the core */ key?: string; /** tokens a day, then this one rests */ cap?: number
  /** while Goons fetches the maker's program and the person signs in */ setup?: { step: 'get' | 'unpack' | 'sign'; got?: number; of?: number } }
/** what one bot used on one day with one model */
export interface Used { id: string; at: number; day: string; plan: PlanId; bot: string; model: string; input: number; output: number; cached: number; /** in dollars, only where it is known */ cost?: number; turns: number }
export interface AppTool { name: string; title: string; about: string; reads: boolean }
export interface Connection {
  id: string; at: number; /** directly with an MCP server, or one of the many behind Composio's sign-in */ kind: 'hub' | 'mcp'; name: string; slug: string
  state: 'waiting' | 'ready' | 'broken' | 'off'; note?: string; url?: string; command?: string; tools: AppTool[]
  /** which bots may use it; missing means all */ bots?: string[]; /** ask before reading too */ strict?: boolean; /** actions that may change something, but that the person lets happen without asking */ free?: string[]; used?: number
}
/** when a workflow starts by itself */
export interface When { every: 'no' | 'once' | 'hours' | 'day' | 'week' | 'month'; /** "08:00" */ at?: string; /** 1 is Monday, 7 is Sunday */ days?: number[]; /** every so many hours */ hours?: number; /** the day of the month */ date?: number; /** "2026-12-24", for once */ on?: string }
export interface Step { text: string; /** which goon; missing means the workflow's own */ bot?: string; /** the person looks at what is there and says yes before this step starts */ ask?: boolean }
/** work that is done the same way every time */
export interface Flow { id: string; at: number; name: string; /** what comes out of it */ goal: string; steps: Step[]; done: string[]; bot: string; when: When
  /** a draft never runs before the person has said yes */ state: 'draft' | 'on' | 'paused'; next?: number; last?: number; /** runs that failed one after the other */ failed?: number; note?: string; /** the job it was made from */ from?: string }
/** something the person said once and wants kept to always */
export interface Lesson { id: string; at: number; text: string; /** for one bot only */ bot?: string }
export interface Settings { id: 'settings'; at: number; reserve: number; started: boolean
  theme?: 'dark' | 'light' | 'auto'; /** what every bot should know about the person */ about?: string; /** folders the bots may always change files in */ folders?: string[]; /** no light on the taskbar */ quiet?: boolean; /** the person put the first steps away */ settled?: boolean; /** which changes of the data were made already */ step?: number; /** where the person is stricter than Goons */ rules?: Partial<Record<RuleId, 'ask' | 'never'>>; /** the last letters of the Telegram key */ phone?: string; /** who may write to Goons there */ phoneName?: string; /** the Telegram bot that belongs to the person */ phoneBot?: string }
export interface All { bots: Bot[]; jobs: Job[]; messages: Message[]; asks: Ask[]; deeds: Deed[]; plans: Plan[]; settings: Settings[]; usage: Used[]; connections: Connection[]; flows: Flow[]; lessons: Lesson[]; chats: Chat[]; projects: Project[] }
export type Table = keyof All
export type Push = { t: 'all'; all: All; home: string } | { t: 'row'; table: Table; row: { id: string } } | { t: 'gone'; table: Table; id: string }
