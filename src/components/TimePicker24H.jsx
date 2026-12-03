import { Clock } from 'lucide-react'

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

export default function TimePicker24H({
  value = '',
  onChange,
  required = false,
  className = '',
  compact = false,
}) {
  const parts = String(value || '').split(':')
  const rawHour = parts[0] ? parts[0].padStart(2, '0') : ''
  const rawMinute = parts[1] ? parts[1].padStart(2, '0') : ''
  const hour = HOURS_24.includes(rawHour) ? rawHour : ''
  const minute = MINUTES_60.includes(rawMinute) ? rawMinute : ''

  function handleHourChange(nextHour) {
    if (!nextHour) {
      onChange('')
      return
    }
    onChange(`${nextHour}:${minute || '00'}`)
  }

  function handleMinuteChange(nextMinute) {
    if (!nextMinute) {
      onChange('')
      return
    }
    onChange(`${hour || '08'}:${nextMinute}`)
  }

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white ${
        compact ? 'px-2 py-1.5 text-xs' : 'px-2.5 py-2 text-sm'
      } focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-200 ${className}`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0 text-blue-600" />
      <select
        aria-label="ชั่วโมง (24 ชั่วโมง)"
        required={required}
        value={hour}
        onChange={(e) => handleHourChange(e.target.value)}
        className="cursor-pointer bg-transparent font-semibold text-slate-900 tabular-nums focus:outline-none"
      >
        <option value="">--</option>
        {HOURS_24.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="font-bold text-slate-400">:</span>
      <select
        aria-label="นาที"
        required={required}
        value={minute}
        onChange={(e) => handleMinuteChange(e.target.value)}
        className="cursor-pointer bg-transparent font-semibold text-slate-900 tabular-nums focus:outline-none"
      >
        <option value="">--</option>
        {MINUTES_60.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  )
}
