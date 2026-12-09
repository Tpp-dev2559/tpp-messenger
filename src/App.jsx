import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Camera,
  Car,
  CheckCircle2,
  ClipboardList,
  Clock,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Settings,
  Sparkles,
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
import TimeInput24 from './components/TimeInput24'
import EditTripModal from './components/EditTripModal'
import EditStopModal from './components/EditStopModal'
import ReportTab from './components/ReportTab'
import MessengerSelectField from './components/MessengerSelectField'
import MessengerMobileView from './components/MessengerMobileView'
import DashboardView from './components/DashboardView'
import ReturnVehicleModal from './components/ReturnVehicleModal'
import {
  createEmptyStop,
  DEFAULT_APP_SETTINGS,
  DEPARTMENT_SUGGESTIONS,
  extractStoragePathFromUrl,
  fetchOsrmDistancesFromOrigin,
  fetchOsrmRoadDistanceKm,
  findLocationByName,
  hasValidCoordinates,
  parseActiveMessengerList,
  parseFuelRate,
  parseMessengerList,
  ROLE_META,
  sendTelegramNotification,
  STATUS_BADGES,
} from './utils/helpers'
import {
  formatDateDDMMYYYY,
  formatTime24H,
  getLocalTodayString,
} from './utils/dateTime'
import {
  optimizeRouteOrder,
  rechainAndRecalculateStops,
} from './utils/routeOptimizer'
import {
  cancelCarBooking,
  completeCarBookingReturn,
  fetchVehicleBookingsForDate,
  formatVehicleBadgeLabel,
  syncCarBookingForTrip,
} from './utils/carBooking'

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

  const [activeTab, setActiveTab] = useState(() => {
    const initialRole = getInitialStoredRole()
    return initialRole === 'staff' || initialRole === 'admin'
      ? 'dashboard'
      : 'operations'
  })
  const [selectedDate, setSelectedDate] = useState(getLocalTodayString)
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [deletingTripId, setDeletingTripId] = useState(null)
  const [deletingStopId, setDeletingStopId] = useState(null)
  const [optimizingTripId, setOptimizingTripId] = useState(null)
  const [editingTrip, setEditingTrip] = useState(null)
  const [editingStopTarget, setEditingStopTarget] = useState(null)
  const [reportRefreshSignal, setReportRefreshSignal] = useState(0)

  // POD modal & Lightbox preview state
  const [podTarget, setPodTarget] = useState(null)
  const [previewPhoto, setPreviewPhoto] = useState(null)
  const [returnVehicleTarget, setReturnVehicleTarget] = useState(null)
  const [bookingsById, setBookingsById] = useState({})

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
  const [selectedVehicleId, setSelectedVehicleId] = useState('')
  const [allowedVehicles, setAllowedVehicles] = useState([])
  const [allVehicles, setAllVehicles] = useState([])
  const [vehicleAvailability, setVehicleAvailability] = useState({
    loading: false,
    bookings: [],
    error: '',
  })
  const [stopsForm, setStopsForm] = useState([createEmptyStop('TPP')])
  const [calculatingStopIds, setCalculatingStopIds] = useState({})
  const [optimizingFormRoute, setOptimizingFormRoute] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formFeedback, setFormFeedback] = useState({ type: '', text: '' })

  const canManageTrips = userRole === 'staff' || userRole === 'admin'
  const isAdmin = userRole === 'admin'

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

      const bookingIds = Array.from(
        new Set(normalized.map((t) => t.car_booking_id).filter(Boolean)),
      )
      if (bookingIds.length > 0) {
        try {
          const { data: bookingRows, error: bookingErr } = await supabase
            .from('car_bookings')
            .select(
              'id, status, start_time, end_time, destination, purpose, booker_name, department, phone_ext, driver_type, source_app, start_odometer, end_odometer, fuel_level, return_note',
            )
            .in('id', bookingIds)

          if (!bookingErr && Array.isArray(bookingRows)) {
            const map = {}
            for (const row of bookingRows) {
              map[row.id] = row
            }
            setBookingsById(map)
          }
        } catch (bookingFetchErr) {
          console.warn('Could not load linked car_bookings:', bookingFetchErr)
        }
      } else {
        setBookingsById({})
      }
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

  const fetchVehicles = useCallback(async () => {
    try {
      const [allowedRes, allRes] = await Promise.all([
        supabase
          .from('car_vehicles')
          .select('id, name, plate_number, status, is_messenger_allowed, current_odometer')
          .eq('status', 'available')
          .eq('is_messenger_allowed', true)
          .order('name', { ascending: true }),
        supabase
          .from('car_vehicles')
          .select('id, name, plate_number, status, is_messenger_allowed, current_odometer')
          .order('name', { ascending: true }),
      ])
      if (!allowedRes.error) {
        setAllowedVehicles(allowedRes.data || [])
      }
      if (!allRes.error) {
        setAllVehicles(allRes.data || [])
      }
    } catch (err) {
      console.warn('Could not load car_vehicles:', err)
    }
  }, [])

  useEffect(() => {
    fetchAppSettings()
    fetchLocations()
    fetchVehicles()
  }, [fetchAppSettings, fetchLocations, fetchVehicles])

  useEffect(() => {
    if (userRole) {
      fetchTrips(selectedDate)
    }
  }, [userRole, selectedDate, fetchTrips])

  useEffect(() => {
    if (
      !canManageTrips ||
      activeTab !== 'add' ||
      !tripDate ||
      !selectedVehicleId ||
      selectedVehicleId === 'none'
    ) {
      setVehicleAvailability({ loading: false, bookings: [], error: '' })
      return undefined
    }

    let cancelled = false
    setVehicleAvailability({ loading: true, bookings: [], error: '' })

    fetchVehicleBookingsForDate(selectedVehicleId, tripDate)
      .then((rows) => {
        if (!cancelled) {
          setVehicleAvailability({ loading: false, bookings: rows, error: '' })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setVehicleAvailability({
            loading: false,
            bookings: [],
            error: err.message || 'ไม่สามารถตรวจสอบคิวรถใน tpp-car ได้',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [canManageTrips, activeTab, tripDate, selectedVehicleId])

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
    setActiveTab(role === 'staff' || role === 'admin' ? 'dashboard' : 'operations')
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

  async function handleVerifyPin(targetRole, enteredPin) {
    try {
      const { data, error } = await supabase.rpc('verify_role_pin', {
        target_role: targetRole,
        input_pin: enteredPin,
      })

      if (error) {
        const code = String(error.code || '')
        const msg = String(error.message || '')
        const isRpcMissing =
          code === 'PGRST202' ||
          code === '42883' ||
          /could not find the function|does not exist/i.test(msg)

        if (!isRpcMissing) {
          console.warn('verify_role_pin RPC error:', error)
          return false
        }

        // Safe fallback only when verify_role_pin RPC is not yet created
        const isStaffValid =
          enteredPin === appSettings.staff_pin ||
          enteredPin === appSettings.admin_pin
        const isAdminValid = enteredPin === appSettings.admin_pin
        const fallbackValid =
          targetRole === 'admin' ? isAdminValid : isStaffValid
        if (!fallbackValid) return false

        setPendingRoleForPin(null)
        enterRole(targetRole)
        return true
      }

      const valid = Boolean(data)
      if (!valid) return false

      setPendingRoleForPin(null)
      enterRole(targetRole)
      return true
    } catch (err) {
      console.warn('PIN verification failed:', err)
      return false
    }
  }

  function handleExitRole() {
    setUserRole(null)
    setActiveTab('operations')
    setInsertStopTripId(null)
    setPodTarget(null)
    setEditingTrip(null)
    setEditingStopTarget(null)
    setReturnVehicleTarget(null)
    try {
      sessionStorage.removeItem(ROLE_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }

  const messengerList = useMemo(
    () => parseMessengerList(appSettings.messenger_list),
    [appSettings.messenger_list],
  )
  const activeMessengerList = useMemo(
    () => parseActiveMessengerList(appSettings.messenger_list),
    [appSettings.messenger_list],
  )
  const fuelRate = useMemo(
    () => parseFuelRate(appSettings.fuel_rate_per_km),
    [appSettings.fuel_rate_per_km],
  )

  useEffect(() => {
    if (loadingSettings || activeTab === 'add') return
    if (activeMessengerList.length === 0) return
    setMessengerName((prev) =>
      prev && activeMessengerList.includes(prev) ? prev : activeMessengerList[0],
    )
  }, [loadingSettings, activeTab, activeMessengerList])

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

  async function handleConfirmCompleteStop(
    trip,
    stop,
    photoUrl,
    isEditPhotoMode = false,
  ) {
    if (isEditPhotoMode) {
      const currentEditCount = stop.photo_edit_count ?? 0
      if (currentEditCount >= 1) {
        throw new Error('ใช้สิทธิ์แก้ไขรูปหลักฐานครบ 1 ครั้งแล้ว')
      }
      if (!photoUrl) {
        throw new Error('กรุณาเลือกรูปหลักฐานใหม่')
      }

      const nextEditCount = currentEditCount + 1
      const { error: stopError } = await supabase
        .from('trip_stops')
        .update({
          photo_url: photoUrl,
          photo_edit_count: nextEditCount,
        })
        .eq('id', stop.id)

      if (stopError) throw stopError

      // Optionally remove old POD photo from pod-images to save storage space
      const oldPath = extractStoragePathFromUrl(stop.photo_url)
      const newPath = extractStoragePathFromUrl(photoUrl)
      if (oldPath && oldPath !== newPath) {
        try {
          await supabase.storage.from('pod-images').remove([oldPath])
        } catch (cleanupErr) {
          console.warn('Old POD photo cleanup failed:', cleanupErr)
        }
      }

      setTrips((prev) =>
        prev.map((t) => {
          if (t.id !== trip.id) return t
          return {
            ...t,
            trip_stops: t.trip_stops.map((s) =>
              s.id === stop.id
                ? {
                    ...s,
                    photo_url: photoUrl,
                    photo_edit_count: nextEditCount,
                  }
                : s,
            ),
          }
        }),
      )

      setReportRefreshSignal((n) => n + 1)
      setPodTarget(null)

      if (
        appSettings.telegram_enabled === 'true' &&
        appSettings.telegram_notify_stop_done === 'true'
      ) {
        const lines = [
          `📸 อัปเดตรูปหลักฐาน (แก้ไขครั้งที่ ${nextEditCount}/1)`,
          `📅 วันที่: ${formatDateDDMMYYYY(trip.trip_date)} | รอบออก: ${formatTime24H(
            trip.departure_time,
          )}`,
          `🛵 พนักงาน: ${trip.messenger_name || '-'}`,
          `📍 จุดที่ ${stop.stop_order} [${stop.department}]: ${stop.task_detail}`,
          `🛣️ เส้นทาง: ${stop.origin} ➔ ${stop.destination}`,
          `🖼️ รูปหลักฐานใหม่: ${photoUrl}`,
        ]
        sendTelegramNotification(appSettings, lines.join('\n'))
      }
      return
    }

    const completedAtIso = new Date().toISOString()

    const updatePayload = {
      status: 'completed',
      completed_at: completedAtIso,
      photo_edit_count: stop.photo_edit_count ?? 0,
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
                  photo_edit_count: s.photo_edit_count ?? 0,
                  photo_url: photoUrl || s.photo_url,
                }
              : s,
          ),
        }
      }),
    )

    setReportRefreshSignal((n) => n + 1)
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

  async function handleConfirmReturnVehicle({
    trip,
    vehicle,
    booking,
    endOdometer,
    fuelLevel,
    returnNote,
  }) {
    const result = await completeCarBookingReturn({
      trip,
      vehicle,
      booking,
      endOdometer,
      fuelLevel,
      returnNote,
    })

    if (result.updatedBooking) {
      setBookingsById((prev) => ({
        ...prev,
        [result.updatedBooking.id]: result.updatedBooking,
      }))
    }

    if (result.odometerUpdated) {
      const targetVehicleId = trip?.vehicle_id || vehicle?.id
      const updateOdo = (list) =>
        list.map((v) =>
          v.id === targetVehicleId
            ? { ...v, current_odometer: result.finalOdometer }
            : v,
        )
      setAllVehicles(updateOdo)
      setAllowedVehicles(updateOdo)
    }

    setReturnVehicleTarget(null)

    if (
      appSettings.telegram_enabled === 'true' &&
      appSettings.telegram_notify_stop_done === 'true'
    ) {
      const vehicleLabel = formatVehicleBadgeLabel(
        trip?.vehicle_id || vehicle?.id,
        allVehicles,
      )
      const lines = [
        `🚗 บันทึกคืนรถส่วนกลางเรียบร้อยแล้ว`,
        `🚘 รถยนต์: ${vehicleLabel}`,
        `📅 วันที่: ${formatDateDDMMYYYY(trip.trip_date)} | รอบออก: ${formatTime24H(
          trip.departure_time,
        )}`,
        `🛵 พนักงาน: ${trip.messenger_name || '-'}`,
        `⏱️ เลขไมล์คืน: ${Number(result.finalOdometer).toLocaleString()} กม.`,
        `⛽ ระดับน้ำมัน: ${fuelLevel}`,
      ]
      if ((returnNote || '').trim()) {
        lines.push(`📝 หมายเหตุ: ${returnNote.trim()}`)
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
      if (trip.car_booking_id) {
        await cancelCarBooking(trip.car_booking_id)
      }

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
      setReportRefreshSignal((n) => n + 1)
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
        if (trip.car_booking_id) {
          await cancelCarBooking(trip.car_booking_id)
        }

        const { error: delTripError } = await supabase
          .from('trips')
          .delete()
          .eq('id', trip.id)
        if (delTripError) throw delTripError

        setTrips((prev) => prev.filter((t) => t.id !== trip.id))
        if (insertStopTripId === trip.id) setInsertStopTripId(null)
        setReportRefreshSignal((n) => n + 1)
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
      setReportRefreshSignal((n) => n + 1)
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถลบจุดแวะได้')
    } finally {
      setDeletingStopId(null)
    }
  }

  async function handleTripEdited(newTripDate) {
    setEditingTrip(null)
    setReportRefreshSignal((n) => n + 1)
    if (newTripDate === selectedDate) {
      await fetchTrips(selectedDate)
    } else {
      setSelectedDate(newTripDate)
    }
  }

  function handleStopEdited(tripId, updatedStops, nextTripStatus) {
    setEditingStopTarget(null)
    setReportRefreshSignal((n) => n + 1)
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

  async function applyReorderedTripStops(trip, orderedStops) {
    if (!canManageTrips || optimizingTripId) return
    setOptimizingTripId(trip.id)
    setErrorMessage('')
    try {
      const updatedStops = await rechainAndRecalculateStops(
        orderedStops,
        locations,
        {
          baseOrigin: 'TPP',
          preserveCompleted: true,
        },
      )

      const updates = []
      for (const s of updatedStops) {
        if (s.status !== 'completed') {
          updates.push(
            supabase
              .from('trip_stops')
              .update({
                stop_order: s.stop_order,
                origin: s.origin,
                distance_km: Number(s.distance_km) || 0,
              })
              .eq('id', s.id),
          )
        } else {
          const orig = trip.trip_stops.find((o) => o.id === s.id)
          if (orig && orig.stop_order !== s.stop_order) {
            updates.push(
              supabase
                .from('trip_stops')
                .update({ stop_order: s.stop_order })
                .eq('id', s.id),
            )
          }
        }
      }

      if (updates.length > 0) {
        const results = await Promise.all(updates)
        const failed = results.find((r) => r.error)
        if (failed?.error) throw failed.error
      }

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id ? { ...t, trip_stops: updatedStops } : t,
        ),
      )
      setReportRefreshSignal((n) => n + 1)
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถจัดเรียงจุดแวะได้')
    } finally {
      setOptimizingTripId(null)
    }
  }

  async function handleAutoOptimizeTrip(trip) {
    if (!canManageTrips || optimizingTripId) return
    const pendingCount = (trip.trip_stops || []).filter(
      (s) => s.status !== 'completed',
    ).length
    if (pendingCount < 2) return

    setOptimizingTripId(trip.id)
    setErrorMessage('')
    try {
      const optimizedStops = await optimizeRouteOrder(
        trip.trip_stops,
        locations,
        {
          baseOrigin: 'TPP',
          preserveCompleted: true,
        },
      )

      const updates = []
      for (const s of optimizedStops) {
        if (s.status !== 'completed') {
          updates.push(
            supabase
              .from('trip_stops')
              .update({
                stop_order: s.stop_order,
                origin: s.origin,
                distance_km: Number(s.distance_km) || 0,
              })
              .eq('id', s.id),
          )
        } else {
          const orig = trip.trip_stops.find((o) => o.id === s.id)
          if (orig && orig.stop_order !== s.stop_order) {
            updates.push(
              supabase
                .from('trip_stops')
                .update({ stop_order: s.stop_order })
                .eq('id', s.id),
            )
          }
        }
      }

      if (updates.length > 0) {
        const results = await Promise.all(updates)
        const failed = results.find((r) => r.error)
        if (failed?.error) throw failed.error
      }

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id ? { ...t, trip_stops: optimizedStops } : t,
        ),
      )
      setReportRefreshSignal((n) => n + 1)
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถจัดเรียงเส้นทางอัตโนมัติได้')
    } finally {
      setOptimizingTripId(null)
    }
  }

  async function handleMoveTripStop(trip, stopIdx, direction) {
    const targetIdx = stopIdx + direction
    if (
      !canManageTrips ||
      optimizingTripId ||
      targetIdx < 0 ||
      targetIdx >= trip.trip_stops.length
    ) {
      return
    }
    if (
      trip.trip_stops[stopIdx].status === 'completed' ||
      trip.trip_stops[targetIdx].status === 'completed'
    ) {
      return
    }

    const swapped = trip.trip_stops.map((s) => ({ ...s }))
    const temp = swapped[stopIdx]
    swapped[stopIdx] = swapped[targetIdx]
    swapped[targetIdx] = temp

    await applyReorderedTripStops(trip, swapped)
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

  async function handleMoveFormStop(index, direction) {
    const targetIdx = index + direction
    if (
      optimizingFormRoute ||
      targetIdx < 0 ||
      targetIdx >= stopsForm.length
    ) {
      return
    }

    const swapped = stopsForm.map((item) => ({ ...item }))
    const temp = swapped[index]
    swapped[index] = swapped[targetIdx]
    swapped[targetIdx] = temp

    setStopsForm(swapped)
    setOptimizingFormRoute(true)
    setFormFeedback({ type: '', text: '' })
    try {
      const rechained = await rechainAndRecalculateStops(swapped, locations, {
        baseOrigin: 'TPP',
        preserveCompleted: false,
      })
      setStopsForm(rechained)
    } finally {
      setOptimizingFormRoute(false)
    }
  }

  async function handleAutoOptimizeFormRoute() {
    if (stopsForm.length < 2 || optimizingFormRoute) return
    setOptimizingFormRoute(true)
    setFormFeedback({ type: '', text: '' })
    try {
      const optimized = await optimizeRouteOrder(stopsForm, locations, {
        baseOrigin: 'TPP',
        preserveCompleted: false,
      })
      setStopsForm(optimized)
      setFormFeedback({
        type: 'success',
        text: 'จัดเรียงเส้นทางใกล้สุดอัตโนมัติและคำนวณระยะทางใหม่เรียบร้อยแล้ว',
      })
    } catch (err) {
      setFormFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถจัดเรียงเส้นทางอัตโนมัติได้',
      })
    } finally {
      setOptimizingFormRoute(false)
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

    if (!tripDate || !departureTime || !messengerName.trim() || !selectedVehicleId) {
      setFormFeedback({
        type: 'error',
        text: 'กรุณากรอกวันที่ เวลาออก พนักงาน และเลือกรถที่ใช้งานให้ครบถ้วน',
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
    let createdCarBookingId = null
    try {
      const bookingResult =
        selectedVehicleId && selectedVehicleId !== 'none'
          ? await syncCarBookingForTrip({
              selectedVehicleId,
              existingBookingId: null,
              tripDate,
              departureTime,
              messengerName,
              stops: stopsForm,
              staffPin: appSettings.staff_pin,
            })
          : { vehicle_id: null, car_booking_id: null }

      createdCarBookingId = bookingResult.car_booking_id

      const { data: createdTrip, error: tripError } = await supabase
        .from('trips')
        .insert({
          trip_date: tripDate,
          departure_time: departureTime,
          messenger_name: messengerName.trim(),
          status: 'pending',
          vehicle_id: bookingResult.vehicle_id,
          car_booking_id: bookingResult.car_booking_id,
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

      const vehicleLabel = bookingResult.vehicle_id
        ? formatVehicleBadgeLabel(bookingResult.vehicle_id, allVehicles)
        : ''

      setFormFeedback({
        type: 'success',
        text: `บันทึกรอบวิ่งวันที่ ${formatDateDDMMYYYY(tripDate)} เวลา ${formatTime24H(
          departureTime,
        )} (${stopRows.length} จุดแวะ)${
          vehicleLabel ? ` พร้อมจองรถส่วนกลาง ${vehicleLabel}` : ''
        } เรียบร้อยแล้ว`,
      })

      setStopsForm([createEmptyStop('TPP')])
      setSelectedVehicleId('')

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
          ...(vehicleLabel ? [`🚗 รถส่วนกลาง: ${vehicleLabel}`] : []),
          `📏 ระยะทางรวม: ${totalKm.toFixed(1)} km (${stopRows.length} จุดแวะ)`,
          '',
          ...stopLines,
        ]
        sendTelegramNotification(appSettings, lines.join('\n'))
      }
    } catch (err) {
      if (createdCarBookingId) {
        try {
          await cancelCarBooking(createdCarBookingId)
        } catch {
          // Best-effort rollback if trip save failed after booking
        }
      }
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
  const showOperationsView = canManageTrips && activeTab === 'operations'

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
              <a
                href="https://portal.tpppack.com/"
                title="กลับหน้าหลัก TPP Portal"
                className="shrink-0 cursor-pointer transition hover:opacity-85"
              >
                <img
                  src={`${import.meta.env.BASE_URL}logo.png`}
                  alt="TPP Logo"
                  className="h-10 w-10 rounded-xl object-contain shadow-xs"
                />
              </a>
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
                onClick={() => setActiveTab('dashboard')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === 'dashboard'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span className="truncate">Dashboard</span>
              </button>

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
                <span className="truncate">ตารางสรุป</span>
              </button>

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
                <span className="truncate">
                  {isAdmin ? 'ตั้งค่าระบบ (Admin Settings)' : 'ตั้งค่าระบบ'}
                </span>
              </button>
            </nav>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 print-container">
        {/* Global Error Banner */}
        {errorMessage && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* VIEW 0: Staff & Admin Dashboard */}
        {canManageTrips && activeTab === 'dashboard' && (
          <DashboardView
            fuelRate={fuelRate}
            appSettings={appSettings}
            isAdmin={isAdmin}
            refreshSignal={reportRefreshSignal}
            onGoToOperations={(dateStr) => {
              if (dateStr) setSelectedDate(dateStr)
              setActiveTab('operations')
            }}
            onGoToSettings={() => setActiveTab('settings')}
          />
        )}

        {/* VIEW 1A: Dedicated Mobile Messenger View */}
        {userRole === 'messenger' && (
          <MessengerMobileView
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            trips={trips}
            loading={loading}
            onRefresh={() => {
              fetchTrips(selectedDate)
              fetchVehicles()
            }}
            activeMessengers={activeMessengerList}
            locations={locations}
            vehicles={allVehicles}
            bookingsById={bookingsById}
            onStartCompleteStop={(trip, stop) => setPodTarget({ trip, stop })}
            onEditPhoto={(trip, stop) =>
              setPodTarget({ trip, stop, mode: 'edit_photo' })
            }
            onPreviewPhoto={(photo) => setPreviewPhoto(photo)}
            onOpenReturnVehicle={(trip, vehicle, booking) =>
              setReturnVehicleTarget({ trip, vehicle, booking })
            }
          />
        )}

        {/* Shared Date Filter & Summary Bar for Operations View (Staff/Admin) */}
        {showOperationsView && (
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

        {/* VIEW 1B: Operations View (Staff / Admin) */}
        {showOperationsView && (
          <section className="mx-auto max-w-xl">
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
                  const isTripOptimizing = optimizingTripId === trip.id
                  const isInsertOpen = insertStopTripId === trip.id
                  const pendingStopsCount = trip.trip_stops.filter(
                    (s) => s.status !== 'completed',
                  ).length
                  const firstPendingIdx = trip.trip_stops.findIndex(
                    (s) => (s.status || 'pending') === 'pending',
                  )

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

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {canManageTrips && (
                              <>
                                {pendingStopsCount >= 2 && (
                                  <button
                                    type="button"
                                    disabled={isTripOptimizing}
                                    onClick={() => handleAutoOptimizeTrip(trip)}
                                    title="จัดเรียงเส้นทางจุดที่ยังรอส่งตามระยะทางใกล้สุดอัตโนมัติ"
                                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/20 px-2.5 py-1 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/35 disabled:opacity-50"
                                  >
                                    {isTripOptimizing ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Sparkles className="h-3.5 w-3.5" />
                                    )}
                                    <span>จัดเรียงเส้นทางอัตโนมัติ</span>
                                  </button>
                                )}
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
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-1.5">
                              <User className="h-3.5 w-3.5 text-slate-400" />
                              {trip.messenger_name || 'ไม่ระบุชื่อพนักงาน'}
                            </span>
                            {trip.vehicle_id && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                                <span>
                                  🚗 {formatVehicleBadgeLabel(trip.vehicle_id, allVehicles)}
                                </span>
                              </span>
                            )}
                          </div>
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

                      {/* Vertical Timeline Stops List (Expanded Bird's-Eye View) */}
                      <div className="p-4">
                        {trip.trip_stops.length === 0 ? (
                          <p className="py-4 text-center text-xs text-slate-400">
                            ยังไม่มีจุดแวะในรอบวิ่งนี้
                          </p>
                        ) : (
                          <div className="space-y-0">
                            {trip.trip_stops.map((stop, idx) => {
                              const isDone = stop.status === 'completed'
                              const isActive = !isDone && idx === firstPendingIdx
                              const isLast = idx === trip.trip_stops.length - 1
                              const doneTime = stop.completed_at
                                ? formatTime24H(stop.completed_at)
                                : null

                              return (
                                <div key={stop.id} className="flex items-stretch gap-3">
                                  {/* Left Vertical Timeline Rail */}
                                  <div className="flex w-7 shrink-0 flex-col items-center">
                                    <span
                                      className={`z-10 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                                        isDone
                                          ? 'bg-emerald-600 text-white'
                                          : isActive
                                            ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                                            : 'bg-slate-200 text-slate-600'
                                      }`}
                                    >
                                      {stop.stop_order}
                                    </span>
                                    {!isLast && (
                                      <div
                                        className={`my-1 w-0.5 flex-1 ${
                                          isDone ? 'bg-emerald-300' : 'bg-slate-200'
                                        }`}
                                      />
                                    )}
                                  </div>

                                  {/* Right Expanded Stop Card */}
                                  <div className={`min-w-0 flex-1 ${isLast ? '' : 'pb-3.5'}`}>
                                    <div
                                      className={`rounded-xl p-3.5 transition ${
                                        isDone
                                          ? 'border border-emerald-200 bg-emerald-50/40'
                                          : isActive
                                            ? 'border-2 border-blue-600 bg-white shadow-sm'
                                            : 'border border-slate-200 bg-slate-50/80'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {isActive && (
                                            <span className="inline-flex items-center rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                              กำลังดำเนินการ / จุดถัดไป
                                            </span>
                                          )}
                                          {!isDone && !isActive && (
                                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                              รอคิวลำดับถัดไป
                                            </span>
                                          )}
                                          <span
                                            className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${
                                              isDone || isActive
                                                ? 'bg-slate-100 text-slate-700'
                                                : 'border border-slate-200 bg-white text-slate-600'
                                            }`}
                                          >
                                            {stop.department}
                                          </span>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs text-slate-500">
                                          <span
                                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                                              isDone || isActive
                                                ? 'bg-slate-100 text-slate-700'
                                                : 'border border-slate-200 bg-white text-slate-500'
                                            }`}
                                          >
                                            <Route
                                              className={`h-3 w-3 ${
                                                isDone || isActive ? 'text-blue-600' : 'text-slate-400'
                                              }`}
                                            />
                                            {Number(stop.distance_km).toFixed(1)} km
                                          </span>
                                          <span
                                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium tabular-nums ${
                                              isDone || isActive
                                                ? 'bg-amber-50 text-amber-800'
                                                : 'border border-slate-200 bg-white text-slate-500'
                                            }`}
                                          >
                                            <Clock className="h-3 w-3" />
                                            กำหนด {formatTime24H(stop.due_time)}
                                          </span>
                                          {canManageTrips && (
                                            <>
                                              {!isDone && (
                                                <>
                                                  <button
                                                    type="button"
                                                    disabled={
                                                      isTripOptimizing ||
                                                      idx === 0 ||
                                                      trip.trip_stops[idx - 1]?.status ===
                                                        'completed'
                                                    }
                                                    onClick={() =>
                                                      handleMoveTripStop(trip, idx, -1)
                                                    }
                                                    title="เลื่อนจุดแวะขึ้น"
                                                    className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-35"
                                                  >
                                                    <ArrowUp className="h-3.5 w-3.5" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={
                                                      isTripOptimizing ||
                                                      idx === trip.trip_stops.length - 1 ||
                                                      trip.trip_stops[idx + 1]?.status ===
                                                        'completed'
                                                    }
                                                    onClick={() =>
                                                      handleMoveTripStop(trip, idx, 1)
                                                    }
                                                    title="เลื่อนจุดแวะลง"
                                                    className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-35"
                                                  >
                                                    <ArrowDown className="h-3.5 w-3.5" />
                                                  </button>
                                                </>
                                              )}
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

                                      <p
                                        className={`mt-2.5 text-sm font-semibold ${
                                          isDone || isActive ? 'text-slate-900' : 'text-slate-600'
                                        }`}
                                      >
                                        {stop.task_detail}
                                      </p>

                                      <div
                                        className={`mt-2 flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium ${
                                          isDone || isActive
                                            ? 'bg-slate-50 text-slate-700'
                                            : 'border border-slate-200/70 bg-white/80 text-slate-500'
                                        }`}
                                      >
                                        <MapPin
                                          className={`h-3.5 w-3.5 shrink-0 ${
                                            isDone || isActive ? 'text-blue-600' : 'text-slate-400'
                                          }`}
                                        />
                                        <span className="break-words">
                                          {stop.origin}{' '}
                                          <span className="mx-1 text-slate-400">→</span>{' '}
                                          {stop.destination}
                                        </span>
                                      </div>

                                      {isDone && (
                                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-100/80 px-3.5 py-2.5 text-sm font-semibold text-emerald-800">
                                          <div className="flex items-center gap-2">
                                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                                            <span>
                                              ส่งงานเรียบร้อยแล้ว
                                              {doneTime ? ` (${doneTime})` : ''}
                                            </span>
                                          </div>

                                          {Boolean(stop.photo_url) && (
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
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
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
                                  <TimeInput24
                                    required
                                    compact
                                    value={insertStopForm.due_time}
                                    onChange={(val) =>
                                      handleInsertStopFieldChange('due_time', val)
                                    }
                                    className="w-full"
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

        {/* VIEW 2: Daily / Monthly Report Table (Staff/Admin) */}
        {canManageTrips && activeTab === 'report' && (
          <ReportTab
            selectedDate={selectedDate}
            fuelRate={fuelRate}
            messengerList={messengerList}
            canManageTrips={canManageTrips}
            canDeleteTrip={canDeleteTrip}
            canDeleteStop={canDeleteStop}
            deletingTripId={deletingTripId}
            deletingStopId={deletingStopId}
            refreshSignal={reportRefreshSignal}
            onEditTrip={(trip) => setEditingTrip(trip)}
            onDeleteTrip={handleDeleteTrip}
            onEditStop={(trip, stop) => setEditingStopTarget({ trip, stop })}
            onDeleteStop={handleDeleteSingleStop}
            onPreviewPhoto={(photo) => setPreviewPhoto(photo)}
          />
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

              {/* Trip Header Fields (Single 4-Column Row + Live Vehicle Availability Bar) */}
              <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      วันที่ *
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
                      เวลาออก *
                    </label>
                    <TimeInput24
                      required
                      value={departureTime}
                      onChange={setDepartureTime}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      พนักงาน *
                    </label>
                    <MessengerSelectField
                      required
                      value={messengerName}
                      onChange={setMessengerName}
                      messengerList={activeMessengerList}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <Car className="h-3.5 w-3.5 text-blue-600" />
                      <span>ใช้รถ *</span>
                    </label>
                    <select
                      required
                      value={selectedVehicleId}
                      onChange={(e) => setSelectedVehicleId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                    >
                      <option value="" disabled>
                        -- เลือกรถ --
                      </option>
                      <option value="none">ไม่ใช้รถส่วนกลาง (มอเตอร์ไซค์)</option>
                      {allowedVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                          {v.plate_number ? ` (${v.plate_number})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Single-Line Vehicle Availability Status Bar */}
                {tripDate &&
                  selectedVehicleId &&
                  selectedVehicleId !== 'none' &&
                  (() => {
                    const formattedDate = formatDateDDMMYYYY(tripDate)
                    if (vehicleAvailability.loading) {
                      return (
                        <div className="flex items-center gap-2 truncate rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
                          <span className="truncate">
                            กำลังตรวจสอบคิวรถใน tpp-car...
                          </span>
                        </div>
                      )
                    }
                    if (vehicleAvailability.error) {
                      return (
                        <div className="flex items-center gap-2 truncate rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                          <span className="truncate">
                            ⚠️ {vehicleAvailability.error}
                          </span>
                        </div>
                      )
                    }
                    if (vehicleAvailability.bookings.length === 0) {
                      const text = `✅ รถว่างทั้งวัน (ไม่มีคิวจองใน tpp-car วันที่ ${formattedDate})`
                      return (
                        <div
                          title={text}
                          className="flex items-center gap-2 truncate rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
                        >
                          <span className="truncate">{text}</span>
                        </div>
                      )
                    }
                    const bookedText = vehicleAvailability.bookings
                      .map(
                        (b) =>
                          `${formatTime24H(b.start_time)}-${formatTime24H(
                            b.end_time,
                          )} น. (${b.department || '-'} - ${b.booker_name || '-'})`,
                      )
                      .join(', ')
                    const fullMsg = `⚠️ มีคิวจองวันที่ ${formattedDate}: ${bookedText}`
                    return (
                      <div
                        title={fullMsg}
                        className="flex items-center gap-2 truncate rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                      >
                        <span className="truncate">{fullMsg}</span>
                      </div>
                    )
                  })()}
              </div>

              {/* Stops Builder */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                    <Navigation className="h-4 w-4 text-blue-600" />
                    <span>รายการจุดแวะ ({stopsForm.length} จุด)</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {stopsForm.length >= 2 && (
                      <button
                        type="button"
                        disabled={optimizingFormRoute}
                        onClick={handleAutoOptimizeFormRoute}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-xs transition hover:bg-indigo-100 disabled:opacity-60"
                      >
                        {optimizingFormRoute ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>✨ จัดเรียงเส้นทางอัตโนมัติ</span>
                      </button>
                    )}
                    <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                      ระยะทางรวม: {formTotalDistance.toFixed(1)} km
                    </span>
                  </div>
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

                          <div className="flex shrink-0 items-center gap-1">
                            {stopsForm.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0 || optimizingFormRoute}
                                  onClick={() => handleMoveFormStop(idx, -1)}
                                  title="เลื่อนขึ้น"
                                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    idx === stopsForm.length - 1 || optimizingFormRoute
                                  }
                                  onClick={() => handleMoveFormStop(idx, 1)}
                                  title="เลื่อนลง"
                                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStop(idx)}
                                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>ลบจุดแวะ</span>
                                </button>
                              </>
                            )}
                          </div>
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
                              <TimeInput24
                                required
                                value={stop.due_time}
                                onChange={(val) =>
                                  handleStopFieldChange(idx, 'due_time', val)
                                }
                                className="w-full"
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
                    setSelectedVehicleId('')
                    setFormFeedback({ type: '', text: '' })
                  }}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ล้างฟอร์ม
                </button>
                <button
                  type="submit"
                  disabled={submitting || optimizingFormRoute}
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

        {/* VIEW 4: Settings Tab (Scoped for Staff, Full for Admin + Locations Management) */}
        {canManageTrips && activeTab === 'settings' && (
          <div className="space-y-8">
            <AdminSettingsTab
              settings={appSettings}
              isAdmin={isAdmin}
              onSettingsUpdated={(updated) => setAppSettings(updated)}
              onMessengerRenamed={(oldName, newName) => {
                setTrips((prev) =>
                  prev.map((trip) =>
                    trip.messenger_name === oldName
                      ? { ...trip, messenger_name: newName }
                      : trip,
                  ),
                )
                setMessengerName((prev) => (prev === oldName ? newName : prev))
                setReportRefreshSignal((n) => n + 1)
              }}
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
              onLocationUpdated={(updatedLoc) =>
                setLocations((prev) =>
                  prev
                    .map((item) =>
                      item.id === updatedLoc.id ? updatedLoc : item,
                    )
                    .sort((a, b) =>
                      (a.name || '').localeCompare(b.name || '', 'th'),
                    ),
                )
              }
              onLocationDeleted={(id) =>
                setLocations((prev) => prev.filter((item) => item.id !== id))
              }
            />
          </div>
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
        messengerList={activeMessengerList}
        vehicles={allowedVehicles}
        allVehicles={allVehicles}
        staffPin={appSettings.staff_pin}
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

      {/* Return Company Vehicle Modal (Messenger View) */}
      <ReturnVehicleModal
        target={returnVehicleTarget}
        onConfirm={handleConfirmReturnVehicle}
        onClose={() => setReturnVehicleTarget(null)}
      />
    </div>
  )
}
