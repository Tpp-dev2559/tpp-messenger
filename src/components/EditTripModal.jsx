import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Car,
  CheckCircle2,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { supabase } from '../supabaseClient'
import DatePickerField from './DatePickerField'
import TimeInput24 from './TimeInput24'
import MessengerSelectField from './MessengerSelectField'
import { formatTime24H } from '../utils/dateTime'
import {
  fetchOsrmRoadDistanceKm,
  findLocationByName,
  hasValidCoordinates,
} from '../utils/helpers'
import { syncCarBookingForTrip } from '../utils/carBooking'

function makeLocalKey() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`
}

export default function EditTripModal({
  trip,
  locations,
  messengerList = [],
  vehicles = [],
  allVehicles = [],
  staffPin = '',
  isAdmin = false,
  onSaved,
  onClose,
}) {
  const [tripDate, setTripDate] = useState('')
  const [departureTime, setDepartureTime] = useState('')
  const [messengerName, setMessengerName] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [stops, setStops] = useState([])
  const [autoChainOrigin, setAutoChainOrigin] = useState(true)
  const [calculatingIds, setCalculatingIds] = useState({})
  const [saving, setSaving] = useState(false)
  const [errorText, setErrorText] = useState('')

  const osrmSeqRef = useRef({})

  const vehicleOptions = useMemo(() => {
    const list = vehicles.map((v) => ({
      id: v.id,
      label: `${v.name}${v.plate_number ? ` (${v.plate_number})` : ''} — พร้อมใช้งาน`,
    }))
    if (vehicleId && !list.some((v) => v.id === vehicleId)) {
      const fallback = allVehicles.find((v) => v.id === vehicleId)
      if (fallback) {
        list.unshift({
          id: fallback.id,
          label: `${fallback.name}${
            fallback.plate_number ? ` (${fallback.plate_number})` : ''
          } — รถที่จองไว้เดิม`,
        })
      }
    }
    return list
  }, [vehicles, allVehicles, vehicleId])

  useEffect(() => {
    if (!trip) {
      setStops([])
      setVehicleId('')
      setErrorText('')
      return
    }
    setTripDate(trip.trip_date || '')
    const dep = formatTime24H(trip.departure_time)
    setDepartureTime(dep === '-' ? '08:30' : dep)
    setMessengerName(trip.messenger_name || '')
    setVehicleId(trip.vehicle_id || '')
    setStops(
      [...(trip.trip_stops || [])]
        .sort((a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0))
        .map((s) => ({
          localKey: s.id || makeLocalKey(),
          id: s.id || null,
          department: s.department || '',
          task_detail: s.task_detail || '',
          origin: s.origin || '',
          destination: s.destination || '',
          distance_km:
            s.distance_km !== null && s.distance_km !== undefined
              ? String(s.distance_km)
              : '',
          due_time:
            formatTime24H(s.due_time) === '-' ? '' : formatTime24H(s.due_time),
          status: s.status === 'completed' ? 'completed' : 'pending',
          completed_at: s.completed_at || null,
          photo_url: s.photo_url || null,
        })),
    )
    setErrorText('')
    setCalculatingIds({})
  }, [trip])

  const totalDistance = useMemo(
    () =>
      stops.reduce((sum, s) => {
        const val = parseFloat(s.distance_km)
        return sum + (Number.isFinite(val) ? val : 0)
      }, 0),
    [stops],
  )

  if (!trip) return null

  async function triggerOsrmForKey(localKey, originName, destName) {
    const originLoc = findLocationByName(originName, locations)
    const destLoc = findLocationByName(destName, locations)
    if (!hasValidCoordinates(originLoc) || !hasValidCoordinates(destLoc)) return

    const nextSeq = (osrmSeqRef.current[localKey] || 0) + 1
    osrmSeqRef.current[localKey] = nextSeq
    setCalculatingIds((prev) => ({ ...prev, [localKey]: true }))

    try {
      const km = await fetchOsrmRoadDistanceKm(originLoc, destLoc)
      if (osrmSeqRef.current[localKey] !== nextSeq) return
      setStops((prev) =>
        prev.map((s) => (s.localKey === localKey ? { ...s, distance_km: km } : s)),
      )
    } catch {
      // Allow manual edit if OSRM request fails
    } finally {
      if (osrmSeqRef.current[localKey] === nextSeq) {
        setCalculatingIds((prev) => {
          const copy = { ...prev }
          delete copy[localKey]
          return copy
        })
      }
    }
  }

  function applyOriginChainAndRecalc(list, preservedFirstOrigin) {
    const cloned = list.map((item) => ({ ...item }))
    if (cloned.length === 0) return cloned

    if (autoChainOrigin) {
      if (
        preservedFirstOrigin !== undefined &&
        cloned[0].origin !== preservedFirstOrigin
      ) {
        cloned[0].origin = preservedFirstOrigin
        triggerOsrmForKey(
          cloned[0].localKey,
          cloned[0].origin,
          cloned[0].destination,
        )
      }

      for (let i = 1; i < cloned.length; i += 1) {
        const prevDest = cloned[i - 1].destination
        if (cloned[i].origin !== prevDest) {
          cloned[i].origin = prevDest
          triggerOsrmForKey(
            cloned[i].localKey,
            cloned[i].origin,
            cloned[i].destination,
          )
        }
      }
    }
    return cloned
  }

  function handleStopChange(idx, field, value) {
    const next = stops.map((item) => ({ ...item }))
    next[idx][field] = value

    if (autoChainOrigin && field === 'destination' && idx + 1 < next.length) {
      next[idx + 1].origin = value
    }

    setStops(next)

    if (field === 'origin' || field === 'destination') {
      triggerOsrmForKey(
        next[idx].localKey,
        next[idx].origin,
        next[idx].destination,
      )
      if (autoChainOrigin && field === 'destination' && idx + 1 < next.length) {
        triggerOsrmForKey(
          next[idx + 1].localKey,
          next[idx + 1].origin,
          next[idx + 1].destination,
        )
      }
    }
  }

  function handleMoveStop(idx, direction) {
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= stops.length) return
    const firstOrigin = stops[0]?.origin
    const swapped = stops.map((item) => ({ ...item }))
    const temp = swapped[idx]
    swapped[idx] = swapped[targetIdx]
    swapped[targetIdx] = temp

    setStops(applyOriginChainAndRecalc(swapped, firstOrigin))
  }

  function handleAddStopInModal() {
    const lastDest = stops.length > 0 ? stops[stops.length - 1].destination : 'TPP'
    setStops((prev) => [
      ...prev,
      {
        localKey: makeLocalKey(),
        id: null,
        department: '',
        task_detail: '',
        origin: lastDest || 'TPP',
        destination: '',
        distance_km: '',
        due_time: '',
        status: 'pending',
        completed_at: null,
        photo_url: null,
      },
    ])
  }

  function handleRemoveStopInModal(idx) {
    if (stops.length <= 1) return
    const targetStop = stops[idx]
    if (!isAdmin && targetStop.status === 'completed') return
    const firstOrigin = stops[0]?.origin
    const filtered = stops.filter((_, i) => i !== idx)
    setStops(applyOriginChainAndRecalc(filtered, firstOrigin))
  }

  async function handleSave(e) {
    e.preventDefault()
    setErrorText('')

    if (!tripDate || !departureTime || !messengerName.trim()) {
      setErrorText('กรุณากรอกวันที่ เวลาออก และชื่อพนักงานส่งเอกสารให้ครบถ้วน')
      return
    }
    if (stops.length === 0) {
      setErrorText('รอบวิ่งต้องมีอย่างน้อย 1 จุดแวะ')
      return
    }

    for (let i = 0; i < stops.length; i += 1) {
      const s = stops[i]
      if (
        !s.department.trim() ||
        !s.task_detail.trim() ||
        !s.origin.trim() ||
        !s.destination.trim() ||
        s.distance_km === '' ||
        !s.due_time
      ) {
        setErrorText(`กรุณากรอกข้อมูลจุดแวะที่ ${i + 1} ให้ครบทุกช่อง`)
        return
      }
    }

    setSaving(true)
    try {
      const bookingResult = await syncCarBookingForTrip({
        selectedVehicleId: vehicleId || null,
        existingBookingId: trip.car_booking_id || null,
        tripDate,
        departureTime,
        messengerName,
        stops,
        staffPin,
      })

      const originalIds = (trip.trip_stops || []).map((s) => s.id).filter(Boolean)
      const keptIds = new Set(stops.map((s) => s.id).filter(Boolean))
      const removedIds = originalIds.filter((id) => !keptIds.has(id))

      if (removedIds.length > 0) {
        const { error: delError } = await supabase
          .from('trip_stops')
          .delete()
          .in('id', removedIds)
        if (delError) throw delError
      }

      const existingRows = []
      const newRows = []

      stops.forEach((s, idx) => {
        const completedAt =
          s.status === 'completed'
            ? s.completed_at || new Date().toISOString()
            : null

        const basePayload = {
          trip_id: trip.id,
          stop_order: idx + 1,
          department: s.department.trim(),
          task_detail: s.task_detail.trim(),
          origin: s.origin.trim(),
          destination: s.destination.trim(),
          distance_km: Number(s.distance_km),
          due_time: s.due_time,
          status: s.status,
          completed_at: completedAt,
          photo_url: s.photo_url || null,
        }

        if (s.id) {
          existingRows.push({ id: s.id, ...basePayload })
        } else {
          newRows.push(basePayload)
        }
      })

      if (existingRows.length > 0) {
        const { error: upsertError } = await supabase
          .from('trip_stops')
          .upsert(existingRows, { onConflict: 'id' })
        if (upsertError) throw upsertError
      }

      if (newRows.length > 0) {
        const { error: insertError } = await supabase
          .from('trip_stops')
          .insert(newRows)
        if (insertError) throw insertError
      }

      const allDone = stops.every((s) => s.status === 'completed')
      const anyDone = stops.some((s) => s.status === 'completed')
      const nextTripStatus = allDone
        ? 'completed'
        : anyDone
          ? 'in_progress'
          : 'pending'

      const { error: tripError } = await supabase
        .from('trips')
        .update({
          trip_date: tripDate,
          departure_time: departureTime,
          messenger_name: messengerName.trim(),
          status: nextTripStatus,
          vehicle_id: bookingResult.vehicle_id,
          car_booking_id: bookingResult.car_booking_id,
        })
        .eq('id', trip.id)

      if (tripError) throw tripError

      await onSaved(tripDate)
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถบันทึกการแก้ไขรอบวิ่งได้')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/65 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                แก้ไขรอบวิ่ง / รายการจุดแวะ
              </h3>
              <p className="text-xs text-slate-500">
                ปรับเวลาออก เพิ่ม/ลบ/สลับลำดับจุดแวะ หรือแก้สถานะงานได้ทันที
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {errorText && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                {errorText}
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
                <TimeInput24
                  value={departureTime}
                  onChange={setDepartureTime}
                  required
                  className="w-full"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  ชื่อพนักงานส่งเอกสาร *
                </label>
                <MessengerSelectField
                  required
                  value={messengerName}
                  onChange={setMessengerName}
                  messengerList={messengerList}
                  currentAssignedName={trip?.messenger_name || ''}
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Car className="h-3.5 w-3.5 text-blue-600" />
                  <span>ใช้รถส่วนกลาง (จองใน tpp-car อัตโนมัติ)</span>
                </label>
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                >
                  <option value="">
                    ไม่ใช้รถส่วนกลาง (รถจักรยานยนต์ / รถส่งเอกสาร)
                  </option>
                  {vehicleOptions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Stops Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-800">
                  รายการจุดแวะ ({stops.length} จุด)
                </span>
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 tabular-nums">
                  รวม {totalDistance.toFixed(1)} km
                </span>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={autoChainOrigin}
                  onChange={(e) => setAutoChainOrigin(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <Link2 className="h-3.5 w-3.5 text-blue-600" />
                <span>เชื่อมต้นทางจุดถัดไปอัตโนมัติ</span>
              </label>
            </div>

            {/* Stops List */}
            <div className="space-y-3">
              {stops.map((stop, idx) => {
                const isCalc = Boolean(calculatingIds[stop.localKey])
                return (
                  <div
                    key={stop.localKey}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-bold text-slate-800">
                          จุดแวะที่ {idx + 1}
                        </span>
                        {isCalc && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            OSRM...
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStop(idx, -1)}
                          title="เลื่อนขึ้น"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === stops.length - 1}
                          onClick={() => handleMoveStop(idx, 1)}
                          title="เลื่อนลง"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {stops.length > 1 && (isAdmin || stop.status !== 'completed') && (
                          <button
                            type="button"
                            onClick={() => handleRemoveStopInModal(idx)}
                            title="ลบจุดแวะนี้"
                            className="ml-1 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          แผนก *
                        </label>
                        <input
                          type="text"
                          list="department-suggestions"
                          required
                          value={stop.department}
                          onChange={(e) =>
                            handleStopChange(idx, 'department', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        />
                      </div>

                      <div className="lg:col-span-2">
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          รายละเอียดงาน *
                        </label>
                        <input
                          type="text"
                          required
                          value={stop.task_detail}
                          onChange={(e) =>
                            handleStopChange(idx, 'task_detail', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          สถานะ *
                        </label>
                        <select
                          value={stop.status}
                          onChange={(e) =>
                            handleStopChange(idx, 'status', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        >
                          <option value="pending">รอดำเนินการ</option>
                          <option value="completed">เสร็จแล้ว</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          ต้นทาง (origin) *
                        </label>
                        <input
                          type="text"
                          list="locations-list"
                          required
                          value={stop.origin}
                          onChange={(e) =>
                            handleStopChange(idx, 'origin', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          ปลายทาง (destination) *
                        </label>
                        <input
                          type="text"
                          list="locations-list"
                          required
                          value={stop.destination}
                          onChange={(e) =>
                            handleStopChange(idx, 'destination', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        />
                      </div>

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
                            handleStopChange(idx, 'distance_km', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          กำหนดเสร็จ (24 ชม.) *
                        </label>
                        <TimeInput24
                          required
                          compact
                          value={stop.due_time}
                          onChange={(val) =>
                            handleStopChange(idx, 'due_time', val)
                          }
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <button
              type="button"
              onClick={handleAddStopInModal}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
            >
              <Plus className="h-4 w-4" />
              <span>เพิ่มจุดแวะในรอบนี้</span>
            </button>
          </div>

          {/* Modal Footer */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังบันทึก...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>บันทึกการแก้ไขทั้งหมด</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
