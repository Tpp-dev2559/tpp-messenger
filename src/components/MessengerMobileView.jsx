import { useEffect, useMemo, useState } from 'react'
import {
  Camera,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  RefreshCw,
  Route,
  Smartphone,
  Truck,
  User,
} from 'lucide-react'
import DatePickerField from './DatePickerField'
import { formatDateDDMMYYYY, formatTime24H } from '../utils/dateTime'
import {
  findLocationByName,
  hasValidCoordinates,
  STATUS_BADGES,
} from '../utils/helpers'
import { formatVehicleBadgeLabel } from '../utils/carBooking'

const MESSENGER_STORAGE_KEY = 'tpp_selected_messenger'

function getInitialSelectedMessenger() {
  try {
    return localStorage.getItem(MESSENGER_STORAGE_KEY) || 'ALL'
  } catch {
    return 'ALL'
  }
}

export default function MessengerMobileView({
  selectedDate,
  onDateChange,
  trips,
  loading,
  onRefresh,
  activeMessengers = [],
  locations,
  vehicles = [],
  bookingsById = {},
  onStartCompleteStop,
  onEditPhoto,
  onPreviewPhoto,
  onOpenReturnVehicle,
}) {
  const [selectedMessenger, setSelectedMessenger] = useState(
    getInitialSelectedMessenger,
  )
  const [expandedStopIds, setExpandedStopIds] = useState({})

  const isSingleActiveMessenger = activeMessengers.length === 1

  useEffect(() => {
    if (isSingleActiveMessenger) return
    try {
      localStorage.setItem(MESSENGER_STORAGE_KEY, selectedMessenger)
    } catch {
      // Ignore storage errors
    }
  }, [selectedMessenger, isSingleActiveMessenger])

  const effectiveSelectedMessenger = useMemo(() => {
    if (isSingleActiveMessenger) {
      return activeMessengers[0]
    }
    if (selectedMessenger === 'ALL') return 'ALL'
    return activeMessengers.includes(selectedMessenger)
      ? selectedMessenger
      : 'ALL'
  }, [isSingleActiveMessenger, activeMessengers, selectedMessenger])

  const filteredTrips = useMemo(() => {
    if (effectiveSelectedMessenger === 'ALL') return trips
    return trips.filter(
      (trip) => (trip.messenger_name || '') === effectiveSelectedMessenger,
    )
  }, [trips, effectiveSelectedMessenger])

  function toggleCompletedStopExpand(stopId) {
    setExpandedStopIds((prev) => ({
      ...prev,
      [stopId]: !prev[stopId],
    }))
  }

  const summaryStats = useMemo(() => {
    let totalStops = 0
    let completedStops = 0
    let totalDistance = 0

    for (const trip of filteredTrips) {
      for (const stop of trip.trip_stops || []) {
        totalStops += 1
        if (stop.status === 'completed') completedStops += 1
        totalDistance += Number(stop.distance_km) || 0
      }
    }

    return {
      totalTrips: filteredTrips.length,
      totalStops,
      completedStops,
      totalDistance,
    }
  }, [filteredTrips])

  function buildGoogleMapsNavUrl(destinationName) {
    const destLoc = findLocationByName(destinationName, locations)
    if (hasValidCoordinates(destLoc)) {
      return `https://www.google.com/maps/dir/?api=1&destination=${destLoc.lat},${destLoc.lng}`
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      destinationName || '',
    )}`
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      {/* Top Filter Card: Date Picker + Messenger Selector + KPIs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <span>วันที่:</span>
            <DatePickerField
              value={selectedDate}
              onChange={onDateChange}
              className="py-1.5"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>รีเฟรช</span>
          </button>
        </div>

        {/* Messenger Name Selector Pills (Hidden automatically when only 1 active messenger) */}
        {!isSingleActiveMessenger && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <User className="h-3.5 w-3.5 text-blue-600" />
              <span>เลือกคิวงานของพนักงาน:</span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedMessenger('ALL')}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  effectiveSelectedMessenger === 'ALL'
                    ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                ทั้งหมด (All)
              </button>
              {activeMessengers.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedMessenger(name)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    effectiveSelectedMessenger === name
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Compact KPIs */}
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">รอบวิ่ง</div>
            <div className="text-sm font-bold text-slate-900 tabular-nums">
              {summaryStats.totalTrips} รอบ
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center">
            <div className="text-[11px] font-medium text-emerald-700">ส่งงานแล้ว</div>
            <div className="text-sm font-bold text-emerald-800 tabular-nums">
              {summaryStats.completedStops}/{summaryStats.totalStops} จุด
            </div>
          </div>
          <div className="rounded-xl bg-blue-50 px-3 py-2 text-center">
            <div className="text-[11px] font-medium text-blue-700">ระยะทางรวม</div>
            <div className="text-sm font-bold text-blue-800 tabular-nums">
              {summaryStats.totalDistance.toFixed(1)} km
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/80 px-4 py-2.5 text-xs font-semibold text-blue-800">
        <Smartphone className="h-4 w-4 shrink-0 text-blue-600" />
        <span>
          ส่งงานตามลำดับขั้นตอน (1 → 2 → 3 → 4) • กดนำทางหรือถ่ายรูปหลักฐานได้ที่จุดปัจจุบัน
        </span>
      </div>

      {/* Trip Cards */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-slate-500">
          <Loader2 className="mb-2 h-7 w-7 animate-spin text-blue-600" />
          <p className="text-sm font-medium">กำลังโหลดรอบวิ่งงาน...</p>
        </div>
      ) : filteredTrips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Truck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-base font-semibold text-slate-700">
            {effectiveSelectedMessenger === 'ALL'
              ? `ยังไม่มีรอบวิ่งงานในวันที่ ${formatDateDDMMYYYY(selectedDate)}`
              : `ยังไม่มีรอบวิ่งของ "${effectiveSelectedMessenger}" ในวันที่ ${formatDateDDMMYYYY(
                  selectedDate,
                )}`}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {isSingleActiveMessenger
              ? 'ลองเลือกวันที่อื่น หรือติดต่อเจ้าหน้าที่/ธุรการ'
              : 'ลองเปลี่ยนชื่อพนักงานด้านบน เลือกวันที่อื่น หรือติดต่อเจ้าหน้าที่/ธุรการ'}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredTrips.map((trip, tripIdx) => {
            const stops = trip.trip_stops || []
            const tripCompletedCount = stops.filter(
              (s) => s.status === 'completed',
            ).length
            const tripDistance = stops.reduce(
              (sum, s) => sum + (Number(s.distance_km) || 0),
              0,
            )
            const badge = STATUS_BADGES[trip.status] || STATUS_BADGES.pending
            const firstPendingIdx = stops.findIndex(
              (s) => s.status !== 'completed',
            )
            const hasCompanyVehicle = Boolean(trip.vehicle_id || trip.car_booking_id)
            const linkedVehicle = trip.vehicle_id
              ? vehicles.find((v) => v.id === trip.vehicle_id) || null
              : null
            const linkedBooking = trip.car_booking_id
              ? bookingsById[trip.car_booking_id] || null
              : null
            const allStopsCompleted =
              stops.length > 0 && stops.every((s) => s.status === 'completed')
            const isVehicleReturned = linkedBooking?.status === 'completed'

            return (
              <div
                key={trip.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                {/* Trip Header */}
                <div className="bg-slate-900 px-4 py-3.5 text-white">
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
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        {trip.messenger_name || 'ไม่ระบุชื่อพนักงาน'}
                      </span>
                      {trip.vehicle_id && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                          <span>🚗 {formatVehicleBadgeLabel(trip.vehicle_id, vehicles)}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span>
                        สำเร็จ {tripCompletedCount}/{stops.length} จุด
                      </span>
                      <span className="font-semibold text-blue-300">
                        รวม {tripDistance.toFixed(1)} km
                      </span>
                    </div>
                  </div>
                </div>

                {/* Vertical Sequential Timeline Stepper */}
                <div className="p-4">
                  {stops.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      ยังไม่มีจุดแวะในรอบวิ่งนี้
                    </p>
                  ) : (
                    <div className="space-y-0">
                      {stops.map((stop, idx) => {
                        const isCompleted = stop.status === 'completed'
                        const isActive = !isCompleted && idx === firstPendingIdx
                        const isLast = idx === stops.length - 1
                        const doneTime = stop.completed_at
                          ? formatTime24H(stop.completed_at)
                          : null
                        const editCount = stop.photo_edit_count ?? 0

                        return (
                          <div key={stop.id} className="flex items-stretch gap-3">
                            {/* Left Vertical Timeline Rail */}
                            <div className="flex w-7 shrink-0 flex-col items-center">
                              <span
                                className={`z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                                  isCompleted
                                    ? 'bg-emerald-600 text-white'
                                    : isActive
                                      ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                                      : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                {stop.stop_order}
                              </span>
                              {!isLast && (
                                <div
                                  className={`my-1 w-0.5 flex-1 ${
                                    isCompleted ? 'bg-emerald-300' : 'bg-slate-200'
                                  }`}
                                />
                              )}
                            </div>

                            {/* Right Stop Content Card (3-State Hierarchy) */}
                            <div className={`min-w-0 flex-1 ${isLast ? '' : 'pb-3.5'}`}>
                              {isCompleted ? (
                                /* STATE A: Completed Stop (Collapsed Green Row + Expandable + Inline POD Actions) */
                                (() => {
                                  const isExpanded = Boolean(expandedStopIds[stop.id])
                                  return (
                                    <div
                                      onClick={() => toggleCompletedStopExpand(stop.id)}
                                      className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 transition hover:bg-emerald-50"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="min-w-0 flex-1 text-xs font-semibold text-emerald-900">
                                          <div className="flex items-start gap-1.5">
                                            <span className="min-w-0 flex-1">
                                              ✅ จุดที่ {stop.stop_order} • {stop.destination}{' '}
                                              <span className="font-normal text-emerald-700">
                                                ({stop.task_detail})
                                              </span>
                                            </span>
                                            <span className="mt-0.5 shrink-0 text-emerald-600">
                                              {isExpanded ? (
                                                <ChevronUp className="h-3.5 w-3.5" />
                                              ) : (
                                                <ChevronDown className="h-3.5 w-3.5" />
                                              )}
                                            </span>
                                          </div>
                                          {doneTime && (
                                            <span className="mt-1 inline-block rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 tabular-nums">
                                              ส่งเมื่อ {doneTime}
                                            </span>
                                          )}
                                        </div>

                                        {/* Accessible Right-Side Actions (with stopPropagation) */}
                                        {(stop.photo_url || editCount >= 1) && (
                                          <div
                                            onClick={(e) => e.stopPropagation()}
                                            className="flex shrink-0 flex-wrap items-center gap-1.5"
                                          >
                                            {Boolean(stop.photo_url) && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  onPreviewPhoto({
                                                    url: stop.photo_url,
                                                    title: `หลักฐานส่งงาน จุดที่ ${stop.stop_order}: ${stop.destination}`,
                                                    subtitle: `${formatDateDDMMYYYY(
                                                      trip.trip_date,
                                                    )}${doneTime ? ` ${doneTime}` : ''} • ${stop.department} • ${stop.task_detail}`,
                                                  })
                                                }}
                                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-50 active:scale-95"
                                              >
                                                <Eye className="h-3.5 w-3.5" />
                                                <span>ดูรูป</span>
                                              </button>
                                            )}

                                            {Boolean(stop.photo_url) && editCount === 0 && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  onEditPhoto(trip, stop)
                                                }}
                                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 shadow-xs transition hover:bg-amber-100 active:scale-95"
                                              >
                                                <Pencil className="h-3.5 w-3.5" />
                                                <span>แก้ไขรูป (1/1)</span>
                                              </button>
                                            )}

                                            {editCount >= 1 && (
                                              <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-500">
                                                แก้ไขแล้ว
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      {/* Expandable Extra Details */}
                                      {isExpanded && (
                                        <div className="mt-2.5 space-y-1.5 border-t border-emerald-200/80 pt-2 text-[11px] text-emerald-800">
                                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                                            <span>
                                              <strong>แผนก:</strong> {stop.department}
                                            </span>
                                            <span>
                                              <strong>จาก:</strong> {stop.origin}
                                            </span>
                                            <span>
                                              <strong>ระยะทาง:</strong>{' '}
                                              {Number(stop.distance_km).toFixed(1)} km
                                            </span>
                                            {stop.due_time && (
                                              <span>
                                                <strong>กำหนด:</strong>{' '}
                                                {formatTime24H(stop.due_time)}
                                              </span>
                                            )}
                                          </div>
                                          {stop.photo_url && (
                                            <div className="text-[11px] font-medium text-emerald-700">
                                              แนบรูปหลักฐานเรียบร้อยแล้ว (กดปุ่ม &quot;ดูรูป&quot; เพื่อขยายเต็มจอ)
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )
                                })()
                              ) : isActive ? (
                                /* STATE B: Current Active Stop (Prominent Blue Card) */
                                <div className="rounded-2xl border-2 border-blue-600 bg-white p-4 shadow-md">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                      กำลังดำเนินการ / จุดถัดไป
                                    </span>
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                      {stop.department}
                                    </span>
                                  </div>

                                  <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                                    {stop.destination}
                                  </h3>

                                  <p className="mt-1 text-sm font-medium text-slate-700">
                                    {stop.task_detail}
                                  </p>

                                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1 font-medium text-slate-700">
                                      <MapPin className="h-3.5 w-3.5 text-blue-600" />
                                      จาก: {stop.origin}
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 tabular-nums">
                                      <Route className="h-3.5 w-3.5 text-blue-600" />
                                      {Number(stop.distance_km).toFixed(1)} km
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 tabular-nums">
                                      <Clock className="h-3.5 w-3.5" />
                                      กำหนด {formatTime24H(stop.due_time)}
                                    </span>
                                  </div>

                                  <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <a
                                      href={buildGoogleMapsNavUrl(stop.destination)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-100 active:scale-[0.99]"
                                    >
                                      <Navigation className="h-4 w-4 text-blue-600" />
                                      <span>📍 นำทาง (Google Maps)</span>
                                    </a>

                                    <button
                                      type="button"
                                      onClick={() => onStartCompleteStop(trip, stop)}
                                      className="flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
                                    >
                                      <CheckCircle2 className="h-4 w-4" />
                                      <span>📸 กดส่งงาน / แนบหลักฐาน</span>
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                /* STATE C: Upcoming / Not-Yet-Started Stop (Muted Gray Card) */
                                <div className="rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-3 text-slate-400">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                                      รอคิวลำดับถัดไป
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 tabular-nums">
                                      <Clock className="h-3 w-3" />
                                      กำหนด {formatTime24H(stop.due_time)}
                                    </span>
                                  </div>

                                  <p className="mt-1.5 text-sm font-semibold text-slate-500">
                                    จุดที่ {stop.stop_order} • {stop.destination}
                                  </p>
                                  <p className="mt-0.5 text-xs text-slate-400">
                                    {stop.task_detail}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Company Vehicle Return Action (shown only when vehicle assigned) */}
                  {hasCompanyVehicle && (
                    <div className="mt-4 border-t border-slate-100 pt-3.5">
                      {isVehicleReturned ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-800">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                              <span>คืนรถเรียบร้อยแล้ว</span>
                            </span>
                            {trip.vehicle_id && (
                              <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                {formatVehicleBadgeLabel(trip.vehicle_id, vehicles)}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-medium text-emerald-700 tabular-nums">
                            <span>
                              เลขไมล์คืน:{' '}
                              {linkedBooking?.end_odometer !== null &&
                              linkedBooking?.end_odometer !== undefined
                                ? `${Number(linkedBooking.end_odometer).toLocaleString()} กม.`
                                : '-'}
                            </span>
                            <span>
                              ระดับน้ำมัน: {linkedBooking?.fuel_level || '-'}
                            </span>
                          </div>
                          {linkedBooking?.return_note && (
                            <div className="mt-1 text-[11px] text-emerald-700">
                              หมายเหตุ: {linkedBooking.return_note}
                            </div>
                          )}
                        </div>
                      ) : allStopsCompleted ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReturnVehicle?.(trip, linkedVehicle, linkedBooking)
                          }
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
                        >
                          <Car className="h-4 w-4" />
                          <span>บันทึกคืนรถ</span>
                        </button>
                      ) : (
                        <div>
                          <button
                            type="button"
                            disabled
                            className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-bold text-slate-400"
                          >
                            <Car className="h-4 w-4" />
                            <span>บันทึกคืนรถ</span>
                          </button>
                          <p className="mt-1.5 text-center text-[11px] font-medium text-slate-400">
                            ส่งงานให้ครบทุกจุดเพื่อบันทึกคืนรถ
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
