import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, Pencil, X } from 'lucide-react'
import { supabase } from '../supabaseClient'
import TimePicker24H from './TimePicker24H'
import { formatTime24H } from '../utils/dateTime'
import {
  fetchOsrmRoadDistanceKm,
  findLocationByName,
  hasValidCoordinates,
} from '../utils/helpers'

export default function EditStopModal({ target, locations, onSaved, onClose }) {
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [calculatingOsrm, setCalculatingOsrm] = useState(false)
  const [errorText, setErrorText] = useState('')
  const osrmSeqRef = useRef(0)

  useEffect(() => {
    if (!target) {
      setForm(null)
      setErrorText('')
      return
    }
    const { stop } = target
    setForm({
      department: stop.department || '',
      task_detail: stop.task_detail || '',
      origin: stop.origin || '',
      destination: stop.destination || '',
      distance_km: stop.distance_km !== null && stop.distance_km !== undefined ? String(stop.distance_km) : '',
      due_time: formatTime24H(stop.due_time) === '-' ? '' : formatTime24H(stop.due_time),
      status: stop.status === 'completed' ? 'completed' : 'pending',
    })
    setErrorText('')
    setCalculatingOsrm(false)
  }, [target])

  if (!target || !form) return null
  const { trip, stop } = target

  async function triggerOsrm(originName, destName) {
    const originLoc = findLocationByName(originName, locations)
    const destLoc = findLocationByName(destName, locations)
    if (!hasValidCoordinates(originLoc) || !hasValidCoordinates(destLoc)) return

    const nextSeq = ++osrmSeqRef.current
    setCalculatingOsrm(true)
    try {
      const km = await fetchOsrmRoadDistanceKm(originLoc, destLoc)
      if (osrmSeqRef.current !== nextSeq) return
      setForm((prev) => (prev ? { ...prev, distance_km: km } : prev))
    } catch {
      // Allow manual entry if OSRM fails
    } finally {
      if (osrmSeqRef.current === nextSeq) {
        setCalculatingOsrm(false)
      }
    }
  }

  function handleFieldChange(field, value) {
    const next = { ...form, [field]: value }
    setForm(next)
    if (field === 'origin' || field === 'destination') {
      triggerOsrm(next.origin, next.destination)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorText('')

    if (
      !form.department.trim() ||
      !form.task_detail.trim() ||
      !form.origin.trim() ||
      !form.destination.trim() ||
      form.distance_km === '' ||
      !form.due_time
    ) {
      setErrorText('กรุณากรอกข้อมูลจุดแวะให้ครบทุกช่อง')
      return
    }

    setSaving(true)
    try {
      const nextCompletedAt =
        form.status === 'completed'
          ? stop.completed_at || new Date().toISOString()
          : null

      const { data: updatedStop, error: stopError } = await supabase
        .from('trip_stops')
        .update({
          department: form.department.trim(),
          task_detail: form.task_detail.trim(),
          origin: form.origin.trim(),
          destination: form.destination.trim(),
          distance_km: Number(form.distance_km),
          due_time: form.due_time,
          status: form.status,
          completed_at: nextCompletedAt,
        })
        .eq('id', stop.id)
        .select()
        .single()

      if (stopError) throw stopError

      let updatedStops = trip.trip_stops.map((s) =>
        s.id === stop.id ? updatedStop : s,
      )

      // If destination changed and there is a following stop, chain its origin & recalculate OSRM
      const currentIdx = updatedStops.findIndex((s) => s.id === stop.id)
      const trimmedNewDest = form.destination.trim()
      if (
        currentIdx !== -1 &&
        currentIdx + 1 < updatedStops.length &&
        updatedStops[currentIdx + 1].origin !== trimmedNewDest
      ) {
        const nextStop = updatedStops[currentIdx + 1]
        let nextDistanceKm = nextStop.distance_km
        const originLoc = findLocationByName(trimmedNewDest, locations)
        const destLoc = findLocationByName(nextStop.destination, locations)
        if (hasValidCoordinates(originLoc) && hasValidCoordinates(destLoc)) {
          try {
            nextDistanceKm = Number(
              await fetchOsrmRoadDistanceKm(originLoc, destLoc),
            )
          } catch {
            // Keep existing distance if OSRM request fails
          }
        }

        const { data: chainedNextStop, error: nextStopErr } = await supabase
          .from('trip_stops')
          .update({
            origin: trimmedNewDest,
            distance_km: nextDistanceKm,
          })
          .eq('id', nextStop.id)
          .select()
          .single()

        if (!nextStopErr && chainedNextStop) {
          updatedStops = updatedStops.map((s) =>
            s.id === nextStop.id ? chainedNextStop : s,
          )
        }
      }

      const allDone =
        updatedStops.length > 0 &&
        updatedStops.every((s) => s.status === 'completed')
      const anyDone = updatedStops.some((s) => s.status === 'completed')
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

      onSaved(trip.id, updatedStops, nextTripStatus)
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถบันทึกการแก้ไขจุดแวะได้')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                แก้ไขจุดแวะที่ {stop.stop_order}
              </h3>
              <p className="text-xs text-slate-500">
                รอบเวลา {formatTime24H(trip.departure_time)} • {trip.messenger_name}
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

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {errorText && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {errorText}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                แผนกผู้ขอใช้บริการ *
              </label>
              <input
                type="text"
                list="department-suggestions"
                required
                value={form.department}
                onChange={(e) => handleFieldChange('department', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                สถานะงาน *
              </label>
              <select
                value={form.status}
                onChange={(e) => handleFieldChange('status', e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              >
                <option value="pending">รอดำเนินการ (pending)</option>
                <option value="completed">เสร็จแล้ว (completed)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                รายละเอียดงาน *
              </label>
              <input
                type="text"
                required
                value={form.task_detail}
                onChange={(e) => handleFieldChange('task_detail', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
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
                value={form.origin}
                onChange={(e) => handleFieldChange('origin', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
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
                value={form.destination}
                onChange={(e) => handleFieldChange('destination', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">
                  ระยะทาง (km) *
                </label>
                {calculatingOsrm && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    OSRM...
                  </span>
                )}
              </div>
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={form.distance_km}
                onChange={(e) => handleFieldChange('distance_km', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                กำหนดเสร็จ (24 ชม.) *
              </label>
              <TimePicker24H
                required
                value={form.due_time}
                onChange={(val) => handleFieldChange('due_time', val)}
                className="w-full justify-center"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังบันทึก...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>บันทึกการแก้ไข</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
