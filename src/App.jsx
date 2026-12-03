import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Route,
  Settings,
  Smartphone,
  Table2,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react'
import { supabase } from './supabaseClient'
import HomePortal from './components/HomePortal'
import PinKeypadModal from './components/PinKeypadModal'
import PodUploadModal from './components/PodUploadModal'
import PhotoLightboxModal from './components/PhotoLightboxModal'
import AdminSettingsTab from './components/AdminSettingsTab'
import LocationsTab from './components/LocationsTab'
import DatePickerField from './components/DatePickerField'
import TimePicker24H from './components/TimePicker24H'
import EditTripModal from './components/EditTripModal'
import EditStopModal from './components/EditStopModal'
import {
  createEmptyStop,
  DEFAULT_APP_SETTINGS,
  DEPARTMENT_SUGGESTIONS,
  fetchOsrmDistancesFromOrigin,
  fetchOsrmRoadDistanceKm,
  findLocationByName,
  hasValidCoordinates,
  ROLE_META,
  sendTelegramNotification,
  STATUS_BADGES,
} from './utils/helpers'
import {
  formatDateDDMMYYYY,
  formatTime24H,
  getLocalTodayString,
} from './utils/dateTime'

const ROLE_STORAGE_KEY = 'tpp_messenger_role'

function getInitialStoredRole() {
  try {
    const saved = sessionStorage.getItem(ROLE_STORAGE_KEY)
    if (saved === 'messenger' || saved === 'staff' || saved === 'admin') {
      return saved
    }
  } catch {
    // Ignore storage access errors
  }
  return null
}

export default function App() {
  // App settings & role state (Phase 3)
  const [appSettings, setAppSettings] = useState(DEFAULT_APP_SETTINGS)
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [userRole, setUserRole] = useState(getInitialStoredRole)
  const [pendingRoleForPin, setPendingRoleForPin] = useState(null)

  const [activeTab, setActiveTab] = useState('operations')
  const [selectedDate, setSelectedDate] = useState(getLocalTodayString)
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [deletingTripId, setDeletingTripId] = useState(null)
  const [deletingStopId, setDeletingStopId] = useState(null)
  const [editingTrip, setEditingTrip] = useState(null)
  const [editingStopTarget, setEditingStopTarget] = useState(null)

  // POD modal & Lightbox preview state
  const [podTarget, setPodTarget] = useState(null)
  const [previewPhoto, setPreviewPhoto] = useState(null)

  // Locations state (Coordinate-based)
  const [locations, setLocations] = useState([])
  const [loadingLocations, setLoadingLocations] = useState(true)
  const [tppDistances, setTppDistances] = useState({})
  const [loadingTppDistances, setLoadingTppDistances] = useState(false)

  // Inline insert-stop state (Staff/Admin)
  const [insertStopTripId, setInsertStopTripId] = useState(null)
  const [insertStopForm, setInsertStopForm] = useState(() => createEmptyStop('TPP'))
  const [insertingStop, setInsertingStop] = useState(false)
  const [calculatingInsertOsrm, setCalculatingInsertOsrm] = useState(false)

  // Form state for "เพิ่มรอบวิ่ง"
  const [tripDate, setTripDate] = useState(getLocalTodayString)
  const [departureTime, setDepartureTime] = useState('08:30')
  const [messengerName, setMessengerName] = useState('แมสเซ็นเจอร์ 1')
  const [stopsForm, setStopsForm] = useState([createEmptyStop('TPP')])
  const [calculatingStopIds, setCalculatingStopIds] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [formFeedback, setFormFeedback] = useState({ type: '', text: '' })

  const osrmSeqRef = useRef({})

  const fetchAppSettings = useCallback(async () => {
    setLoadingSettings(true)
    try {
      const { data, error } = await supabase.from('app_settings').select('key, value')
      if (error) throw error

      const merged = { ...DEFAULT_APP_SETTINGS }
      for (const row of data || []) {
        if (row.key) {
          merged[row.key] = row.value ?? ''
        }
      }
      setAppSettings(merged)
    } catch (err) {
      console.warn('Could not load app_settings, using defaults:', err)
    } finally {
      setLoadingSettings(false)
    }
  }, [])

  const fetchTrips = useCallback(async (dateValue) => {
    setLoading(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase
        .from('trips')
        .select('*, trip_stops(*)')
        .eq('trip_date', dateValue)
        .order('departure_time', { ascending: true })

      if (error) throw error

      const normalized = (data || []).map((trip) => ({
        ...trip,
        trip_stops: [...(trip.trip_stops || [])].sort(
          (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0),
        ),
      }))
      setTrips(normalized)
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถโหลดข้อมูลรอบวิ่งจาก Supabase ได้')
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchLocations = useCallback(async () => {
    setLoadingLocations(true)
    try {
      const { data, error } = await supabase
        .from('locations')
        .select('*')
        .order('name', { ascending: true })

      if (error) throw error
      setLocations(data || [])
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถโหลดข้อมูลสถานที่จาก Supabase ได้')
    } finally {
      setLoadingLocations(false)
    }
  }, [])

  useEffect(() => {
    fetchAppSettings()
    fetchLocations()
  }, [fetchAppSettings, fetchLocations])

  useEffect(() => {
    if (userRole) {
      fetchTrips(selectedDate)
    }
  }, [userRole, selectedDate, fetchTrips])

  useEffect(() => {
    let cancelled = false

    async function loadDistancesFromTpp() {
      const tppLoc = findLocationByName('TPP', locations)
      if (!tppLoc || !hasValidCoordinates(tppLoc)) {
        setTppDistances({})
        setLoadingTppDistances(false)
        return
      }

      const otherLocs = locations.filter((loc) => loc.id !== tppLoc.id)
      if (otherLocs.length === 0) {
        setTppDistances({ [tppLoc.id]: 0 })
        setLoadingTppDistances(false)
        return
      }

      setLoadingTppDistances(true)
      try {
        const distances = await fetchOsrmDistancesFromOrigin(tppLoc, otherLocs)
        if (!cancelled) {
          setTppDistances({ ...distances, [tppLoc.id]: 0 })
        }
      } catch {
        if (!cancelled) {
          setTppDistances({ [tppLoc.id]: 0 })
        }
      } finally {
        if (!cancelled) {
          setLoadingTppDistances(false)
        }
      }
    }

    loadDistancesFromTpp()
    return () => {
      cancelled = true
    }
  }, [locations])

  const sortedLocations = useMemo(() => {
    const tppLoc = findLocationByName('TPP', locations)
    const enriched = locations.map((loc) => {
      const isTpp = Boolean(tppLoc && loc.id === tppLoc.id)
      const distanceFromTpp = isTpp
        ? 0
        : tppDistances[loc.id] !== undefined
          ? tppDistances[loc.id]
          : null
      return { ...loc, isTpp, distanceFromTpp }
    })

    return enriched.sort((a, b) => {
      if (a.isTpp && !b.isTpp) return -1
      if (!a.isTpp && b.isTpp) return 1

      const aHasDist = a.distanceFromTpp !== null
      const bHasDist = b.distanceFromTpp !== null

      if (aHasDist && bHasDist) {
        if (a.distanceFromTpp !== b.distanceFromTpp) {
          return a.distanceFromTpp - b.distanceFromTpp
        }
      } else if (aHasDist) {
        return -1
      } else if (bHasDist) {
        return 1
      }

      return (a.name || '').localeCompare(b.name || '', 'th')
    })
  }, [locations, tppDistances])

  const summaryStats = useMemo(() => {
    let totalStops = 0
    let completedStops = 0
    let totalDistance = 0

    for (const trip of trips) {
      for (const stop of trip.trip_stops) {
        totalStops += 1
        if (stop.status === 'completed') completedStops += 1
        totalDistance += Number(stop.distance_km) || 0
      }
    }

    return {
      totalTrips: trips.length,
      totalStops,
      completedStops,
      totalDistance,
    }
  }, [trips])

  function enterRole(role) {
    setUserRole(role)
    setActiveTab('operations')
    try {
      sessionStorage.setItem(ROLE_STORAGE_KEY, role)
    } catch {
      // Ignore storage errors
    }
  }

  function handleSelectPortalRole(role) {
    if (role === 'messenger') {
      enterRole('messenger')
      return
    }
    setPendingRoleForPin(role)
  }

  function handleVerifyPin(targetRole, enteredPin) {
    const isStaffValid =
      enteredPin === appSettings.staff_pin || enteredPin === appSettings.admin_pin
    const isAdminValid = enteredPin === appSettings.admin_pin

    const valid = targetRole === 'admin' ? isAdminValid : isStaffValid
    if (!valid) return false

    setPendingRoleForPin(null)
    enterRole(targetRole)
    return true
  }

  function handleExitRole() {
    setUserRole(null)
    setActiveTab('operations')
    setInsertStopTripId(null)
    setPodTarget(null)
    setEditingTrip(null)
    setEditingStopTarget(null)
    try {
      sessionStorage.removeItem(ROLE_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }

  const canManageTrips = userRole === 'staff' || userRole === 'admin'
  const isAdmin = userRole === 'admin'

  function canDeleteTrip(trip) {
    if (isAdmin) return true
    if (!canManageTrips) return false
    if (trip.status === 'completed') return false
    return !(trip.trip_stops || []).some((s) => s.status === 'completed')
  }

  function canDeleteStop(stop) {
    if (isAdmin) return true
    if (!canManageTrips) return false
    return stop.status !== 'completed'
  }

  async function triggerOsrmForStop(localId, originName, destName) {
    const originLoc = findLocationByName(originName, locations)
    const destLoc = findLocationByName(destName, locations)

    if (!hasValidCoordinates(originLoc) || !hasValidCoordinates(destLoc)) {
      return
    }

    const nextSeq = (osrmSeqRef.current[localId] || 0) + 1
    osrmSeqRef.current[localId] = nextSeq

    setCalculatingStopIds((prev) => ({ ...prev, [localId]: true }))
    try {
      const km = await fetchOsrmRoadDistanceKm(originLoc, destLoc)
      if (osrmSeqRef.current[localId] !== nextSeq) return
      setStopsForm((prev) =>
        prev.map((stop) =>
          stop.localId === localId ? { ...stop, distance_km: km } : stop,
        ),
      )
    } catch {
      // Keep distance editable manually if OSRM request fails
    } finally {
      if (osrmSeqRef.current[localId] === nextSeq) {
        setCalculatingStopIds((prev) => {
          const copy = { ...prev }
          delete copy[localId]
          return copy
        })
      }
    }
  }

  async function triggerOsrmForInsertStop(originName, destName) {
    const originLoc = findLocationByName(originName, locations)
    const destLoc = findLocationByName(destName, locations)

    if (!hasValidCoordinates(originLoc) || !hasValidCoordinates(destLoc)) {
      return
    }

    const nextSeq = (osrmSeqRef.current.insert || 0) + 1
    osrmSeqRef.current.insert = nextSeq

    setCalculatingInsertOsrm(true)
    try {
      const km = await fetchOsrmRoadDistanceKm(originLoc, destLoc)
      if (osrmSeqRef.current.insert !== nextSeq) return
      setInsertStopForm((prev) => ({ ...prev, distance_km: km }))
    } catch {
      // Keep distance editable manually if OSRM request fails
    } finally {
      if (osrmSeqRef.current.insert === nextSeq) {
        setCalculatingInsertOsrm(false)
      }
    }
  }

  async function handleConfirmCompleteStop(trip, stop, photoUrl) {
    const completedAtIso = new Date().toISOString()

    const updatePayload = {
      status: 'completed',
      completed_at: completedAtIso,
      ...(photoUrl ? { photo_url: photoUrl } : {}),
    }

    const { error: stopError } = await supabase
      .from('trip_stops')
      .update(updatePayload)
      .eq('id', stop.id)

    if (stopError) throw stopError

    const remainingIncomplete = trip.trip_stops.some(
      (item) => item.id !== stop.id && item.status !== 'completed',
    )
    const nextTripStatus = remainingIncomplete ? 'in_progress' : 'completed'

    if (trip.status !== nextTripStatus) {
      const { error: tripError } = await supabase
        .from('trips')
        .update({ status: nextTripStatus })
        .eq('id', trip.id)

      if (tripError) throw tripError
    }

    setTrips((prev) =>
      prev.map((t) => {
        if (t.id !== trip.id) return t
        return {
          ...t,
          status: nextTripStatus,
          trip_stops: t.trip_stops.map((s) =>
            s.id === stop.id
              ? {
                  ...s,
                  status: 'completed',
                  completed_at: completedAtIso,
                  photo_url: photoUrl || s.photo_url,
                }
              : s,
          ),
        }
      }),
    )

    setPodTarget(null)

    // Send Telegram notification if enabled
    if (
      appSettings.telegram_enabled === 'true' &&
      appSettings.telegram_notify_stop_done === 'true'
    ) {
      const doneCount =
        trip.trip_stops.filter((s) => s.status === 'completed' || s.id === stop.id)
          .length
      const totalCount = trip.trip_stops.length
      const doneTime = formatTime24H(completedAtIso)
      const lines = [
        `✅ ส่งงานสำเร็จ (จุดที่ ${stop.stop_order}/${totalCount})`,
        `📅 วันที่: ${formatDateDDMMYYYY(trip.trip_date)} | รอบออก: ${formatTime24H(
          trip.departure_time,
        )}`,
        `🛵 พนักงาน: ${trip.messenger_name || '-'}`,
        `🏢 แผนก: ${stop.department}`,
        `📦 งาน: ${stop.task_detail}`,
        `📍 เส้นทาง: ${stop.origin} ➔ ${stop.destination} (${Number(
          stop.distance_km,
        ).toFixed(1)} km)`,
        `⏰ เวลาเสร็จจริง: ${doneTime}`,
      ]
      if (photoUrl) {
        lines.push(`📸 รูปหลักฐาน: ${photoUrl}`)
      }
      if (!remainingIncomplete) {
        const totalTripKm = trip.trip_stops.reduce(
          (sum, s) => sum + (Number(s.distance_km) || 0),
          0,
        )
        lines.push(
          `🏁 ปิดรอบวิ่งเรียบร้อยแล้ว! (${doneCount}/${totalCount} จุด | รวม ${totalTripKm.toFixed(
            1,
          )} km)`,
        )
      }
      sendTelegramNotification(appSettings, lines.join('\n'))
    }
  }

  async function handleDeleteTrip(trip) {
    if (!canDeleteTrip(trip) || deletingTripId) return
    const confirmed = window.confirm(
      `ยืนยันลบรอบวิ่งเวลา ${formatTime24H(trip.departure_time)} (${trip.messenger_name || 'ไม่ระบุชื่อ'}) และจุดแวะทั้งหมด ${trip.trip_stops.length} จุด ใช่หรือไม่?`,
    )
    if (!confirmed) return

    setDeletingTripId(trip.id)
    setErrorMessage('')
    try {
      const { error: stopsError } = await supabase
        .from('trip_stops')
        .delete()
        .eq('trip_id', trip.id)

      if (stopsError) throw stopsError

      const { error: tripError } = await supabase
        .from('trips')
        .delete()
        .eq('id', trip.id)

      if (tripError) throw tripError

      setTrips((prev) => prev.filter((t) => t.id !== trip.id))
      if (insertStopTripId === trip.id) {
        setInsertStopTripId(null)
      }
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถลบรอบวิ่งได้')
    } finally {
      setDeletingTripId(null)
    }
  }

  async function handleDeleteSingleStop(trip, stop) {
    if (!canDeleteStop(stop) || deletingStopId) return
    const isLastStop = trip.trip_stops.length <= 1
    if (isLastStop && !canDeleteTrip(trip)) return

    const confirmMsg = isLastStop
      ? `จุดแวะที่ ${stop.stop_order} (${stop.destination}) เป็นจุดสุดท้ายของรอบวิ่ง หากลบจะลบรอบวิ่งเวลา ${formatTime24H(
          trip.departure_time,
        )} นี้ทั้งหมด ต้องการลบใช่หรือไม่?`
      : `ยืนยันลบจุดแวะที่ ${stop.stop_order} (${stop.destination}) ใช่หรือไม่?`

    if (!window.confirm(confirmMsg)) return

    setDeletingStopId(stop.id)
    setErrorMessage('')
    try {
      const { error: delStopError } = await supabase
        .from('trip_stops')
        .delete()
        .eq('id', stop.id)
      if (delStopError) throw delStopError

      if (isLastStop) {
        const { error: delTripError } = await supabase
          .from('trips')
          .delete()
          .eq('id', trip.id)
        if (delTripError) throw delTripError

        setTrips((prev) => prev.filter((t) => t.id !== trip.id))
        if (insertStopTripId === trip.id) setInsertStopTripId(null)
        return
      }

      const firstOrigin = trip.trip_stops[0]?.origin || 'TPP'
      const remaining = trip.trip_stops
        .filter((s) => s.id !== stop.id)
        .map((s, idx) => ({ ...s, stop_order: idx + 1 }))

      // Re-chain origins (keeping Stop 1's origin intact) and recalculate OSRM for changed legs
      for (let i = 0; i < remaining.length; i += 1) {
        const expectedOrigin = i === 0 ? firstOrigin : remaining[i - 1].destination
        if (remaining[i].origin !== expectedOrigin) {
          remaining[i].origin = expectedOrigin
          const originLoc = findLocationByName(expectedOrigin, locations)
          const destLoc = findLocationByName(remaining[i].destination, locations)
          if (hasValidCoordinates(originLoc) && hasValidCoordinates(destLoc)) {
            try {
              remaining[i].distance_km = Number(
                await fetchOsrmRoadDistanceKm(originLoc, destLoc),
              )
            } catch {
              // Keep existing distance if OSRM request fails
            }
          }
        }
      }

      const reindexPayload = remaining.map((s) => ({
        id: s.id,
        trip_id: trip.id,
        stop_order: s.stop_order,
        department: s.department,
        task_detail: s.task_detail,
        origin: s.origin,
        destination: s.destination,
        distance_km: Number(s.distance_km),
        due_time: s.due_time,
        status: s.status,
        completed_at: s.completed_at,
        photo_url: s.photo_url,
      }))

      const { error: upsertError } = await supabase
        .from('trip_stops')
        .upsert(reindexPayload, { onConflict: 'id' })
      if (upsertError) throw upsertError

      const allDone = remaining.every((s) => s.status === 'completed')
      const anyDone = remaining.some((s) => s.status === 'completed')
      const nextTripStatus = allDone
        ? 'completed'
        : anyDone
          ? 'in_progress'
          : 'pending'

      if (trip.status !== nextTripStatus) {
        const { error: tripError } = await supabase
          .from('trips')
          .update({ status: nextTripStatus })
          .eq('id', trip.id)
        if (tripError) throw tripError
      }

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id
            ? { ...t, status: nextTripStatus, trip_stops: remaining }
            : t,
        ),
      )
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถลบจุดแวะได้')
    } finally {
      setDeletingStopId(null)
    }
  }

  async function handleTripEdited(newTripDate) {
    setEditingTrip(null)
    if (newTripDate === selectedDate) {
      await fetchTrips(selectedDate)
    } else {
      setSelectedDate(newTripDate)
    }
  }

  function handleStopEdited(tripId, updatedStops, nextTripStatus) {
    setEditingStopTarget(null)
    setTrips((prev) =>
      prev.map((t) => {
        if (t.id !== tripId) return t
        return {
          ...t,
          status: nextTripStatus,
          trip_stops: updatedStops,
        }
      }),
    )
  }

  function handleOpenInsertStop(trip) {
    if (insertStopTripId === trip.id) {
      setInsertStopTripId(null)
      return
    }
    const lastStop = trip.trip_stops[trip.trip_stops.length - 1]
    setInsertStopForm(createEmptyStop(lastStop?.destination || 'TPP'))
    setCalculatingInsertOsrm(false)
    setInsertStopTripId(trip.id)
  }

  function handleInsertStopFieldChange(field, value) {
    const updated = { ...insertStopForm, [field]: value }
    setInsertStopForm(updated)

    if (field === 'origin' || field === 'destination') {
      triggerOsrmForInsertStop(updated.origin, updated.destination)
    }
  }

  async function handleSubmitInsertStop(e, trip) {
    e.preventDefault()
    setErrorMessage('')

    if (
      !insertStopForm.department.trim() ||
      !insertStopForm.task_detail.trim() ||
      !insertStopForm.origin.trim() ||
      !insertStopForm.destination.trim() ||
      insertStopForm.distance_km === '' ||
      !insertStopForm.due_time
    ) {
      setErrorMessage('กรุณากรอกข้อมูลจุดแวะที่ต้องการแทรกให้ครบทุกช่อง')
      return
    }

    setInsertingStop(true)
    try {
      const maxOrder = trip.trip_stops.reduce(
        (max, s) => Math.max(max, s.stop_order || 0),
        0,
      )
      const nextOrder = maxOrder + 1

      const { data: insertedStop, error: stopError } = await supabase
        .from('trip_stops')
        .insert({
          trip_id: trip.id,
          stop_order: nextOrder,
          department: insertStopForm.department.trim(),
          task_detail: insertStopForm.task_detail.trim(),
          origin: insertStopForm.origin.trim(),
          destination: insertStopForm.destination.trim(),
          distance_km: Number(insertStopForm.distance_km),
          due_time: insertStopForm.due_time,
          status: 'pending',
        })
        .select()
        .single()

      if (stopError) throw stopError

      const nextTripStatus = trip.status === 'completed' ? 'in_progress' : trip.status
      if (trip.status === 'completed') {
        const { error: tripError } = await supabase
          .from('trips')
          .update({ status: nextTripStatus })
          .eq('id', trip.id)

        if (tripError) throw tripError
      }

      setTrips((prev) =>
        prev.map((t) => {
          if (t.id !== trip.id) return t
          return {
            ...t,
            status: nextTripStatus,
            trip_stops: [...t.trip_stops, insertedStop].sort(
              (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0),
            ),
          }
        }),
      )

      setInsertStopTripId(null)
      setInsertStopForm(createEmptyStop('TPP'))

      // Telegram notification for urgent inserted stop
      if (
        appSettings.telegram_enabled === 'true' &&
        appSettings.telegram_notify_new_trip === 'true'
      ) {
        const lines = [
          `⚡ แทรกจุดแวะด่วน (จุดที่ ${insertedStop.stop_order})`,
          `📅 วันที่: ${formatDateDDMMYYYY(trip.trip_date)} | รอบออก: ${formatTime24H(
            trip.departure_time,
          )}`,
          `🛵 พนักงาน: ${trip.messenger_name || '-'}`,
          `🏢 แผนก: ${insertedStop.department}`,
          `📦 งาน: ${insertedStop.task_detail}`,
          `📍 เส้นทาง: ${insertedStop.origin} ➔ ${insertedStop.destination} (${Number(
            insertedStop.distance_km,
          ).toFixed(1)} km)`,
          `⏱️ กำหนดเสร็จ: ${formatTime24H(insertedStop.due_time)}`,
        ]
        sendTelegramNotification(appSettings, lines.join('\n'))
      }
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถแทรกจุดแวะใหม่ได้')
    } finally {
      setInsertingStop(false)
    }
  }

  function handleStopFieldChange(index, field, value) {
    const next = stopsForm.map((item) => ({ ...item }))
    next[index][field] = value

    if (field === 'destination' && index + 1 < next.length) {
      next[index + 1].origin = value
    }

    setStopsForm(next)

    if (field === 'origin' || field === 'destination') {
      const currentStop = next[index]
      triggerOsrmForStop(
        currentStop.localId,
        currentStop.origin,
        currentStop.destination,
      )

      if (field === 'destination' && index + 1 < next.length) {
        const nextStop = next[index + 1]
        triggerOsrmForStop(nextStop.localId, nextStop.origin, nextStop.destination)
      }
    }
  }

  function handleAddStop() {
    setStopsForm((prev) => {
      const lastDestination = prev.length > 0 ? prev[prev.length - 1].destination : 'TPP'
      return [...prev, createEmptyStop(lastDestination || '')]
    })
  }

  function handleRemoveStop(index) {
    if (stopsForm.length <= 1) return
    const firstOrigin = stopsForm[0]?.origin || 'TPP'
    const filtered = stopsForm
      .filter((_, i) => i !== index)
      .map((item) => ({ ...item }))

    if (index === 0 && filtered.length > 0 && filtered[0].origin !== firstOrigin) {
      filtered[0].origin = firstOrigin
      setStopsForm(filtered)
      triggerOsrmForStop(
        filtered[0].localId,
        filtered[0].origin,
        filtered[0].destination,
      )
      return
    }

    if (index > 0 && index < filtered.length) {
      filtered[index].origin = filtered[index - 1].destination
      setStopsForm(filtered)
      triggerOsrmForStop(
        filtered[index].localId,
        filtered[index].origin,
        filtered[index].destination,
      )
      return
    }
    setStopsForm(filtered)
  }

  const formTotalDistance = useMemo(
    () =>
      stopsForm.reduce((sum, s) => {
        const val = parseFloat(s.distance_km)
        return sum + (Number.isFinite(val) ? val : 0)
      }, 0),
    [stopsForm],
  )

  async function handleCreateTrip(e) {
    e.preventDefault()
    setFormFeedback({ type: '', text: '' })

    if (!tripDate || !departureTime || !messengerName.trim()) {
      setFormFeedback({
        type: 'error',
        text: 'กรุณากรอกวันที่ เวลาออก และชื่อพนักงานส่งเอกสารให้ครบถ้วน',
      })
      return
    }

    for (let i = 0; i < stopsForm.length; i += 1) {
      const s = stopsForm[i]
      if (
        !s.department.trim() ||
        !s.task_detail.trim() ||
        !s.origin.trim() ||
        !s.destination.trim() ||
        s.distance_km === '' ||
        !s.due_time
      ) {
        setFormFeedback({
          type: 'error',
          text: `กรุณากรอกข้อมูลจุดแวะที่ ${i + 1} ให้ครบทุกช่อง`,
        })
        return
      }
    }

    setSubmitting(true)
    try {
      const { data: createdTrip, error: tripError } = await supabase
        .from('trips')
        .insert({
          trip_date: tripDate,
          departure_time: departureTime,
          messenger_name: messengerName.trim(),
          status: 'pending',
        })
        .select()
        .single()

      if (tripError) throw tripError

      const stopRows = stopsForm.map((s, idx) => ({
        trip_id: createdTrip.id,
        stop_order: idx + 1,
        department: s.department.trim(),
        task_detail: s.task_detail.trim(),
        origin: s.origin.trim(),
        destination: s.destination.trim(),
        distance_km: Number(s.distance_km),
        due_time: s.due_time,
        status: 'pending',
      }))

      const { error: stopsError } = await supabase.from('trip_stops').insert(stopRows)
      if (stopsError) throw stopsError

      setFormFeedback({
        type: 'success',
        text: `บันทึกรอบวิ่งวันที่ ${formatDateDDMMYYYY(tripDate)} เวลา ${formatTime24H(
          departureTime,
        )} (${stopRows.length} จุดแวะ) เรียบร้อยแล้ว`,
      })

      setStopsForm([createEmptyStop('TPP')])

      if (selectedDate === tripDate) {
        await fetchTrips(tripDate)
      } else {
        setSelectedDate(tripDate)
      }

      // Send Telegram notification for new trip
      if (
        appSettings.telegram_enabled === 'true' &&
        appSettings.telegram_notify_new_trip === 'true'
      ) {
        const totalKm = stopRows.reduce(
          (sum, r) => sum + (Number(r.distance_km) || 0),
          0,
        )
        const stopLines = stopRows.map(
          (r) =>
            `${r.stop_order}. [${r.department}] ${r.task_detail}\n    📍 ${r.origin} ➔ ${r.destination} (${r.distance_km.toFixed(
              1,
            )} km | เสร็จ ${formatTime24H(r.due_time)})`,
        )
        const lines = [
          `🛵 เปิดรอบวิ่งงานใหม่`,
          `📅 วันที่: ${formatDateDDMMYYYY(tripDate)} | ออก: ${formatTime24H(departureTime)}`,
          `👤 พนักงาน: ${messengerName.trim()}`,
          `📏 ระยะทางรวม: ${totalKm.toFixed(1)} km (${stopRows.length} จุดแวะ)`,
          '',
          ...stopLines,
        ]
        sendTelegramNotification(appSettings, lines.join('\n'))
      }
    } catch (err) {
      setFormFeedback({
        type: 'error',
        text: err.message || 'เกิดข้อผิดพลาดในการบันทึกรอบวิ่ง',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // Render Home Portal if no role selected yet
  if (!userRole) {
    return (
      <>
        <HomePortal
          onSelectRole={handleSelectPortalRole}
          loadingSettings={loadingSettings}
        />
        <PinKeypadModal
          targetRole={pendingRoleForPin}
          onVerify={handleVerifyPin}
          onClose={() => setPendingRoleForPin(null)}
        />
      </>
    )
  }

  const roleMeta = ROLE_META[userRole] || ROLE_META.messenger
  const showOperationsView =
    userRole === 'messenger' || activeTab === 'operations'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Shared datalists for origin/destination & department suggestions */}
      <datalist id="locations-list">
        {sortedLocations.map((loc) => (
          <option key={loc.id} value={loc.name}>
            {hasValidCoordinates(loc)
              ? `${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}${
                  loc.distanceFromTpp !== null
                    ? ` (${loc.distanceFromTpp.toFixed(1)} km จาก TPP)`
                    : ''
                }`
              : loc.name}
          </option>
        ))}
      </datalist>
      <datalist id="department-suggestions">
        {DEPARTMENT_SUGGESTIONS.map((dept) => (
          <option key={dept} value={dept} />
        ))}
      </datalist>

      {/* Top Navbar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900">
                    TPP Messenger Tracking
                  </h1>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${roleMeta.badgeClass}`}
                  >
                    {roleMeta.shortLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {userRole === 'messenger'
                    ? 'โหมดพนักงานวิ่งงาน — กดส่งงานและแนบรูปหลักฐาน'
                    : 'ระบบติดตามงานและคำนวณระยะทางพนักงานส่งเอกสาร'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExitRole}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span>เปลี่ยนโหมด / หน้าแรก</span>
            </button>
          </div>

          {/* Role-filtered Navigation Tabs (hidden for Messenger-only mode) */}
          {canManageTrips && (
            <nav className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => setActiveTab('operations')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === 'operations'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ClipboardList className="h-4 w-4 shrink-0" />
                <span className="truncate">คิวงานวิ่ง (Operations)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('add')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === 'add'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="truncate">เพิ่มรอบวิ่ง</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('report')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === 'report'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-4 w-4 shrink-0" />
                <span className="truncate">ตารางรายงานประจำวัน</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('locations')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === 'locations'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" />
                <span className="truncate">จัดการสถานที่ (Locations)</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                    activeTab === 'settings'
                      ? 'bg-white text-purple-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Settings className="h-4 w-4 shrink-0" />
                  <span className="truncate">ตั้งค่าระบบ (Admin Settings)</span>
                </button>
              )}
            </nav>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 print-container">
        {/* Shared Date Filter & Summary Bar */}
        {(showOperationsView || activeTab === 'report') && (
          <section className="no-print mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <span>วันที่วิ่งงาน:</span>
                  <DatePickerField
                    value={selectedDate}
                    onChange={setSelectedDate}
                    className="py-1.5"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => fetchTrips(selectedDate)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>รีเฟรช</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-4">
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-center sm:text-left">
                  <div className="text-[11px] font-medium text-slate-500">รอบวิ่ง</div>
                  <div className="text-base font-bold text-slate-900">
                    {summaryStats.totalTrips} รอบ
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center sm:text-left">
                  <div className="text-[11px] font-medium text-emerald-700">ส่งงานแล้ว</div>
                  <div className="text-base font-bold text-emerald-800">
                    {summaryStats.completedStops}/{summaryStats.totalStops} จุด
                  </div>
                </div>
                <div className="rounded-xl bg-blue-50 px-3 py-2 text-center sm:text-left">
                  <div className="text-[11px] font-medium text-blue-700">ระยะทางรวม</div>
                  <div className="text-base font-bold text-blue-800">
                    {summaryStats.totalDistance.toFixed(1)} km
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="no-print mb-5 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage('')}
              className="rounded p-1 text-red-500 hover:bg-red-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* VIEW 1: Messenger / Operations View */}
        {showOperationsView && (
          <section className="mx-auto max-w-xl">
            {userRole === 'messenger' && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/80 px-4 py-2.5 text-xs font-semibold text-blue-800">
                <Smartphone className="h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  หน้าจอสำหรับพนักงานวิ่งงาน — กดปุ่ม &quot;ส่งงาน / แนบหลักฐาน&quot; เมื่อถึงจุดหมาย
                </span>
              </div>
            )}

            {loading ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-slate-500">
                <Loader2 className="mb-2 h-7 w-7 animate-spin text-blue-600" />
                <p className="text-sm font-medium">กำลังโหลดรอบวิ่งงาน...</p>
              </div>
            ) : trips.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <Truck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-base font-semibold text-slate-700">
                  ยังไม่มีรอบวิ่งงานในวันที่ {formatDateDDMMYYYY(selectedDate)}
                </p>
                {canManageTrips ? (
                  <>
                    <p className="mt-1 text-sm text-slate-500">
                      เลือกวันที่อื่น หรือกดเพิ่มรอบวิ่งเพื่อสร้างคิวงานใหม่
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setTripDate(selectedDate)
                        setActiveTab('add')
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                    >
                      <Plus className="h-4 w-4" />
                      <span>เพิ่มรอบวิ่งใหม่</span>
                    </button>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-slate-500">
                    กรุณาติดต่อเจ้าหน้าที่/ธุรการ หรือลองเลือกวันที่อื่น
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {trips.map((trip, tripIdx) => {
                  const tripCompletedCount = trip.trip_stops.filter(
                    (s) => s.status === 'completed',
                  ).length
                  const tripDistance = trip.trip_stops.reduce(
                    (sum, s) => sum + (Number(s.distance_km) || 0),
                    0,
                  )
                  const badge = STATUS_BADGES[trip.status] || STATUS_BADGES.pending
                  const isDeletingTrip = deletingTripId === trip.id
                  const isInsertOpen = insertStopTripId === trip.id

                  return (
                    <div
                      key={trip.id}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                    >
                      {/* Trip Header */}
                      <div className="border-b border-slate-100 bg-slate-900 px-4 py-3.5 text-white">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-blue-500/20 px-2.5 py-1 text-xs font-bold text-blue-200">
                              รอบที่ {tripIdx + 1}
                            </span>
                            <span className="flex items-center gap-1 text-base font-bold tabular-nums">
                              <Clock className="h-4 w-4 text-blue-300" />
                              ออก {formatTime24H(trip.departure_time)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {canManageTrips && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingTrip(trip)}
                                  title="แก้ไขรอบวิ่งและจุดแวะ"
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>แก้ไข</span>
                                </button>
                                {canDeleteTrip(trip) && (
                                  <button
                                    type="button"
                                    disabled={isDeletingTrip}
                                    onClick={() => handleDeleteTrip(trip)}
                                    title="ลบรอบวิ่งนี้"
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50"
                                  >
                                    {isDeletingTrip ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                    <span>ลบรอบวิ่ง</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                          <span className="flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-slate-400" />
                            {trip.messenger_name || 'ไม่ระบุชื่อพนักงาน'}
                          </span>
                          <div className="flex items-center gap-3">
                            <span>
                              สำเร็จ {tripCompletedCount}/{trip.trip_stops.length} จุด
                            </span>
                            <span className="font-semibold text-blue-300">
                              รวม {tripDistance.toFixed(1)} km
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Stops List */}
                      <div className="divide-y divide-slate-100">
                        {trip.trip_stops.map((stop) => {
                          const isDone = stop.status === 'completed'
                          const doneTime = stop.completed_at
                            ? formatTime24H(stop.completed_at)
                            : null

                          return (
                            <div
                              key={stop.id}
                              className={`p-4 transition ${
                                isDone ? 'bg-emerald-50/40' : 'bg-white'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                      isDone
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-blue-600 text-white'
                                    }`}
                                  >
                                    {stop.stop_order}
                                  </span>
                                  <div>
                                    <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                      {stop.department}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs text-slate-500">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                                    <Route className="h-3 w-3 text-blue-600" />
                                    {Number(stop.distance_km).toFixed(1)} km
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800 tabular-nums">
                                    <Clock className="h-3 w-3" />
                                    กำหนด {formatTime24H(stop.due_time)}
                                  </span>
                                  {canManageTrips && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingStopTarget({ trip, stop })
                                        }
                                        title="แก้ไขจุดแวะนี้"
                                        className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      {canDeleteStop(stop) && (
                                        <button
                                          type="button"
                                          disabled={deletingStopId === stop.id}
                                          onClick={() =>
                                            handleDeleteSingleStop(trip, stop)
                                          }
                                          title="ลบจุดแวะนี้"
                                          className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                        >
                                          {deletingStopId === stop.id ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <Trash2 className="h-3.5 w-3.5" />
                                          )}
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>

                              <p className="mt-2.5 text-sm font-semibold text-slate-900">
                                {stop.task_detail}
                              </p>

                              <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                                <span className="break-words">
                                  {stop.origin} <span className="mx-1 text-slate-400">→</span>{' '}
                                  {stop.destination}
                                </span>
                              </div>

                              <div className="mt-3">
                                {isDone ? (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-100/80 px-3.5 py-2.5 text-sm font-semibold text-emerald-800">
                                    <div className="flex items-center gap-2">
                                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                                      <span>
                                        ส่งงานเรียบร้อยแล้ว
                                        {doneTime ? ` (${doneTime})` : ''}
                                      </span>
                                    </div>

                                    {stop.photo_url && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewPhoto({
                                            url: stop.photo_url,
                                            title: `หลักฐานส่งงาน จุดที่ ${stop.stop_order}: ${stop.destination}`,
                                            subtitle: `${formatDateDDMMYYYY(
                                              trip.trip_date,
                                            )}${doneTime ? ` ${doneTime}` : ''} • ${stop.department} • ${stop.task_detail}`,
                                          })
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-50"
                                      >
                                        <img
                                          src={stop.photo_url}
                                          alt="POD thumbnail"
                                          className="h-5 w-5 rounded object-cover"
                                        />
                                        <Camera className="h-3.5 w-3.5" />
                                        <span>ดูรูปหลักฐาน</span>
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setPodTarget({ trip, stop })}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
                                  >
                                    <Camera className="h-4 w-4" />
                                    <span>ส่งงาน / แนบหลักฐาน</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Insert Urgent Stop Footer (Staff/Admin only) */}
                      {canManageTrips && (
                        <div className="border-t border-slate-100 bg-slate-50/80 p-3.5">
                          {!isInsertOpen ? (
                            <button
                              type="button"
                              onClick={() => handleOpenInsertStop(trip)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-300 bg-white px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
                            >
                              <Plus className="h-4 w-4" />
                              <span>+ แทรกจุดแวะ</span>
                            </button>
                          ) : (
                            <form
                              onSubmit={(e) => handleSubmitInsertStop(e, trip)}
                              className="space-y-3 rounded-xl border border-blue-200 bg-white p-3.5 shadow-xs"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-blue-800">
                                  แทรกจุดแวะด่วน (จุดที่ {trip.trip_stops.length + 1})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setInsertStopTripId(null)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    แผนกผู้ขอใช้บริการ *
                                  </label>
                                  <input
                                    type="text"
                                    list="department-suggestions"
                                    required
                                    value={insertStopForm.department}
                                    onChange={(e) =>
                                      handleInsertStopFieldChange('department', e.target.value)
                                    }
                                    placeholder="เช่น ฝ่ายขาย"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                                  />
                                </div>

                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    กำหนดเสร็จ (24 ชม.) *
                                  </label>
                                  <TimePicker24H
                                    required
                                    compact
                                    value={insertStopForm.due_time}
                                    onChange={(val) =>
                                      handleInsertStopFieldChange('due_time', val)
                                    }
                                    className="w-full justify-center"
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    รายละเอียดงาน *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={insertStopForm.task_detail}
                                    onChange={(e) =>
                                      handleInsertStopFieldChange('task_detail', e.target.value)
                                    }
                                    placeholder="เช่น ส่งเช็คด่วน"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                                  />
                                </div>

                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    จุดเริ่มต้น (Origin) *
                                  </label>
                                  <input
                                    type="text"
                                    list="locations-list"
                                    required
                                    value={insertStopForm.origin}
                                    onChange={(e) =>
                                      handleInsertStopFieldChange('origin', e.target.value)
                                    }
                                    placeholder="เลือกหรือพิมพ์สถานที่"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                                  />
                                </div>

                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    จุดหมายปลายทาง (Destination) *
                                  </label>
                                  <input
                                    type="text"
                                    list="locations-list"
                                    required
                                    value={insertStopForm.destination}
                                    onChange={(e) =>
                                      handleInsertStopFieldChange('destination', e.target.value)
                                    }
                                    placeholder="เลือกหรือพิมพ์สถานที่"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <div className="mb-1 flex items-center justify-between">
                                    <label className="text-xs font-semibold text-slate-600">
                                      ระยะทาง (km) *
                                    </label>
                                    {calculatingInsertOsrm && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600">
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                        กำลังคำนวณเส้นทาง OSRM...
                                      </span>
                                    )}
                                  </div>
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    required
                                    value={insertStopForm.distance_km}
                                    onChange={(e) =>
                                      handleInsertStopFieldChange('distance_km', e.target.value)
                                    }
                                    placeholder="2.5"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div className="flex justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setInsertStopTripId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  ยกเลิก
                                </button>
                                <button
                                  type="submit"
                                  disabled={insertingStop}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                                >
                                  {insertingStop ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      <span>กำลังบันทึก...</span>
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      <span>บันทึกจุดแวะ</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* VIEW 2: Daily Report Table (Staff/Admin) */}
        {canManageTrips && activeTab === 'report' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 print-container">
            <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  แบบรายงานการปฏิบัติงานและระยะทางพนักงานส่งเอกสาร (TPP Messenger)
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  ประจำวันที่ {formatDateDDMMYYYY(selectedDate)} | จำนวน {summaryStats.totalTrips} รอบวิ่ง (
                  {summaryStats.totalStops} จุดแวะ) | ระยะทางรวม{' '}
                  <span className="font-semibold text-slate-900">
                    {summaryStats.totalDistance.toFixed(1)} กม.
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                <span>พิมพ์ตารางรายงาน</span>
              </button>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-14 text-slate-500">
                <Loader2 className="mb-2 h-7 w-7 animate-spin text-blue-600" />
                <p className="text-sm font-medium">กำลังโหลดข้อมูลตารางรายงาน...</p>
              </div>
            ) : trips.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                ไม่มีข้อมูลการวิ่งงานในวันที่ {formatDateDDMMYYYY(selectedDate)}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800">
                      <th className="border border-slate-300 px-3 py-2.5 font-bold whitespace-nowrap">
                        วันที่
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 font-bold whitespace-nowrap">
                        เวลาออก
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 font-bold whitespace-nowrap">
                        แผนกผู้ขอใช้บริการ
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 font-bold">
                        รายละเอียดงาน
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 font-bold">
                        สถานที่
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-right font-bold whitespace-nowrap">
                        ระยะทาง (km)
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                        กำหนดเสร็จ
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                        สถานะ/เวลาจริง
                      </th>
                      {canManageTrips && (
                        <th className="no-print border border-slate-300 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                          จัดการจุดแวะ
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {trips.map((trip) => {
                      const stops = trip.trip_stops
                      if (stops.length === 0) {
                        return (
                          <tr key={trip.id} className="hover:bg-slate-50">
                            <td className="border border-slate-300 px-3 py-2 whitespace-nowrap tabular-nums">
                              {formatDateDDMMYYYY(trip.trip_date)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 whitespace-nowrap tabular-nums">
                              <div>{formatTime24H(trip.departure_time)}</div>
                              <div className="text-[11px] text-slate-500">
                                {trip.messenger_name}
                              </div>
                              {canManageTrips && (
                                <div className="no-print mt-1.5 flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingTrip(trip)}
                                    className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                                  >
                                    <Pencil className="h-2.5 w-2.5" />
                                    <span>แก้ไข</span>
                                  </button>
                                  {canDeleteTrip(trip) && (
                                    <button
                                      type="button"
                                      disabled={deletingTripId === trip.id}
                                      onClick={() => handleDeleteTrip(trip)}
                                      className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-200 disabled:opacity-50"
                                    >
                                      <Trash2 className="h-2.5 w-2.5" />
                                      <span>ลบรอบ</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            <td
                              colSpan={canManageTrips ? 7 : 6}
                              className="border border-slate-300 px-3 py-2 text-center text-slate-400"
                            >
                              ยังไม่มีรายการจุดแวะ
                            </td>
                          </tr>
                        )
                      }

                      return stops.map((stop, stopIdx) => {
                        const isDone = stop.status === 'completed'
                        const completedTime = stop.completed_at
                          ? formatTime24H(stop.completed_at)
                          : null

                        return (
                          <tr key={stop.id} className="align-top hover:bg-slate-50/80">
                            {stopIdx === 0 && (
                              <>
                                <td
                                  rowSpan={stops.length}
                                  className="border border-slate-300 bg-white px-3 py-2 font-medium whitespace-nowrap tabular-nums"
                                >
                                  {formatDateDDMMYYYY(trip.trip_date)}
                                </td>
                                <td
                                  rowSpan={stops.length}
                                  className="border border-slate-300 bg-white px-3 py-2 whitespace-nowrap tabular-nums"
                                >
                                  <div className="font-semibold text-slate-900">
                                    {formatTime24H(trip.departure_time)}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-500">
                                    {trip.messenger_name}
                                  </div>
                                  {canManageTrips && (
                                    <div className="no-print mt-1.5 flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setEditingTrip(trip)}
                                        title="แก้ไขรอบวิ่งนี้"
                                        className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                                      >
                                        <Pencil className="h-2.5 w-2.5" />
                                        <span>แก้ไข</span>
                                      </button>
                                      {canDeleteTrip(trip) && (
                                        <button
                                          type="button"
                                          disabled={deletingTripId === trip.id}
                                          onClick={() => handleDeleteTrip(trip)}
                                          title="ลบรอบวิ่งนี้"
                                          className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-200 disabled:opacity-50"
                                        >
                                          <Trash2 className="h-2.5 w-2.5" />
                                          <span>ลบรอบ</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </>
                            )}
                            <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                              {stop.department}
                            </td>
                            <td className="border border-slate-300 px-3 py-2">
                              <span className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                #{stop.stop_order}
                              </span>
                              {stop.task_detail}
                            </td>
                            <td className="border border-slate-300 px-3 py-2">
                              {stop.origin} → {stop.destination}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-medium tabular-nums">
                              {Number(stop.distance_km).toFixed(1)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-center whitespace-nowrap tabular-nums">
                              {formatTime24H(stop.due_time)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-center whitespace-nowrap">
                              {isDone ? (
                                <div className="inline-flex flex-col items-center gap-1">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums">
                                    เสร็จแล้ว{completedTime ? ` (${completedTime})` : ''}
                                  </span>
                                  {stop.photo_url && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewPhoto({
                                          url: stop.photo_url,
                                          title: `หลักฐานส่งงาน จุดที่ ${stop.stop_order}: ${stop.destination}`,
                                          subtitle: `${formatDateDDMMYYYY(
                                            trip.trip_date,
                                          )}${completedTime ? ` ${completedTime}` : ''} • ${stop.department} • ${stop.task_detail}`,
                                        })
                                      }
                                      className="no-print inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                                    >
                                      <img
                                        src={stop.photo_url}
                                        alt="POD"
                                        className="h-4 w-4 rounded object-cover"
                                      />
                                      <Camera className="h-3 w-3" />
                                      <span>หลักฐาน</span>
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                  รอดำเนินการ
                                </span>
                              )}
                            </td>
                            {canManageTrips && (
                              <td className="no-print border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingStopTarget({ trip, stop })
                                    }
                                    title="แก้ไขจุดแวะนี้"
                                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  {canDeleteStop(stop) && (
                                    <button
                                      type="button"
                                      disabled={deletingStopId === stop.id}
                                      onClick={() =>
                                        handleDeleteSingleStop(trip, stop)
                                      }
                                      title="ลบจุดแวะนี้"
                                      className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                    >
                                      {deletingStopId === stop.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Trash2 className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        )
                      })
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 px-3 py-2.5 text-right"
                      >
                        รวมระยะทางทั้งหมด ({summaryStats.totalTrips} รอบวิ่ง /{' '}
                        {summaryStats.totalStops} จุดแวะ)
                      </td>
                      <td className="border border-slate-300 px-3 py-2.5 text-right tabular-nums">
                        {summaryStats.totalDistance.toFixed(1)} km
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-3 py-2.5 text-center">
                        สำเร็จ {summaryStats.completedStops}/{summaryStats.totalStops} งาน
                      </td>
                      {canManageTrips && (
                        <td className="no-print border border-slate-300 px-3 py-2.5" />
                      )}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        )}

        {/* VIEW 3: Add Trip Form (Staff/Admin) */}
        {canManageTrips && activeTab === 'add' && (
          <section className="mx-auto max-w-4xl">
            <form
              onSubmit={handleCreateTrip}
              className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-lg font-bold text-slate-900">
                  เพิ่มรอบวิ่งงานใหม่ (Create Trip &amp; Stops)
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  เลือกจุดเริ่มต้นและจุดหมายปลายทางจากสถานที่ที่บันทึกไว้ ระบบจะคำนวณระยะทางวิ่งบนถนนจริงผ่าน OSRM API ให้อัตโนมัติ (สามารถแก้ไขตัวเลขเองได้) และดึงปลายทางเป็นต้นทางของจุดถัดไป
                </p>
              </div>

              {formFeedback.text && (
                <div
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
                    formFeedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  <span>{formFeedback.text}</span>
                  {formFeedback.type === 'success' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('operations')}
                      className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      ดูคิวงานวิ่ง
                    </button>
                  )}
                </div>
              )}

              {/* Trip Header Fields */}
              <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    วันที่วิ่งงาน *
                  </label>
                  <DatePickerField
                    value={tripDate}
                    onChange={setTripDate}
                    required
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    เวลาออกจากบริษัท (24 ชม.) *
                  </label>
                  <TimePicker24H
                    required
                    value={departureTime}
                    onChange={setDepartureTime}
                    className="w-full justify-center"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    ชื่อพนักงานส่งเอกสาร *
                  </label>
                  <input
                    type="text"
                    required
                    value={messengerName}
                    onChange={(e) => setMessengerName(e.target.value)}
                    placeholder="เช่น แมสเซ็นเจอร์ 1"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  />
                </div>
              </div>

              {/* Stops Builder */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                    <Navigation className="h-4 w-4 text-blue-600" />
                    <span>รายการจุดแวะ ({stopsForm.length} จุด)</span>
                  </h3>
                  <span className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                    ระยะทางรวม: {formTotalDistance.toFixed(1)} km
                  </span>
                </div>

                <div className="space-y-4">
                  {stopsForm.map((stop, idx) => {
                    const isCalculating = Boolean(calculatingStopIds[stop.localId])
                    return (
                      <div
                        key={stop.localId}
                        className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                              {idx + 1}
                            </span>
                            <span className="text-sm font-bold text-slate-800">
                              จุดแวะที่ {idx + 1}
                            </span>
                            {idx > 0 && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                                ต้นทางดึงจากปลายทางจุดที่ {idx} อัตโนมัติ
                              </span>
                            )}
                            {isCalculating && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                กำลังคำนวณระยะทาง OSRM...
                              </span>
                            )}
                          </div>

                          {stopsForm.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStop(idx)}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>ลบจุดแวะ</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-600">
                              แผนกผู้ขอใช้บริการ *
                            </label>
                            <input
                              type="text"
                              list="department-suggestions"
                              required
                              value={stop.department}
                              onChange={(e) =>
                                handleStopFieldChange(idx, 'department', e.target.value)
                              }
                              placeholder="เช่น บัญชีและการเงิน"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-slate-600">
                              รายละเอียดงาน *
                            </label>
                            <input
                              type="text"
                              required
                              value={stop.task_detail}
                              onChange={(e) =>
                                handleStopFieldChange(idx, 'task_detail', e.target.value)
                              }
                              placeholder="เช่น ฝาก - ถอน BBL (6 รายการ)"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-600">
                              จุดเริ่มต้น (origin) *
                            </label>
                            <input
                              type="text"
                              list="locations-list"
                              required
                              value={stop.origin}
                              onChange={(e) =>
                                handleStopFieldChange(idx, 'origin', e.target.value)
                              }
                              placeholder="เลือกหรือพิมพ์สถานที่"
                              className={`w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none ${
                                idx > 0 ? 'bg-slate-50' : 'bg-white'
                              }`}
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-600">
                              จุดหมายปลายทาง (destination) *
                            </label>
                            <input
                              type="text"
                              list="locations-list"
                              required
                              value={stop.destination}
                              onChange={(e) =>
                                handleStopFieldChange(idx, 'destination', e.target.value)
                              }
                              placeholder="เลือกหรือพิมพ์สถานที่"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-slate-600">
                                ระยะทาง (km) *
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                required
                                value={stop.distance_km}
                                onChange={(e) =>
                                  handleStopFieldChange(idx, 'distance_km', e.target.value)
                                }
                                placeholder={isCalculating ? 'กำลังคำนวณ...' : '1.2'}
                                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-semibold text-slate-600">
                                กำหนดเสร็จ (24 ชม.) *
                              </label>
                              <TimePicker24H
                                required
                                value={stop.due_time}
                                onChange={(val) =>
                                  handleStopFieldChange(idx, 'due_time', val)
                                }
                                className="w-full justify-center"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddStop}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-3 text-sm font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>เพิ่มจุดแวะถัดไป</span>
                </button>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setStopsForm([createEmptyStop('TPP')])
                    setFormFeedback({ type: '', text: '' })
                  }}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ล้างฟอร์ม
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>กำลังบันทึกรอบวิ่ง...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>บันทึกรอบวิ่งและจุดแวะ</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* VIEW 4: Locations Tab (Staff & Admin) */}
        {canManageTrips && activeTab === 'locations' && (
          <LocationsTab
            sortedLocations={sortedLocations}
            loadingLocations={loadingLocations}
            loadingTppDistances={loadingTppDistances}
            onRefresh={fetchLocations}
            onLocationAdded={(loc) =>
              setLocations((prev) =>
                [...prev, loc].sort((a, b) =>
                  (a.name || '').localeCompare(b.name || '', 'th'),
                ),
              )
            }
            onLocationDeleted={(id) =>
              setLocations((prev) => prev.filter((item) => item.id !== id))
            }
          />
        )}

        {/* VIEW 5: Admin Settings Tab (Admin only) */}
        {isAdmin && activeTab === 'settings' && (
          <AdminSettingsTab
            settings={appSettings}
            onSettingsUpdated={(updated) => setAppSettings(updated)}
            onPhotosCleaned={(cleanedIds) => {
              const idSet = new Set(cleanedIds)
              setTrips((prev) =>
                prev.map((trip) => ({
                  ...trip,
                  trip_stops: trip.trip_stops.map((stop) =>
                    idSet.has(stop.id) ? { ...stop, photo_url: null } : stop,
                  ),
                })),
              )
            }}
          />
        )}
      </main>

      {/* POD Upload Confirmation Modal */}
      <PodUploadModal
        target={podTarget}
        requirePhoto={appSettings.require_pod_photo === 'true'}
        onConfirm={handleConfirmCompleteStop}
        onClose={() => setPodTarget(null)}
      />

      {/* Lightbox Photo Preview Modal */}
      <PhotoLightboxModal
        photo={previewPhoto}
        onClose={() => setPreviewPhoto(null)}
      />

      {/* Edit Trip & Stops Modal (Staff & Admin) */}
      <EditTripModal
        trip={editingTrip}
        locations={locations}
        isAdmin={isAdmin}
        onSaved={handleTripEdited}
        onClose={() => setEditingTrip(null)}
      />

      {/* Quick Edit Single Stop Modal (Staff & Admin) */}
      <EditStopModal
        target={editingStopTarget}
        locations={locations}
        onSaved={handleStopEdited}
        onClose={() => setEditingStopTarget(null)}
      />
    </div>
  )
}
