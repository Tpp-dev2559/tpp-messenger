import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Fuel,
  HardDrive,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  ShieldCheck,
  Truck,
  User,
} from 'lucide-react'
import { supabase } from '../supabaseClient'
import {
  formatDateDDMMYYYY,
  formatMonthMMYYYY,
  formatTime24H,
  getLocalCurrentMonthString,
  getLocalTodayString,
  getMonthDateBounds,
} from '../utils/dateTime'
import { formatCurrencyTHB } from '../utils/helpers'

/**
 * Combines trip_date (YYYY-MM-DD) and due_time (HH:mm or HH:mm:ss) into a local Date.
 */
function parseDueDateTime(tripDateStr, dueTimeStr) {
  if (!tripDateStr || !dueTimeStr) return null
  const dateParts = String(tripDateStr).trim().split('-')
  const timeMatch = String(dueTimeStr)
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (dateParts.length !== 3 || !timeMatch) return null

  const year = Number(dateParts[0])
  const month = Number(dateParts[1])
  const day = Number(dateParts[2])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null
  }
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}

function formatLateDuration(minutes) {
  const mins = Math.max(1, Math.floor(minutes))
  if (mins < 60) return `${mins} นาที`
  const hrs = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0 ? `${hrs} ชม. ${rem} นาที` : `${hrs} ชม.`
}

function evaluateStopSla(trip, stop, nowMs) {
  const dueDate = parseDueDateTime(trip.trip_date, stop.due_time)
  const isCompleted = stop.status === 'completed'

  if (!dueDate) {
    return {
      isLateCompleted: false,
      isPastDuePending: false,
      isDueSoonPending: false,
      lateMinutes: 0,
    }
  }

  const dueMs = dueDate.getTime()

  if (isCompleted) {
    if (!stop.completed_at) {
      return {
        isLateCompleted: false,
        isPastDuePending: false,
        isDueSoonPending: false,
        lateMinutes: 0,
      }
    }
    const completedMs = new Date(stop.completed_at).getTime()
    if (!Number.isFinite(completedMs)) {
      return {
        isLateCompleted: false,
        isPastDuePending: false,
        isDueSoonPending: false,
        lateMinutes: 0,
      }
    }
    const lateMinutes = Math.floor((completedMs - dueMs) / 60000)
    return {
      isLateCompleted: lateMinutes >= 1,
      isPastDuePending: false,
      isDueSoonPending: false,
      lateMinutes: Math.max(0, lateMinutes),
    }
  }

  const diffMinutes = Math.floor((nowMs - dueMs) / 60000)
  const minsUntilDue = Math.ceil((dueMs - nowMs) / 60000)
  return {
    isLateCompleted: false,
    isPastDuePending: diffMinutes >= 1,
    isDueSoonPending: diffMinutes < 1 && minsUntilDue >= 0 && minsUntilDue <= 30,
    lateMinutes: Math.max(0, diffMinutes),
  }
}

export default function DashboardView({
  fuelRate,
  appSettings,
  isAdmin = false,
  refreshSignal = 0,
  onGoToOperations,
  onGoToSettings,
}) {
  const todayStr = getLocalTodayString()
  const [periodMode, setPeriodMode] = useState('today') // 'today' | 'month'
  const [selectedMonth, setSelectedMonth] = useState(getLocalCurrentMonthString)

  const [periodTrips, setPeriodTrips] = useState([])
  const [todayTrips, setTodayTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorText, setErrorText] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  const fetchDashboardData = useCallback(async () => {
    setLoading(true)
    setErrorText('')
    try {
      const currentToday = getLocalTodayString()
      const range =
        periodMode === 'today'
          ? { startDate: currentToday, endDate: currentToday }
          : getMonthDateBounds(selectedMonth)

      const includesToday =
        currentToday >= range.startDate && currentToday <= range.endDate

      const periodPromise = supabase
        .from('trips')
        .select('*, trip_stops(*)')
        .gte('trip_date', range.startDate)
        .lte('trip_date', range.endDate)
        .order('trip_date', { ascending: true })
        .order('departure_time', { ascending: true })

      const todayPromise = includesToday
        ? null
        : supabase
            .from('trips')
            .select('*, trip_stops(*)')
            .eq('trip_date', currentToday)
            .order('departure_time', { ascending: true })

      const [periodRes, todayRes] = await Promise.all([
        periodPromise,
        todayPromise,
      ])

      if (periodRes.error) throw periodRes.error
      if (todayRes?.error) throw todayRes.error

      const normalizeTrips = (rows) =>
        (rows || []).map((trip) => ({
          ...trip,
          trip_stops: [...(trip.trip_stops || [])].sort(
            (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0),
          ),
        }))

      const normalizedPeriod = normalizeTrips(periodRes.data)
      setPeriodTrips(normalizedPeriod)

      if (includesToday) {
        setTodayTrips(
          normalizedPeriod.filter((t) => t.trip_date === currentToday),
        )
      } else {
        setTodayTrips(normalizeTrips(todayRes?.data))
      }
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถโหลดข้อมูล Dashboard ได้')
    } finally {
      setLoading(false)
    }
  }, [periodMode, selectedMonth])

  useEffect(() => {
    fetchDashboardData()
  }, [fetchDashboardData, refreshSignal])

  // Compute all KPI metrics, exception alerts, and analytical breakdowns
  const analytics = useMemo(() => {
    let totalStops = 0
    let completedStops = 0
    let totalDistance = 0
    let stopsWithPhoto = 0
    let lateCompletedCount = 0
    let latePendingCount = 0
    let dueSoonCount = 0

    const exceptionAlerts = []
    const deptMap = new Map()
    const destMap = new Map()

    for (const trip of periodTrips) {
      for (const stop of trip.trip_stops) {
        totalStops += 1
        const km = Number(stop.distance_km) || 0
        totalDistance += km

        const isCompleted = stop.status === 'completed'
        const hasPhoto = Boolean((stop.photo_url || '').trim())

        if (isCompleted) {
          completedStops += 1
          if (hasPhoto) stopsWithPhoto += 1
        }

        const sla = evaluateStopSla(trip, stop, nowMs)
        if (sla.isLateCompleted) lateCompletedCount += 1
        if (sla.isPastDuePending) latePendingCount += 1
        if (sla.isDueSoonPending) dueSoonCount += 1

        const missingPod = isCompleted && !hasPhoto
        if (sla.isLateCompleted || sla.isPastDuePending || missingPod) {
          exceptionAlerts.push({
            id: stop.id,
            tripDate: trip.trip_date,
            messengerName: trip.messenger_name || 'ไม่ระบุชื่อ',
            stopOrder: stop.stop_order,
            department: stop.department || '-',
            destination: stop.destination || '-',
            taskDetail: stop.task_detail || '-',
            dueTime: stop.due_time,
            completedAt: stop.completed_at,
            isCompleted,
            isLate: sla.isLateCompleted || sla.isPastDuePending,
            lateMinutes: sla.lateMinutes,
            missingPod,
          })
        }

        const deptName = (stop.department || '').trim() || 'ไม่ระบุแผนก'
        if (!deptMap.has(deptName)) {
          deptMap.set(deptName, { department: deptName, stops: 0, distance: 0 })
        }
        const dBucket = deptMap.get(deptName)
        dBucket.stops += 1
        dBucket.distance += km

        const destName = (stop.destination || '').trim() || 'ไม่ระบุปลายทาง'
        if (!destMap.has(destName)) {
          destMap.set(destName, { destination: destName, count: 0, distance: 0 })
        }
        const locBucket = destMap.get(destName)
        locBucket.count += 1
        locBucket.distance += km
      }
    }

    const completionPct =
      totalStops > 0 ? Math.round((completedStops / totalStops) * 100) : 0
    const totalFuelCost = totalDistance * fuelRate
    const podRatePct =
      completedStops > 0
        ? Math.round((stopsWithPhoto / completedStops) * 100)
        : 0
    const missingPodCount = Math.max(0, completedStops - stopsWithPhoto)
    const totalLateCount = lateCompletedCount + latePendingCount

    const departmentBreakdown = Array.from(deptMap.values())
      .map((row) => ({
        ...row,
        fuelCost: row.distance * fuelRate,
        sharePct: totalStops > 0 ? Math.round((row.stops / totalStops) * 100) : 0,
      }))
      .sort((a, b) => b.stops - a.stops || b.distance - a.distance)

    const topDestinations = Array.from(destMap.values())
      .map((row) => ({
        ...row,
        sharePct: totalStops > 0 ? Math.round((row.count / totalStops) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || b.distance - a.distance)
      .slice(0, 5)

    // Sort alerts: past-due pending & late first, then missing POD, newest date first
    exceptionAlerts.sort((a, b) => {
      if (a.isLate !== b.isLate) return a.isLate ? -1 : 1
      if (a.lateMinutes !== b.lateMinutes) return b.lateMinutes - a.lateMinutes
      return String(b.tripDate).localeCompare(String(a.tripDate))
    })

    return {
      tripsCount: periodTrips.length,
      totalStops,
      completedStops,
      completionPct,
      totalDistance,
      totalFuelCost,
      stopsWithPhoto,
      missingPodCount,
      podRatePct,
      lateCompletedCount,
      latePendingCount,
      totalLateCount,
      dueSoonCount,
      exceptionAlerts,
      departmentBreakdown,
      topDestinations,
    }
  }, [periodTrips, fuelRate, nowMs])

  // Live Active Stops for TODAY (first pending stop of each active trip today)
  const liveActiveStops = useMemo(() => {
    const items = []
    for (let i = 0; i < todayTrips.length; i += 1) {
      const trip = todayTrips[i]
      const stops = trip.trip_stops || []
      const activeIdx = stops.findIndex(
        (s) => (s.status || 'pending') === 'pending',
      )
      if (activeIdx === -1) continue
      const activeStop = stops[activeIdx]
      const sla = evaluateStopSla(trip, activeStop, nowMs)
      items.push({
        tripId: trip.id,
        tripNumber: i + 1,
        departureTime: trip.departure_time,
        messengerName: trip.messenger_name || 'ไม่ระบุชื่อพนักงาน',
        stop: activeStop,
        totalStopsInTrip: stops.length,
        isPastDue: sla.isPastDuePending,
        isDueSoon: sla.isDueSoonPending,
        lateMinutes: sla.lateMinutes,
      })
    }
    return items
  }, [todayTrips, nowMs])

  const telegramEnabled = appSettings?.telegram_enabled === 'true'
  const telegramConfigured = Boolean(
    (appSettings?.telegram_bot_token || '').trim() &&
      (appSettings?.telegram_chat_id || '').trim(),
  )
  const requirePodPhoto = appSettings?.require_pod_photo === 'true'

  const maxDeptStops = analytics.departmentBreakdown[0]?.stops || 1
  const maxDestCount = analytics.topDestinations[0]?.count || 1

  const periodLabel =
    periodMode === 'today'
      ? `วันนี้ (${formatDateDDMMYYYY(todayStr)})`
      : `ประจำเดือน ${formatMonthMMYYYY(selectedMonth)}`

  return (
    <section className="space-y-6">
      {/* Top Header & Period Toggle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Dashboard ภาพรวมงานวิ่งเอกสาร
              </h2>
              <p className="text-xs text-slate-500">
                ข้อมูลสรุป{periodLabel} • อัตราค่าน้ำมัน {fuelRate.toFixed(2)} บาท/กม.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Period Toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPeriodMode('today')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition sm:text-sm ${
                  periodMode === 'today'
                    ? 'bg-white text-blue-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                วันนี้ (Today)
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('month')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition sm:text-sm ${
                  periodMode === 'month'
                    ? 'bg-white text-blue-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                เดือนนี้ (This Month)
              </button>
            </div>

            {periodMode === 'month' && (
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none sm:text-sm"
                />
                <span className="hidden rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 tabular-nums sm:inline-block">
                  {formatMonthMMYYYY(selectedMonth)}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={fetchDashboardData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>รีเฟรช</span>
            </button>
          </div>
        </div>
      </div>

      {errorText && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="mb-2 h-7 w-7 animate-spin text-blue-600" />
          <p className="text-sm font-medium">กำลังประมวลผลข้อมูล Dashboard...</p>
        </div>
      ) : (
        <>
          {/* 4 Top KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* KPI 1: Stop Completion */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  ความคืบหน้างาน (Stops)
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {analytics.completedStops} / {analytics.totalStops}{' '}
                  <span className="text-sm font-semibold text-slate-500">จุด</span>
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 tabular-nums">
                  {analytics.completionPct}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${analytics.completionPct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] font-medium text-slate-500">
                จากทั้งหมด {analytics.tripsCount} รอบวิ่งในช่วงเวลานี้
              </p>
            </div>

            {/* KPI 2: SLA & Late Stops */}
            <div
              className={`rounded-2xl border p-4 shadow-sm ${
                analytics.totalLateCount > 0
                  ? 'border-rose-200 bg-rose-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  งานล่าช้า / เกินกำหนด (SLA)
                </span>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    analytics.totalLateCount > 0
                      ? 'bg-rose-100 text-rose-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span
                  className={`text-2xl font-extrabold tabular-nums ${
                    analytics.totalLateCount > 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {analytics.totalLateCount}{' '}
                  <span className="text-sm font-semibold text-slate-500">จุด</span>
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    analytics.totalLateCount > 0
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {analytics.totalLateCount > 0 ? 'ต้องติดตาม' : 'ตรงเวลา'}
                </span>
              </div>
              <p className="mt-3 text-[11px] font-medium text-slate-600">
                ส่งช้า {analytics.lateCompletedCount} จุด • ค้างเกินเวลา{' '}
                {analytics.latePendingCount} จุด
              </p>
              {analytics.dueSoonCount > 0 && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700">
                  ใกล้ครบกำหนดใน 30 นาที: {analytics.dueSoonCount} จุด
                </p>
              )}
            </div>

            {/* KPI 3: Total Distance & Fuel Cost */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  ระยะทางรวม &amp; ค่าน้ำมันประมาณการ
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Fuel className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {analytics.totalDistance.toFixed(1)}{' '}
                  <span className="text-sm font-semibold text-slate-500">km</span>
                </span>
                <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-extrabold text-emerald-700 tabular-nums">
                  {formatCurrencyTHB(analytics.totalFuelCost)}
                </span>
              </div>
              <p className="mt-3 text-[11px] font-medium text-slate-500">
                คำนวณที่อัตรา {fuelRate.toFixed(2)} บาท/กม.
              </p>
            </div>

            {/* KPI 4: POD Photo Rate */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  อัตราการแนบหลักฐาน (POD)
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Camera className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {analytics.completedStops > 0 ? `${analytics.podRatePct}%` : '-'}
                </span>
                <span className="text-xs font-bold text-slate-600 tabular-nums">
                  ({analytics.stopsWithPhoto}/{analytics.completedStops} จุด)
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                  style={{ width: `${analytics.podRatePct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] font-medium text-slate-500">
                {analytics.missingPodCount > 0 ? (
                  <span className="font-semibold text-amber-700">
                    งานที่เสร็จแล้วแต่ไม่มีรูป {analytics.missingPodCount} จุด
                  </span>
                ) : (
                  'แนบรูปหลักฐานครบทุกจุดที่ส่งแล้ว'
                )}
              </p>
            </div>
          </div>

          {/* 2-Column Middle Section: Live Active Stops & Exception Alerts */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Left Card: Live Active Stops (Today) */}
            <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
                    <Navigation className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      จุดที่กำลังวิ่งอยู่ขณะนี้ (Live Active Stops)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      อัปเดตคิวงานวันนี้ ({formatDateDDMMYYYY(todayStr)}) •{' '}
                      {liveActiveStops.length} รอบกำลังปฏิบัติงาน
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onGoToOperations(todayStr)}
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100"
                >
                  <span>ไปคิวงานวิ่ง</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 p-4">
                {liveActiveStops.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center">
                    <Truck className="mb-2 h-8 w-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-600">
                      ไม่มีรอบวิ่งที่กำลังรอส่งงานในวันนี้
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      งานทุกจุดของวันนี้ส่งสำเร็จครบแล้ว หรือยังไม่มีคิววิ่งวันนี้
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {liveActiveStops.map((item) => (
                      <div
                        key={item.stop.id}
                        className={`rounded-xl border p-3.5 transition ${
                          item.isPastDue
                            ? 'border-rose-200 bg-rose-50/50'
                            : 'border-blue-100 bg-blue-50/30'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                              <User className="h-3 w-3 text-blue-300" />
                              {item.messengerName}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                              จุดที่ {item.stop.stop_order}/{item.totalStopsInTrip}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {item.isPastDue ? (
                              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                เกินกำหนด {formatLateDuration(item.lateMinutes)}
                              </span>
                            ) : item.isDueSoon ? (
                              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                ใกล้ถึงกำหนด
                              </span>
                            ) : null}
                            <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-bold text-slate-700 tabular-nums ring-1 ring-slate-200">
                              <Clock className="h-3 w-3 text-amber-600" />
                              {formatTime24H(item.stop.due_time)}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900">
                              {item.stop.destination}
                            </div>
                            <div className="text-xs text-slate-600">
                              {item.stop.task_detail} ({item.stop.department})
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Card: SLA Late & Missing POD Alerts */}
            <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                      analytics.exceptionAlerts.length > 0
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      รายการต้องติดตาม (SLA &amp; Missing POD)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      จุดที่ส่งล่าช้า เกินกำหนดเวลา หรือเสร็จสิ้นโดยไม่มีรูปหลักฐาน
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                    analytics.exceptionAlerts.length > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {analytics.exceptionAlerts.length} รายการ
                </span>
              </div>

              <div className="max-h-96 flex-1 overflow-y-auto p-4">
                {analytics.exceptionAlerts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 py-10 text-center">
                    <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
                    <p className="text-sm font-semibold text-emerald-800">
                      ไม่พบรายการผิดปกติในช่วงเวลานี้
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-600">
                      ทุกจุดส่งงานตรงตามกำหนดและมีรูปหลักฐานครบถ้วน
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {analytics.exceptionAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="font-bold text-slate-900">
                            {formatDateDDMMYYYY(alert.tripDate)} • จุดที่ {alert.stopOrder}:{' '}
                            {alert.destination}
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {alert.isLate && (
                              <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                                {alert.isCompleted ? 'ส่งช้า' : 'เกินกำหนด'}{' '}
                                {formatLateDuration(alert.lateMinutes)}
                              </span>
                            )}
                            {alert.missingPod && (
                              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                ไม่มีรูป POD
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span>
                            {alert.messengerName} • {alert.department} • {alert.taskDetail}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            กำหนด {formatTime24H(alert.dueTime)}
                            {alert.isCompleted && alert.completedAt
                              ? ` • ส่งจริง ${formatTime24H(alert.completedAt)}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Section: Analytical Breakdowns + Admin Quick Card */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Department Breakdown Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      สัดส่วนการใช้บริการแยกตามแผนก
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      เรียงตามจำนวนจุดส่งงาน ระยะทาง และค่าน้ำมันประมาณการ
                    </p>
                  </div>
                </div>
              </div>

              {analytics.departmentBreakdown.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  ยังไม่มีข้อมูลการใช้บริการในช่วงเวลานี้
                </p>
              ) : (
                <div className="space-y-3.5">
                  {analytics.departmentBreakdown.map((dept) => {
                    const barWidth = Math.max(
                      6,
                      Math.round((dept.stops / maxDeptStops) * 100),
                    )
                    return (
                      <div key={dept.department} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-800">
                            {dept.department}
                          </span>
                          <div className="flex items-center gap-2.5 tabular-nums text-slate-600">
                            <span className="font-bold text-blue-700">
                              {dept.stops} จุด ({dept.sharePct}%)
                            </span>
                            <span>{dept.distance.toFixed(1)} km</span>
                            <span className="font-semibold text-emerald-700">
                              {formatCurrencyTHB(dept.fuelCost)}
                            </span>
                          </div>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all duration-500"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Top 5 Destinations + Admin Status */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Route className="h-5 w-5 text-indigo-600" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        สถานที่ปลายทางยอดนิยม (Top 5 Destinations)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        5 อันดับปลายทางที่มีการวิ่งส่งเอกสารบ่อยที่สุด
                      </p>
                    </div>
                  </div>
                </div>

                {analytics.topDestinations.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    ยังไม่มีข้อมูลปลายทางในช่วงเวลานี้
                  </p>
                ) : (
                  <div className="space-y-3">
                    {analytics.topDestinations.map((dest, idx) => {
                      const barWidth = Math.max(
                        8,
                        Math.round((dest.count / maxDestCount) * 100),
                      )
                      return (
                        <div key={dest.destination} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                                  idx === 0
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span className="truncate font-bold text-slate-800">
                                {dest.destination}
                              </span>
                            </div>
                            <div className="shrink-0 font-bold text-indigo-700 tabular-nums">
                              {dest.count} ครั้ง ({dest.sharePct}%)
                            </div>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Admin-Only Quick Status Card */}
              {isAdmin && (
                <div className="rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50/80 via-white to-slate-50 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                        <ShieldCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          สถานะระบบด่วน (Admin Only)
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          ตรวจสอบการแจ้งเตือน Telegram และการจัดการพื้นที่จัดเก็บรูปภาพ
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onGoToSettings}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-purple-800"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>ตั้งค่า / ล้างรูปเก่า</span>
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <Bell className="h-3.5 w-3.5 text-sky-600" />
                        Telegram Bot
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          telegramEnabled && telegramConfigured
                            ? 'bg-emerald-100 text-emerald-700'
                            : telegramEnabled
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {telegramEnabled
                          ? telegramConfigured
                            ? 'เปิดใช้งาน'
                            : 'เปิด (ยังไม่ครบ Token)'
                          : 'ปิดใช้งาน'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <Camera className="h-3.5 w-3.5 text-blue-600" />
                        กฎถ่ายรูป POD
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          requirePodPhoto
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {requirePodPhoto ? 'บังคับแนบทุกจุด' : 'ไม่บังคับ'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
