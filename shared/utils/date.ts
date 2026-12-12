const taipeiFormatter = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/** Use fixed separators because ICU versions differ in their spacing for zh-TW. */
export function formatTaipeiDateTime(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input
  const parts = Object.fromEntries(taipeiFormatter.formatToParts(date).map(({ type, value }) => [type, value]))
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}
