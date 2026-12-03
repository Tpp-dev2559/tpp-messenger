import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Printer,
  RefreshCw,
  Route,
  Smartphone,
  Table2,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react'
import { supabase } from './supabaseClient'

function getLocalTodayString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatTimeHHMM(timeStr) {
  if (!timeStr) return '-'
  return String(timeStr).slice(0, 5)
}

function formatCompletedAt(isoStr) {
  if (!isoStr) return null
  const date = new Date(isoStr)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatThaiDate(dateStr) {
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

function createEmptyStop(origin = 'TPP') {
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

function findLocationDefaultKm(locationName, locationsList) {
  const normalized = (locationName || '').trim().toLowerCase()
  if (!normalized) return null
  const match = locationsList.find(
    (loc) => (loc.name || '').trim().toLowerCase() === normalized,
  )
  if (!match || match.default_km_from_tpp === null || match.default_km_from_tpp === undefined) {
    return null
  }
  return String(match.default_km_from_tpp)
}

const DEPARTMENT_SUGGESTIONS = [
  'บัญชีและการเงิน',
  'ฝ่ายขาย',
  'จัดซื้อ',
  'ทรัพยากรบุคคล (HR)',
  'คลังสินค้า / จัดส่ง',
  'ธุรการ',
  'ผู้บริหาร',
]

const STATUS_BADGES = {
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

export default function App() {
  const [activeTab, setActiveTab] = useState('mobile')
  const [selectedDate, setSelectedDate] = useState(getLocalTodayString)
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [updatingStopId, setUpdatingStopId] = useState(null)
  const [deletingTripId, setDeletingTripId] = useState(null)

  // Locations state (Phase 2)
  const [locations, setLocations] = useState([])
  const [loadingLocations, setLoadingLocations] = useState(true)
  const [newLocationName, setNewLocationName] = useState('')
  const [newLocationKm, setNewLocationKm] = useState('')
  const [savingLocation, setSavingLocation] = useState(false)
  const [deletingLocationId, setDeletingLocationId] = useState(null)
  const [locationFeedback, setLocationFeedback] = useState({ type: '', text: '' })

  // Inline insert-stop state for Mobile View (Phase 2)
  const [insertStopTripId, setInsertStopTripId] = useState(null)
  const [insertStopForm, setInsertStopForm] = useState(() => createEmptyStop('TPP'))
  const [insertingStop, setInsertingStop] = useState(false)

  // Form state for "เพิ่มรอบวิ่ง"
  const [tripDate, setTripDate] = useState(getLocalTodayString)
  const [departureTime, setDepartureTime] = useState('08:30')
  const [messengerName, setMessengerName] = useState('แมสเซ็นเจอร์ 1')
  const [stopsForm, setStopsForm] = useState([createEmptyStop('TPP')])
  const [submitting, setSubmitting] = useState(false)
  const [formFeedback, setFormFeedback] = useState({ type: '', text: '' })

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
    fetchTrips(selectedDate)
  }, [selectedDate, fetchTrips])

  useEffect(() => {
    fetchLocations()
  }, [fetchLocations])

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

  async function handleCompleteStop(trip, stop) {
    if (stop.status === 'completed' || updatingStopId) return
    setUpdatingStopId(stop.id)
    setErrorMessage('')

    const completedAtIso = new Date().toISOString()

    try {
      const { error: stopError } = await supabase
        .from('trip_stops')
        .update({
          status: 'completed',
          completed_at: completedAtIso,
        })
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
                ? { ...s, status: 'completed', completed_at: completedAtIso }
                : s,
            ),
          }
        }),
      )
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถอัปเดตสถานะงานได้')
    } finally {
      setUpdatingStopId(null)
    }
  }

  async function handleDeleteTrip(trip) {
    if (deletingTripId) return
    const confirmed = window.confirm(
      `ยืนยันลบรอบวิ่งเวลา ${formatTimeHHMM(trip.departure_time)} น. (${trip.messenger_name || 'ไม่ระบุชื่อ'}) และจุดแวะทั้งหมด ${trip.trip_stops.length} จุด ใช่หรือไม่?`,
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

  function handleOpenInsertStop(trip) {
    if (insertStopTripId === trip.id) {
      setInsertStopTripId(null)
      return
    }
    const lastStop = trip.trip_stops[trip.trip_stops.length - 1]
    setInsertStopForm(createEmptyStop(lastStop?.destination || 'TPP'))
    setInsertStopTripId(trip.id)
  }

  function handleInsertStopFieldChange(field, value) {
    setInsertStopForm((prev) => {
      const next = { ...prev, [field]: value }
      if (field === 'destination') {
        const defaultKm = findLocationDefaultKm(value, locations)
        if (defaultKm !== null) {
          next.distance_km = defaultKm
        }
      }
      return next
    })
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
    } catch (err) {
      setErrorMessage(err.message || 'ไม่สามารถแทรกจุดแวะใหม่ได้')
    } finally {
      setInsertingStop(false)
    }
  }

  function handleStopFieldChange(index, field, value) {
    setStopsForm((prev) => {
      const next = prev.map((item) => ({ ...item }))
      next[index][field] = value

      if (field === 'destination') {
        // Auto-fill standard distance from locations master if matched
        const defaultKm = findLocationDefaultKm(value, locations)
        if (defaultKm !== null) {
          next[index].distance_km = defaultKm
        }
        // Auto-fill the next stop's origin from the current stop's destination
        if (index + 1 < next.length) {
          next[index + 1].origin = value
        }
      }
      return next
    })
  }

  function handleAddStop() {
    setStopsForm((prev) => {
      const lastDestination = prev.length > 0 ? prev[prev.length - 1].destination : 'TPP'
      return [...prev, createEmptyStop(lastDestination || '')]
    })
  }

  function handleRemoveStop(index) {
    setStopsForm((prev) => {
      if (prev.length <= 1) return prev
      const filtered = prev.filter((_, i) => i !== index).map((item) => ({ ...item }))
      if (index > 0 && index < filtered.length) {
        filtered[index].origin = filtered[index - 1].destination
      }
      return filtered
    })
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
        text: `บันทึกรอบวิ่งเวลา ${departureTime} น. (${stopRows.length} จุดแวะ) เรียบร้อยแล้ว`,
      })

      setStopsForm([createEmptyStop('TPP')])

      if (selectedDate === tripDate) {
        await fetchTrips(tripDate)
      } else {
        setSelectedDate(tripDate)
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

  async function handleCreateLocation(e) {
    e.preventDefault()
    setLocationFeedback({ type: '', text: '' })

    const trimmedName = newLocationName.trim()
    if (!trimmedName || newLocationKm === '') {
      setLocationFeedback({
        type: 'error',
        text: 'กรุณากรอกชื่อสถานที่และระยะทางมาตรฐาน (km)',
      })
      return
    }

    setSavingLocation(true)
    try {
      const { data, error } = await supabase
        .from('locations')
        .insert({
          name: trimmedName,
          default_km_from_tpp: Number(newLocationKm),
        })
        .select()
        .single()

      if (error) throw error

      setLocations((prev) =>
        [...prev, data].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th')),
      )
      setNewLocationName('')
      setNewLocationKm('')
      setLocationFeedback({
        type: 'success',
        text: `เพิ่มสถานที่ "${data.name}" (${Number(data.default_km_from_tpp).toFixed(1)} km) เรียบร้อยแล้ว`,
      })
    } catch (err) {
      setLocationFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถเพิ่มสถานที่ได้',
      })
    } finally {
      setSavingLocation(false)
    }
  }

  async function handleDeleteLocation(location) {
    if (deletingLocationId) return
    const confirmed = window.confirm(
      `ยืนยันลบสถานที่ "${location.name}" ออกจากรายการสถานที่ประจำใช่หรือไม่?`,
    )
    if (!confirmed) return

    setDeletingLocationId(location.id)
    setLocationFeedback({ type: '', text: '' })
    try {
      const { error } = await supabase
        .from('locations')
        .delete()
        .eq('id', location.id)

      if (error) throw error

      setLocations((prev) => prev.filter((item) => item.id !== location.id))
      setLocationFeedback({
        type: 'success',
        text: `ลบสถานที่ "${location.name}" เรียบร้อยแล้ว`,
      })
    } catch (err) {
      setLocationFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถลบสถานที่ได้',
      })
    } finally {
      setDeletingLocationId(null)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Shared datalists for origin/destination & department suggestions */}
      <datalist id="locations-list">
        {locations.map((loc) => (
          <option key={loc.id} value={loc.name}>
            {`${Number(loc.default_km_from_tpp).toFixed(1)} km จาก TPP`}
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
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                TPP Messenger Tracking
              </h1>
              <p className="text-xs text-slate-500">
                ระบบติดตามงานและบันทึกระยะทางพนักงานส่งเอกสาร
              </p>
            </div>
          </div>

          <nav className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setActiveTab('mobile')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'mobile'
                  ? 'bg-white text-blue-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-4 w-4 shrink-0" />
              <span className="truncate">หน้าจอมือถือ (อัปเดตงาน)</span>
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
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 print-container">
        {/* Shared Date Filter & Summary Bar for Mobile and Report tabs */}
        {(activeTab === 'mobile' || activeTab === 'report') && (
          <section className="no-print mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Calendar className="h-4 w-4 text-blue-600" />
                  <span>วันที่วิ่งงาน:</span>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  />
                </label>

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

        {/* TAB 1: Mobile View (Update Job) */}
        {activeTab === 'mobile' && (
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
                  ยังไม่มีรอบวิ่งงานในวันที่ {formatThaiDate(selectedDate)}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  เลือกวันที่อื่น หรือไปที่แท็บ &quot;เพิ่มรอบวิ่ง&quot; เพื่อสร้างงานใหม่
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
                            <span className="flex items-center gap-1 text-base font-bold">
                              <Clock className="h-4 w-4 text-blue-300" />
                              ออก {formatTimeHHMM(trip.departure_time)} น.
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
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
                          const isUpdating = updatingStopId === stop.id
                          const doneTime = formatCompletedAt(stop.completed_at)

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

                                <div className="flex items-center gap-2 text-xs text-slate-500">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                                    <Route className="h-3 w-3 text-blue-600" />
                                    {Number(stop.distance_km).toFixed(1)} km
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                                    <Clock className="h-3 w-3" />
                                    กำหนด {formatTimeHHMM(stop.due_time)}
                                  </span>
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
                                  <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-100/80 px-4 py-2.5 text-sm font-semibold text-emerald-800">
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>
                                      ส่งงานเรียบร้อยแล้ว
                                      {doneTime ? ` (${doneTime} น.)` : ''}
                                    </span>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isUpdating}
                                    onClick={() => handleCompleteStop(trip, stop)}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60"
                                  >
                                    {isUpdating ? (
                                      <>
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        <span>กำลังบันทึก...</span>
                                      </>
                                    ) : (
                                      <>
                                        <CheckCircle2 className="h-4 w-4" />
                                        <span>กดส่งงาน / เสร็จแล้ว</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Insert Urgent Stop Footer */}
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
                                  กำหนดเสร็จ *
                                </label>
                                <input
                                  type="time"
                                  required
                                  value={insertStopForm.due_time}
                                  onChange={(e) =>
                                    handleInsertStopFieldChange('due_time', e.target.value)
                                  }
                                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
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
                                  placeholder="เช่น ธ.กรุงเทพ"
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
                                <label className="mb-1 block text-xs font-semibold text-slate-600">
                                  ระยะทาง (km) *
                                </label>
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
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: Daily Report Table */}
        {activeTab === 'report' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 print-container">
            <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  แบบรายงานการปฏิบัติงานและระยะทางพนักงานส่งเอกสาร (TPP Messenger)
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  ประจำวันที่ {formatThaiDate(selectedDate)} | จำนวน {summaryStats.totalTrips} รอบวิ่ง (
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
                ไม่มีข้อมูลการวิ่งงานในวันที่ {formatThaiDate(selectedDate)}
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
                    </tr>
                  </thead>
                  <tbody>
                    {trips.map((trip) => {
                      const stops = trip.trip_stops
                      if (stops.length === 0) {
                        return (
                          <tr key={trip.id} className="hover:bg-slate-50">
                            <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                              {formatThaiDate(trip.trip_date)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                              <div>{formatTimeHHMM(trip.departure_time)}</div>
                              <div className="text-[11px] text-slate-500">
                                {trip.messenger_name}
                              </div>
                            </td>
                            <td
                              colSpan={6}
                              className="border border-slate-300 px-3 py-2 text-center text-slate-400"
                            >
                              ยังไม่มีรายการจุดแวะ
                            </td>
                          </tr>
                        )
                      }

                      return stops.map((stop, stopIdx) => {
                        const isDone = stop.status === 'completed'
                        const completedTime = formatCompletedAt(stop.completed_at)

                        return (
                          <tr key={stop.id} className="align-top hover:bg-slate-50/80">
                            {stopIdx === 0 && (
                              <>
                                <td
                                  rowSpan={stops.length}
                                  className="border border-slate-300 bg-white px-3 py-2 font-medium whitespace-nowrap"
                                >
                                  {formatThaiDate(trip.trip_date)}
                                </td>
                                <td
                                  rowSpan={stops.length}
                                  className="border border-slate-300 bg-white px-3 py-2 whitespace-nowrap"
                                >
                                  <div className="font-semibold text-slate-900">
                                    {formatTimeHHMM(trip.departure_time)} น.
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-500">
                                    {trip.messenger_name}
                                  </div>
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
                              {formatTimeHHMM(stop.due_time)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-center whitespace-nowrap">
                              {isDone ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                  เสร็จแล้ว{completedTime ? ` (${completedTime})` : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                  รอดำเนินการ
                                </span>
                              )}
                            </td>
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
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: Add Trip Form */}
        {activeTab === 'add' && (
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
                  เลือกสถานที่จากรายการประจำหรือพิมพ์เพิ่มเองได้ เมื่อเลือกจุดหมายปลายทาง ระบบจะดึงระยะทางมาตรฐานจากตาราง Locations ให้อัตโนมัติ (แก้ไขได้) และดึงปลายทางเป็นจุดเริ่มต้นของจุดถัดไป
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
                      onClick={() => setActiveTab('mobile')}
                      className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      ดูหน้าจอมือถือ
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
                  <input
                    type="date"
                    required
                    value={tripDate}
                    onChange={(e) => setTripDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    เวลาออกจากบริษัท *
                  </label>
                  <input
                    type="time"
                    required
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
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
                  {stopsForm.map((stop, idx) => (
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
                              placeholder="1.2"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-600">
                              กำหนดเสร็จ *
                            </label>
                            <input
                              type="time"
                              required
                              value={stop.due_time}
                              onChange={(e) =>
                                handleStopFieldChange(idx, 'due_time', e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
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

        {/* TAB 4: Master Locations Management (Phase 2) */}
        {activeTab === 'locations' && (
          <section className="mx-auto max-w-4xl space-y-6">
            {/* Add Location Form */}
            <form
              onSubmit={handleCreateLocation}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    จัดการสถานที่ประจำ (Locations)
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    เพิ่มหรือลบรายชื่อสถานที่ประจำและระยะทางมาตรฐานจาก TPP เพื่อใช้ดึงค่าอัตโนมัติในหน้าเพิ่มรอบวิ่ง
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchLocations}
                  disabled={loadingLocations}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingLocations ? 'animate-spin' : ''}`} />
                  <span>รีเฟรช</span>
                </button>
              </div>

              {locationFeedback.text && (
                <div
                  className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
                    locationFeedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {locationFeedback.text}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-6">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    ชื่อสถานที่ (name) *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLocationName}
                    onChange={(e) => setNewLocationName(e.target.value)}
                    placeholder="เช่น ธ.กสิกรไทย, ไปรษณีย์ไทย บางพลี 202"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    ระยะทางมาตรฐานจาก TPP (km) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={newLocationKm}
                    onChange={(e) => setNewLocationKm(e.target.value)}
                    placeholder="2.5"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={savingLocation}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {savingLocation ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>กำลังบันทึก...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        <span>เพิ่มสถานที่</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Locations List */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <MapPin className="h-4 w-4 text-blue-600" />
                  <span>รายการสถานที่ทั้งหมด ({locations.length} แห่ง)</span>
                </h3>
              </div>

              {loadingLocations ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                  <Loader2 className="mb-2 h-6 w-6 animate-spin text-blue-600" />
                  <p className="text-sm font-medium">กำลังโหลดรายชื่อสถานที่...</p>
                </div>
              ) : locations.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  ยังไม่มีข้อมูลสถานที่ในตาราง locations
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-600">
                        <th className="px-5 py-3 w-14 text-center">#</th>
                        <th className="px-5 py-3">ชื่อสถานที่</th>
                        <th className="px-5 py-3 text-right">ระยะทางมาตรฐาน (km)</th>
                        <th className="px-5 py-3 text-center w-28">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {locations.map((loc, idx) => {
                        const isDeleting = deletingLocationId === loc.id
                        return (
                          <tr key={loc.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 text-center text-xs font-semibold text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-5 py-3 font-semibold text-slate-900">
                              {loc.name}
                            </td>
                            <td className="px-5 py-3 text-right font-medium text-blue-700 tabular-nums">
                              {Number(loc.default_km_from_tpp).toFixed(1)} km
                            </td>
                            <td className="px-5 py-3 text-center">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteLocation(loc)}
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                              >
                                {isDeleting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                                <span>ลบ</span>
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
