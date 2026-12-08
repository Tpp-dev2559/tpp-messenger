import { useEffect, useState } from 'react'
import {
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  FileText,
  Fuel,
  Loader2,
  MapPin,
  Phone,
  User,
  X,
} from 'lucide-react'
import { formatTime24H } from '../utils/dateTime'
import { buildCarBookingTimeRange } from '../utils/carBooking'

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
]

const FUEL_LEVEL_OPTIONS = [
  { value: 'E', title: 'E', subtitle: 'ไฟเตือน / แดง' },
  { value: '1/4', title: '1/4', subtitle: '1 ส่วน 4' },
  { value: '1/2', title: '1/2', subtitle: 'ครึ่งถัง' },
  { value: '3/4', title: '3/4', subtitle: '3 ส่วน 4' },
  { value: 'F', title: 'F', subtitle: 'เต็มถัง' },
]

function formatThaiShortDate(dateObj) {
  const day = dateObj.getDate()
  const monthLabel = THAI_SHORT_MONTHS[dateObj.getMonth()] || ''
  return `${day} ${monthLabel}`
}

function formatThaiBookingRange(startIso, endIso) {
  if (!startIso || !endIso) return '-'
  const startDate = new Date(startIso)
  const endDate = new Date(endIso)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return '-'
  }

  const startDay = formatThaiShortDate(startDate)
  const endDay = formatThaiShortDate(endDate)
  const startTime = formatTime24H(startDate)
  const endTime = formatTime24H(endDate)

  if (startDay === endDay) {
    return `${startDay} ${startTime} - ${endTime} น.`
  }
  return `${startDay} ${startTime} - ${endDay} ${endTime} น.`
}

export default function ReturnVehicleModal({
  target,
  onConfirm,
  onClose,
}) {
  const [endOdometer, setEndOdometer] = useState('')
  const [fuelLevel, setFuelLevel] = useState('3/4')
  const [returnNote, setReturnNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorText, setErrorText] = useState('')

  useEffect(() => {
    if (!target) return
    const currentOdo = Number(target.vehicle?.current_odometer) || 0
    setEndOdometer(String(currentOdo))
    setFuelLevel('3/4')
    setReturnNote('')
    setErrorText('')
    setSubmitting(false)
  }, [target])

  if (!target) return null
  const { trip, vehicle, booking } = target

  const currentOdometer = Number(vehicle?.current_odometer) || 0
  const vehicleTitle = vehicle
    ? `${vehicle.name}${vehicle.plate_number ? ` (${vehicle.plate_number})` : ''}`
    : 'รถส่วนกลาง'

  const stops = trip?.trip_stops || []
  const fallbackRange = buildCarBookingTimeRange(
    trip?.trip_date,
    trip?.departure_time,
    stops,
  )
  const dateRangeText = formatThaiBookingRange(
    booking?.start_time || fallbackRange.start_time,
    booking?.end_time || fallbackRange.end_time,
  )

  const uniqueDestinations = Array.from(
    new Set(stops.map((s) => (s.destination || '').trim()).filter(Boolean)),
  ).join(', ')

  const displayDestination =
    booking?.destination || uniqueDestinations || 'ตามแผนวิ่งงานส่งเอกสาร'
  const displayPurpose =
    booking?.purpose ||
    `วิ่งส่งเอกสาร (${stops.length} จุดแวะ) - ${
      trip?.messenger_name || 'พนักงานส่งเอกสาร'
    }`
  const displayBooker =
    booking?.booker_name || trip?.messenger_name || 'ธุรการ (ผ่าน TPP Messenger)'
  const displayDepartment =
    booking?.department || stops[0]?.department || 'ธุรการ / ส่งเอกสาร'
  const displayPhoneExt = booking?.phone_ext || 'ธุรการ'
  const driverLabel = booking?.driver_type === 'chauffeur' ? 'มีคนขับ' : 'ขับเอง'

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorText('')

    const parsedOdo = Number(endOdometer)
    if (
      endOdometer === '' ||
      !Number.isFinite(parsedOdo) ||
      parsedOdo < currentOdometer
    ) {
      setErrorText(
        `เลขไมล์ตอนคืนรถต้องมากกว่าหรือเท่ากับไมล์เดิม (${currentOdometer.toLocaleString()} กม.)`,
      )
      return
    }

    setSubmitting(true)
    try {
      await onConfirm({
        trip,
        vehicle,
        booking,
        endOdometer: parsedOdo,
        fuelLevel,
        returnNote,
      })
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถบันทึกข้อมูลการคืนรถได้')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/65 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                รายละเอียดการจองรถยนต์
              </h3>
              <p className="text-xs font-medium text-slate-500">{vehicleTitle}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Booking Info Card */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 tabular-nums">
                  <CalendarClock className="h-4 w-4 text-blue-600" />
                  <span>{dateRangeText}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-700">
                    จากระบบแมสเซ็นเจอร์
                  </span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                    ยืนยันแล้ว
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-700">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span>
                    <strong className="text-slate-900">สถานที่ปลายทาง:</strong>{' '}
                    {displayDestination}
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>
                    <strong className="text-slate-900">วัตถุประสงค์:</strong>{' '}
                    {displayPurpose}
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>
                    <strong className="text-slate-900">ผู้จอง:</strong>{' '}
                    {displayBooker} • {driverLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    {displayDepartment}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    โทร. {displayPhoneExt}
                  </span>
                </div>
              </div>
            </div>

            {/* Emerald Return Form Section */}
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-emerald-900">
                  บันทึกข้อมูลการคืนรถยนต์
                </h4>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  ย้อนกลับ
                </button>
              </div>

              {errorText && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {errorText}
                </div>
              )}

              {/* End Odometer */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    เลขไมล์ตอนคืนรถ (กม.) *
                  </label>
                  <span className="text-[11px] font-semibold text-emerald-800 tabular-nums">
                    ไมล์เดิม: {currentOdometer.toLocaleString()} กม.
                  </span>
                </div>
                <input
                  type="number"
                  min={currentOdometer}
                  step="1"
                  required
                  disabled={submitting}
                  value={endOdometer}
                  onChange={(e) => {
                    setEndOdometer(e.target.value)
                    setErrorText('')
                  }}
                  className="w-full rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-base font-bold text-slate-900 tabular-nums focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* Fuel Level 5-Column Grid */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Fuel className="h-3.5 w-3.5 text-emerald-700" />
                  <span>ระดับน้ำมันคงเหลือ</span>
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {FUEL_LEVEL_OPTIONS.map((opt) => {
                    const selected = fuelLevel === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={submitting}
                        onClick={() => setFuelLevel(opt.value)}
                        className={`flex flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition active:scale-95 disabled:opacity-60 ${
                          selected
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <span className="text-xs font-extrabold">{opt.title}</span>
                        <span
                          className={`mt-0.5 text-[10px] leading-tight ${
                            selected ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          {opt.subtitle}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Return Note */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-800">
                  หมายเหตุสภาพรถ / แจ้งซ่อมบำรุง (ถ้ามี)
                </label>
                <input
                  type="text"
                  disabled={submitting}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="เช่น ปกติเรียบร้อย / ยางอ่อน / ถึงกำหนดเช็คระยะ"
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังบันทึกคืนรถ...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>ยืนยันการคืนรถ</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
