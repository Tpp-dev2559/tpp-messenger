import { supabase } from '../supabaseClient'

export const CAR_OVERLAP_ERROR_MESSAGE =
  'ไม่สามารถจองรถคันนี้ได้ เนื่องจากมีผู้จองใช้งานในช่วงเวลาดังกล่าวในระบบจองรถ (tpp-car) แล้ว'

function normalizeHHmm(rawTime) {
  const match = String(rawTime || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match) return ''
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return ''
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function formatMsAsBangkokIso(epochMs) {
  // Shift +7 hours into UTC getters to format as YYYY-MM-DDTHH:mm:00+07:00 reliably
  const bkk = new Date(epochMs + 7 * 60 * 60 * 1000)
  const year = bkk.getUTCFullYear()
  const month = String(bkk.getUTCMonth() + 1).padStart(2, '0')
  const day = String(bkk.getUTCDate()).padStart(2, '0')
  const hour = String(bkk.getUTCHours()).padStart(2, '0')
  const minute = String(bkk.getUTCMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hour}:${minute}:00+07:00`
}

/**
 * Builds Bangkok (+07:00) start_time and end_time ISO strings ensuring end_time > start_time.
 */
export function buildCarBookingTimeRange(tripDate, departureTime, stops = []) {
  const depHHmm = normalizeHHmm(departureTime) || '08:30'
  const startTime = `${tripDate}T${depHHmm}:00+07:00`
  const depMinutes = toMinutes(depHHmm)

  let latestDueMinutes = -1
  let latestDueHHmm = ''

  for (const stop of stops) {
    const due = normalizeHHmm(stop?.due_time)
    if (!due) continue
    const mins = toMinutes(due)
    if (mins > latestDueMinutes) {
      latestDueMinutes = mins
      latestDueHHmm = due
    }
  }

  let endTime
  if (latestDueHHmm && latestDueMinutes > depMinutes) {
    endTime = `${tripDate}T${latestDueHHmm}:00+07:00`
  } else {
    const startMs = new Date(startTime).getTime()
    const fallbackMs = Number.isFinite(startMs)
      ? startMs + 2 * 60 * 60 * 1000
      : Date.now() + 2 * 60 * 60 * 1000
    endTime = formatMsAsBangkokIso(fallbackMs)
  }

  return { start_time: startTime, end_time: endTime }
}

/**
 * Builds the NOT NULL payload required by shared car_bookings table.
 */
export function buildCarBookingPayload({
  vehicleId,
  tripDate,
  departureTime,
  messengerName,
  stops = [],
  staffPin = '',
}) {
  const { start_time, end_time } = buildCarBookingTimeRange(
    tripDate,
    departureTime,
    stops,
  )

  const trimmedMessenger = (messengerName || '').trim()
  const firstDepartment = (stops[0]?.department || '').trim()
  const uniqueDestinations = Array.from(
    new Set(
      stops.map((s) => (s?.destination || '').trim()).filter(Boolean),
    ),
  )

  const pinCode = /^\d{4}$/.test(String(staffPin || '').trim())
    ? String(staffPin).trim()
    : '0000'

  return {
    vehicle_id: vehicleId,
    start_time,
    end_time,
    department: firstDepartment || 'ธุรการ / ส่งเอกสาร',
    booker_name: trimmedMessenger || 'ธุรการ (ผ่าน TPP Messenger)',
    phone_ext: 'ธุรการ',
    pin_code: pinCode,
    destination: uniqueDestinations.join(', ') || 'ตามแผนวิ่งงานส่งเอกสาร',
    purpose: `วิ่งส่งเอกสาร (${stops.length} จุดแวะ) - ${
      trimmedMessenger || 'พนักงานส่งเอกสาร'
    }`,
    driver_type: 'self',
    source_app: 'tpp-messenger',
    status: 'confirmed',
  }
}

export function isCarBookingOverlapError(error) {
  if (!error) return false
  if (String(error.code || '') === '23P01') return true
  const text = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`
  return /prevent_overlapping_car_bookings|overlap|conflicting key/i.test(text)
}

export function formatVehicleBadgeLabel(vehicleId, vehicles = []) {
  if (!vehicleId) return ''
  const found = vehicles.find((v) => v.id === vehicleId)
  if (!found) return 'ใช้รถส่วนกลาง'
  return found.plate_number
    ? `${found.name} (${found.plate_number})`
    : found.name
}

/**
 * Fetches active/completed tpp-car bookings overlapping a specific local date (YYYY-MM-DD).
 */
export async function fetchVehicleBookingsForDate(vehicleId, tripDate) {
  if (!vehicleId || vehicleId === 'none' || !tripDate) return []
  const dayStart = `${tripDate}T00:00:00+07:00`
  const dayEnd = `${tripDate}T23:59:59+07:00`

  const { data, error } = await supabase
    .from('car_bookings')
    .select('id, start_time, end_time, department, booker_name, status')
    .eq('vehicle_id', vehicleId)
    .in('status', ['pending', 'confirmed', 'completed'])
    .lte('start_time', dayEnd)
    .gte('end_time', dayStart)
    .order('start_time', { ascending: true })

  if (error) throw error
  return data || []
}

/**
 * Completes a linked car_bookings return record and advances vehicle odometer when higher.
 */
export async function completeCarBookingReturn({
  trip,
  vehicle,
  booking,
  endOdometer,
  fuelLevel,
  returnNote,
}) {
  const prevOdometer = Number(vehicle?.current_odometer) || 0
  const finalOdometer = Number(endOdometer)
  const startOdometer = booking?.start_odometer ?? prevOdometer
  const bookingId = trip?.car_booking_id || booking?.id || null

  let updatedBooking = null

  if (bookingId) {
    const { data, error: bookingError } = await supabase
      .from('car_bookings')
      .update({
        status: 'completed',
        start_odometer: startOdometer,
        end_odometer: finalOdometer,
        fuel_level: fuelLevel,
        return_note: (returnNote || '').trim() || null,
      })
      .eq('id', bookingId)
      .select()
      .single()

    if (bookingError) throw bookingError
    updatedBooking = data
  }

  const targetVehicleId = trip?.vehicle_id || vehicle?.id
  if (targetVehicleId && finalOdometer > prevOdometer) {
    const { error: vehicleError } = await supabase
      .from('car_vehicles')
      .update({ current_odometer: finalOdometer })
      .eq('id', targetVehicleId)

    if (vehicleError) throw vehicleError
  }

  return {
    updatedBooking,
    finalOdometer,
    odometerUpdated: Boolean(targetVehicleId && finalOdometer > prevOdometer),
  }
}

/**
 * Cancels a linked car_bookings record (used when clearing vehicle or deleting a trip).
 */
export async function cancelCarBooking(carBookingId) {
  if (!carBookingId) return
  const { error } = await supabase
    .from('car_bookings')
    .update({ status: 'cancelled' })
    .eq('id', carBookingId)
  if (error) throw error
}

/**
 * Creates, updates, or cancels a linked car_bookings row and returns { vehicle_id, car_booking_id }.
 * Translates PostgreSQL 23P01 exclusion conflicts into a clear Thai error message.
 */
export async function syncCarBookingForTrip({
  selectedVehicleId,
  existingBookingId = null,
  tripDate,
  departureTime,
  messengerName,
  stops,
  staffPin,
}) {
  const nextVehicleId = selectedVehicleId || null

  // Cleared vehicle selection -> cancel old booking if it exists
  if (!nextVehicleId) {
    if (existingBookingId) {
      await cancelCarBooking(existingBookingId)
    }
    return { vehicle_id: null, car_booking_id: null }
  }

  const payload = buildCarBookingPayload({
    vehicleId: nextVehicleId,
    tripDate,
    departureTime,
    messengerName,
    stops,
    staffPin,
  })

  try {
    if (existingBookingId) {
      const { data: updated, error: updateError } = await supabase
        .from('car_bookings')
        .update(payload)
        .eq('id', existingBookingId)
        .select('id')
        .maybeSingle()

      if (updateError) throw updateError
      if (updated?.id) {
        return { vehicle_id: nextVehicleId, car_booking_id: updated.id }
      }
    }

    const { data: inserted, error: insertError } = await supabase
      .from('car_bookings')
      .insert(payload)
      .select('id')
      .single()

    if (insertError) throw insertError
    return { vehicle_id: nextVehicleId, car_booking_id: inserted.id }
  } catch (err) {
    if (isCarBookingOverlapError(err)) {
      throw new Error(CAR_OVERLAP_ERROR_MESSAGE)
    }
    throw err
  }
}
