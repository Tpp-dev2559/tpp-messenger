/**
 * Returns today's local date as YYYY-MM-DD for database queries and <input type="date">.
 */
export function getLocalTodayString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Returns current local year-month as YYYY-MM.
 */
export function getLocalCurrentMonthString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

/**
 * Given YYYY-MM, returns { startDate: YYYY-MM-01, endDate: YYYY-MM-lastDay }.
 */
export function getMonthDateBounds(yearMonthStr) {
  const [yStr, mStr] = String(yearMonthStr || getLocalCurrentMonthString()).split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  if (!year || !month) {
    const today = getLocalTodayString()
    return { startDate: today, endDate: today }
  }
  const lastDay = new Date(year, month, 0).getDate()
  const mm = String(month).padStart(2, '0')
  const dd = String(lastDay).padStart(2, '0')
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
  }
}

/**
 * Formats YYYY-MM as MM/YYYY (Gregorian).
 */
export function formatMonthMMYYYY(yearMonthStr) {
  const [yStr, mStr] = String(yearMonthStr || '').split('-')
  if (!yStr || !mStr) return String(yearMonthStr || '-')
  return `${mStr.padStart(2, '0')}/${yStr}`
}

/**
 * Formats a YYYY-MM-DD string, Date object, or ISO timestamp strictly as DD/MM/YYYY (Gregorian).
 */
export function formatDateDDMMYYYY(dateInput) {
  if (!dateInput) return '-'

  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim()
    const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (ymdMatch) {
      return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`
    }
  }

  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(date.getTime())) {
    return String(dateInput)
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

/**
 * Formats a HH:mm / HH:mm:ss string, Date object, or ISO timestamp strictly as 24-hour HH:mm.
 */
export function formatTime24H(timeInput) {
  if (!timeInput) return '-'

  if (typeof timeInput === 'string') {
    const trimmed = timeInput.trim()
    const hmsMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
    if (hmsMatch) {
      return `${hmsMatch[1].padStart(2, '0')}:${hmsMatch[2]}`
    }
  }

  const date = timeInput instanceof Date ? timeInput : new Date(timeInput)
  if (Number.isNaN(date.getTime())) {
    return String(timeInput)
  }

  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).format(date)
}
