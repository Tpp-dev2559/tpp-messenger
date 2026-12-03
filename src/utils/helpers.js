export const DEFAULT_APP_SETTINGS = {
  staff_pin: '1111',
  admin_pin: '9999',
  telegram_enabled: 'false',
  telegram_bot_token: '',
  telegram_chat_id: '',
  telegram_notify_new_trip: 'true',
  telegram_notify_stop_done: 'true',
  require_pod_photo: 'false',
}

export const DEPARTMENT_SUGGESTIONS = [
  'บัญชีและการเงิน',
  'ฝ่ายขาย',
  'จัดซื้อ',
  'ทรัพยากรบุคคล (HR)',
  'คลังสินค้า / จัดส่ง',
  'ธุรการ',
  'ผู้บริหาร',
]

export const STATUS_BADGES = {
  completed: {
    label: 'เสร็จแล้ว',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  in_progress: {
    label: 'กำลังดำเนินการ',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  pending: {
    label: 'รอดำเนินการ',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
}

export const ROLE_META = {
  messenger: {
    id: 'messenger',
    title: 'พนักงานวิ่งงาน (Messenger)',
    shortLabel: 'พนักงานวิ่งงาน',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  staff: {
    id: 'staff',
    title: 'เจ้าหน้าที่ / ธุรการ (Staff)',
    shortLabel: 'เจ้าหน้าที่ / ธุรการ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  admin: {
    id: 'admin',
    title: 'ผู้ดูแลระบบ (Admin)',
    shortLabel: 'ผู้ดูแลระบบ',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
}

export function getLocalTodayString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatTimeHHMM(timeStr) {
  if (!timeStr) return '-'
  return String(timeStr).slice(0, 5)
}

export function formatCompletedAt(isoStr) {
  if (!isoStr) return null
  const date = new Date(isoStr)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatThaiDate(dateStr) {
  if (!dateStr) return '-'
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return dateStr
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function createEmptyStop(origin = 'TPP') {
  return {
    localId: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    department: '',
    task_detail: '',
    origin,
    destination: '',
    distance_km: '',
    due_time: '',
  }
}

export function hasValidCoordinates(loc) {
  if (!loc) return false
  const lat = Number(loc.lat)
  const lng = Number(loc.lng)
  return (
    loc.lat !== null &&
    loc.lat !== undefined &&
    loc.lng !== null &&
    loc.lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

export function findLocationByName(name, locationsList) {
  const normalized = (name || '').trim().toLowerCase()
  if (!normalized) return null
  return (
    locationsList.find((loc) => (loc.name || '').trim().toLowerCase() === normalized) ||
    null
  )
}

export function isShortGoogleMapsUrl(url) {
  return /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(url || '')
}

export async function expandGoogleMapsUrl(shortUrl) {
  const cleanUrl = shortUrl.trim()

  try {
    const res = await fetch(`https://unshorten.me/json/${encodeURIComponent(cleanUrl)}`)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && data?.resolved_url) {
        return { resolvedUrl: data.resolved_url, htmlContent: '' }
      }
    }
  } catch {
    // Fall through to AllOrigins fallback
  }

  const fallbackRes = await fetch(
    `https://api.allorigins.win/get?url=${encodeURIComponent(cleanUrl)}`,
  )
  if (!fallbackRes.ok) {
    throw new Error(`ไม่สามารถขยายลิงก์สั้นได้ (HTTP ${fallbackRes.status})`)
  }
  const fallbackData = await fallbackRes.json()
  const resolvedUrl = fallbackData?.status?.url || ''
  const htmlContent = fallbackData?.contents || ''

  if (!resolvedUrl && !htmlContent) {
    throw new Error('ไม่สามารถขยายลิงก์สั้นได้')
  }

  return { resolvedUrl, htmlContent }
}

export function parseGoogleMapsUrl(rawUrl) {
  if (!rawUrl || !rawUrl.trim()) return null
  let decoded = rawUrl.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // Use rawUrl as-is if URL decoding fails
  }

  const pinMatch = decoded.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
  if (pinMatch) {
    return { lat: pinMatch[1], lng: pinMatch[2] }
  }

  const atMatch = decoded.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
  if (atMatch) {
    return { lat: atMatch[1], lng: atMatch[2] }
  }

  const queryMatch = decoded.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
  if (queryMatch) {
    return { lat: queryMatch[1], lng: queryMatch[2] }
  }

  const searchMatch = decoded.match(/\/search\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/)
  if (searchMatch) {
    return { lat: searchMatch[1], lng: searchMatch[2] }
  }

  return null
}

export async function fetchOsrmRoadDistanceKm(originLoc, destLoc) {
  if (
    Number(originLoc.lat) === Number(destLoc.lat) &&
    Number(originLoc.lng) === Number(destLoc.lng)
  ) {
    return '0.0'
  }
  const url = `https://router.project-osrm.org/route/v1/driving/${originLoc.lng},${originLoc.lat};${destLoc.lng},${destLoc.lat}?overview=false`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`OSRM HTTP ${response.status}`)
  }
  const data = await response.json()
  if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
    throw new Error('ไม่พบเส้นทางจาก OSRM')
  }
  return (data.routes[0].distance / 1000).toFixed(1)
}

export async function fetchOsrmDistancesFromOrigin(originLoc, targetLocs) {
  const validTargets = targetLocs.filter(hasValidCoordinates)
  const distanceMap = {}
  if (!hasValidCoordinates(originLoc) || validTargets.length === 0) {
    return distanceMap
  }

  const allPoints = [originLoc, ...validTargets]
  const coords = allPoints
    .map((loc) => `${Number(loc.lng)},${Number(loc.lat)}`)
    .join(';')

  const url = `https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=distance`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`OSRM Table HTTP ${response.status}`)
  }
  const data = await response.json()
  if (data.code !== 'Ok' || !Array.isArray(data.distances?.[0])) {
    throw new Error('ไม่สามารถคำนวณระยะทางจาก OSRM Table API ได้')
  }

  const rowDistances = data.distances[0]
  validTargets.forEach((loc, idx) => {
    const meters = rowDistances[idx + 1]
    if (meters !== null && meters !== undefined && Number.isFinite(Number(meters))) {
      distanceMap[loc.id] = Number((Number(meters) / 1000).toFixed(1))
    }
  })

  return distanceMap
}

export async function compressImageToJpegBlob(file, maxWidth = 1024, quality = 0.75) {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'))
      image.src = objectUrl
    })

    let targetWidth = img.naturalWidth || img.width
    let targetHeight = img.naturalHeight || img.height
    if (targetWidth > maxWidth) {
      const ratio = maxWidth / targetWidth
      targetWidth = maxWidth
      targetHeight = Math.round(targetHeight * ratio)
    }

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('เบราว์เซอร์ไม่รองรับการบีบอัดรูปภาพ')
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result)
          else reject(new Error('ไม่สามารถแปลงไฟล์รูปภาพเป็น JPEG ได้'))
        },
        'image/jpeg',
        quality,
      )
    })

    return blob
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function sendTelegramMessage(botToken, chatId, text) {
  const token = (botToken || '').trim()
  const chat = (chatId || '').trim()
  if (!token || !chat) {
    throw new Error('กรุณาระบุ Telegram Bot Token และ Chat ID')
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chat,
      text,
      disable_web_page_preview: false,
    }),
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) {
    throw new Error(data?.description || `Telegram API error (HTTP ${response.status})`)
  }
  return data
}

export async function sendTelegramNotification(settings, message) {
  if (!settings || settings.telegram_enabled !== 'true') return false
  const token = (settings.telegram_bot_token || '').trim()
  const chatId = (settings.telegram_chat_id || '').trim()
  if (!token || !chatId) return false

  try {
    await sendTelegramMessage(token, chatId, message)
    return true
  } catch (err) {
    console.warn('Telegram notification failed:', err)
    return false
  }
}
