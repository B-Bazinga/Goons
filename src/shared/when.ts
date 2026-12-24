import type { When } from './types'

export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** "every weekday at 08:00" */
export function whenWords(w: When): string {
  const at = w.at ? ` at ${w.at}` : ''
  if (w.every === 'hours') return `every ${w.hours === 1 ? 'hour' : `${w.hours} hours`}`
  if (w.every === 'day') return `every day${at}`
  if (w.every === 'week') { const d = [...(w.days || [])].sort(); return `${d.join() === '1,2,3,4,5' ? 'every weekday' : d.join() === '6,7' ? 'every weekend day' : `every ${d.map((x) => DAYS[x]).join(', ').replace(/, ([^,]*)$/, ' and $1')}`}${at}` }
  if (w.every === 'month') return `on day ${w.date} of each month${at}`
  if (w.every === 'once') return `once on ${w.on}${at}`
  return 'only when you start it'
}
