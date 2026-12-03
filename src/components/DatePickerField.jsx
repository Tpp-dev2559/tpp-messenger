import { useRef } from 'react'
import { Calendar } from 'lucide-react'
import { formatDateDDMMYYYY } from '../utils/dateTime'

export default function DatePickerField({
  value,
  onChange,
  required = false,
  className = '',
}) {
  const inputRef = useRef(null)

  return (
    <div
      onClick={() => inputRef.current?.showPicker?.()}
      className={`relative inline-flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 transition hover:border-blue-400 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-200 ${className}`}
    >
      <span className="tabular-nums">{formatDateDDMMYYYY(value)}</span>
      <Calendar className="h-4 w-4 shrink-0 text-blue-600" />
      <input
        ref={inputRef}
        type="date"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="เลือกวันที่"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  )
}
