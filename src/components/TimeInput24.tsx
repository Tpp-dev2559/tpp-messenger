import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FocusEvent } from 'react'
import { Clock } from 'lucide-react'

export interface TimeInput24Props {
  value?: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
  compact?: boolean
  disabled?: boolean
  id?: string
  name?: string
}

function isValidTimeNumbers(hour: number, minute: number): boolean {
  return (
    Number.isInteger(hour) &&
    Number.isInteger(minute) &&
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59
  )
}

function normalizeValidHHmm(raw: string): string {
  const match = String(raw || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match) return ''
  const h = Number(match[1])
  const m = Number(match[2])
  if (!isValidTimeNumbers(h, m)) return ''
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function formatTypedTime(rawInput: string, prevDraft: string): string {
  const isDeleting = rawInput.length < prevDraft.length
  const filtered = rawInput.replace(/[^\d:]/g, '')

  // Let user backspace smoothly across the colon without re-inserting immediately
  if (isDeleting) {
    const colonIdx = filtered.indexOf(':')
    if (colonIdx !== -1) {
      const hoursPart = filtered.slice(0, colonIdx).replace(/\D/g, '').slice(0, 2)
      const minsPart = filtered
        .slice(colonIdx + 1)
        .replace(/\D/g, '')
        .slice(0, 2)
      return minsPart ? `${hoursPart}:${minsPart}` : `${hoursPart}:`
    }
    const digitsOnly = filtered.replace(/\D/g, '').slice(0, 4)
    if (digitsOnly.length > 2) {
      return `${digitsOnly.slice(0, 2)}:${digitsOnly.slice(2)}`
    }
    return digitsOnly
  }

  // Handle explicit colon typed after 1-2 digits (e.g., "8:" -> "08:")
  if (filtered.includes(':')) {
    const [rawH = '', ...rest] = filtered.split(':')
    const hDigits = rawH.replace(/\D/g, '').slice(0, 2)
    const mDigits = rest.join('').replace(/\D/g, '').slice(0, 2)
    if (!hDigits && !mDigits) return ''
    if (hDigits.length === 1 && rawInput.endsWith(':')) {
      return `0${hDigits}:`
    }
    return mDigits ? `${hDigits}:${mDigits}` : `${hDigits}:`
  }

  // Auto-format continuous digits: 0830 -> 08:30, 1400 -> 14:00
  const digits = filtered.replace(/\D/g, '').slice(0, 4)
  if (digits.length <= 2) {
    return digits
  }
  return `${digits.slice(0, 2)}:${digits.slice(2)}`
}

export default function TimeInput24({
  value = '',
  onChange,
  required = false,
  className = '',
  compact = false,
  disabled = false,
  id,
  name,
}: TimeInput24Props) {
  const normalizedProp = normalizeValidHHmm(value)
  const [draft, setDraft] = useState<string>(normalizedProp)
  const [isInvalid, setIsInvalid] = useState<boolean>(false)
  const isFocusedRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(normalizedProp)
      setIsInvalid(false)
    }
  }, [normalizedProp])

  useEffect(() => {
    if (!inputRef.current) return
    if (isInvalid) {
      inputRef.current.setCustomValidity(
        'กรุณาระบุเวลา 24 ชั่วโมงให้ถูกต้อง (00:00 - 23:59)',
      )
    } else {
      inputRef.current.setCustomValidity('')
    }
  }, [isInvalid, draft])

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const nextDraft = formatTypedTime(e.target.value, draft)
    setDraft(nextDraft)

    if (!nextDraft) {
      setIsInvalid(false)
      if (normalizedProp !== '') {
        onChange('')
      }
      return
    }

    const fullMatch = nextDraft.match(/^(\d{2}):(\d{2})$/)
    if (fullMatch) {
      const h = Number(fullMatch[1])
      const m = Number(fullMatch[2])
      if (isValidTimeNumbers(h, m)) {
        const canonical = `${fullMatch[1]}:${fullMatch[2]}`
        setIsInvalid(false)
        if (canonical !== normalizedProp) {
          onChange(canonical)
        }
      } else {
        setIsInvalid(true)
        if (normalizedProp !== '') {
          onChange('')
        }
      }
      return
    }

    // Immediate hour feedback while typing (e.g. "25" or "25:")
    const hourOnlyMatch = nextDraft.match(/^(\d{2})/)
    if (hourOnlyMatch && Number(hourOnlyMatch[1]) > 23) {
      setIsInvalid(true)
    } else {
      setIsInvalid(false)
    }

    if (normalizedProp !== '') {
      onChange('')
    }
  }

  function handleFocus() {
    isFocusedRef.current = true
  }

  function handleBlur(_e: FocusEvent<HTMLInputElement>) {
    isFocusedRef.current = false
    const trimmed = draft.trim()

    if (!trimmed) {
      setDraft('')
      setIsInvalid(false)
      if (normalizedProp !== '') {
        onChange('')
      }
      return
    }

    const canonical = normalizeValidHHmm(trimmed)
    if (canonical) {
      setDraft(canonical)
      setIsInvalid(false)
      if (canonical !== normalizedProp) {
        onChange(canonical)
      }
      return
    }

    // Incomplete or out-of-range value on blur
    setIsInvalid(true)
    if (normalizedProp !== '') {
      onChange('')
    }
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-xl border bg-white transition ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
      } ${
        isInvalid
          ? 'border-red-400 bg-red-50/40 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-200'
          : 'border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-200'
      } ${className}`}
      title={
        isInvalid
          ? 'เวลาต้องอยู่ระหว่าง 00:00 ถึง 23:59'
          : 'พิมพ์เวลา 24 ชั่วโมง เช่น 0830 หรือ 14:00'
      }
    >
      <Clock
        className={`h-3.5 w-3.5 shrink-0 ${
          isInvalid ? 'text-red-500' : 'text-blue-600'
        }`}
      />
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={5}
        required={required}
        disabled={disabled}
        value={draft}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        placeholder="HH:mm"
        aria-label="เวลา 24 ชั่วโมง (HH:mm)"
        aria-invalid={isInvalid}
        className="w-14 min-w-0 flex-1 bg-transparent font-semibold text-slate-900 tabular-nums placeholder:font-normal placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
      />
    </div>
  )
}
