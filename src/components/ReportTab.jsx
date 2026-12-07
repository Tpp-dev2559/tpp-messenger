import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Building2,
  Camera,
  Download,
  Filter,
  Fuel,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react'
import { supabase } from '../supabaseClient'
import DatePickerField from './DatePickerField'
import {
  formatDateDDMMYYYY,
  formatMonthMMYYYY,
  formatTime24H,
  getLocalCurrentMonthString,
  getLocalTodayString,
  getMonthDateBounds,
} from '../utils/dateTime'
import { exportReportToCsv, formatCurrencyTHB } from '../utils/helpers'

const MONTHS_TH = [
  { value: '01', label: '01 - มกราคม' },
  { value: '02', label: '02 - กุมภาพันธ์' },
  { value: '03', label: '03 - มีนาคม' },
  { value: '04', label: '04 - เมษายน' },
  { value: '05', label: '05 - พฤษภาคม' },
  { value: '06', label: '06 - มิถุนายน' },
  { value: '07', label: '07 - กรกฎาคม' },
  { value: '08', label: '08 - สิงหาคม' },
  { value: '09', label: '09 - กันยายน' },
  { value: '10', label: '10 - ตุลาคม' },
  { value: '11', label: '11 - พฤศจิกายน' },
  { value: '12', label: '12 - ธันวาคม' },
]

export default function ReportTab({
  selectedDate,
  fuelRate,
  messengerList,
  canManageTrips,
  canDeleteTrip,
  canDeleteStop,
  deletingTripId,
  deletingStopId,
  refreshSignal,
  onEditTrip,
  onDeleteTrip,
  onEditStop,
  onDeleteStop,
  onPreviewPhoto,
}) {
  const [filterMode, setFilterMode] = useState('daily')
  const [singleDate, setSingleDate] = useState(selectedDate || getLocalTodayString)
  const [startDate, setStartDate] = useState(selectedDate || getLocalTodayString)
  const [endDate, setEndDate] = useState(selectedDate || getLocalTodayString)
  const [yearMonth, setYearMonth] = useState(getLocalCurrentMonthString)

  const [messengerFilter, setMessengerFilter] = useState('ALL')
  const [departmentFilter, setDepartmentFilter] = useState('ALL')

  const [reportTrips, setReportTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorText, setErrorText] = useState('')

  useEffect(() => {
    if (selectedDate) {
      setSingleDate(selectedDate)
    }
  }, [selectedDate])

  const activeRange = useMemo(() => {
    if (filterMode === 'daily') {
      return { start: singleDate, end: singleDate }
    }
    if (filterMode === 'range') {
      if (startDate && endDate && startDate > endDate) {
        return { start: endDate, end: startDate }
      }
      return { start: startDate, end: endDate }
    }
    const bounds = getMonthDateBounds(yearMonth)
    return { start: bounds.startDate, end: bounds.endDate }
  }, [filterMode, singleDate, startDate, endDate, yearMonth])

  const fetchReportTrips = useCallback(async () => {
    if (!activeRange.start || !activeRange.end) return
    setLoading(true)
    setErrorText('')
    try {
      const { data, error } = await supabase
        .from('trips')
        .select('*, trip_stops(*)')
        .gte('trip_date', activeRange.start)
        .lte('trip_date', activeRange.end)
        .order('trip_date', { ascending: true })
        .order('departure_time', { ascending: true })

      if (error) throw error

      const normalized = (data || []).map((trip) => ({
        ...trip,
        trip_stops: [...(trip.trip_stops || [])].sort(
          (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0),
        ),
      }))
      setReportTrips(normalized)
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถโหลดข้อมูลรายงานได้')
    } finally {
      setLoading(false)
    }
  }, [activeRange.start, activeRange.end])

  useEffect(() => {
    fetchReportTrips()
  }, [fetchReportTrips, refreshSignal])

  const messengerOptions = useMemo(() => {
    const set = new Set(messengerList)
    for (const trip of reportTrips) {
      if (trip.messenger_name) set.add(trip.messenger_name)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))
  }, [messengerList, reportTrips])

  const departmentOptions = useMemo(() => {
    const set = new Set()
    for (const trip of reportTrips) {
      for (const stop of trip.trip_stops) {
        if (stop.department) set.add(stop.department)
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))
  }, [reportTrips])

  const filteredTrips = useMemo(() => {
    return reportTrips
      .filter((trip) =>
        messengerFilter === 'ALL'
          ? true
          : (trip.messenger_name || '') === messengerFilter,
      )
      .map((trip) => {
        if (departmentFilter === 'ALL') return trip
        return {
          ...trip,
          trip_stops: trip.trip_stops.filter(
            (s) => (s.department || '') === departmentFilter,
          ),
        }
      })
      .filter((trip) =>
        departmentFilter === 'ALL' ? true : trip.trip_stops.length > 0,
      )
  }, [reportTrips, messengerFilter, departmentFilter])

  const reportSummary = useMemo(() => {
    let totalStops = 0
    let completedStops = 0
    let totalDistance = 0
    const byMessengerMap = new Map()
    const byDepartmentMap = new Map()

    for (const trip of filteredTrips) {
      const mName = trip.messenger_name || 'ไม่ระบุชื่อพนักงาน'
      if (!byMessengerMap.has(mName)) {
        byMessengerMap.set(mName, {
          name: mName,
          trips: 0,
          stops: 0,
          completed: 0,
          distance: 0,
        })
      }
      const mEntry = byMessengerMap.get(mName)
      mEntry.trips += 1

      for (const stop of trip.trip_stops) {
        const km = Number(stop.distance_km) || 0
        const isDone = stop.status === 'completed'

        totalStops += 1
        if (isDone) completedStops += 1
        totalDistance += km

        mEntry.stops += 1
        if (isDone) mEntry.completed += 1
        mEntry.distance += km

        const deptName = stop.department || 'ไม่ระบุแผนก'
        if (!byDepartmentMap.has(deptName)) {
          byDepartmentMap.set(deptName, {
            name: deptName,
            stops: 0,
            completed: 0,
            distance: 0,
          })
        }
        const dEntry = byDepartmentMap.get(deptName)
        dEntry.stops += 1
        if (isDone) dEntry.completed += 1
        dEntry.distance += km
      }
    }

    const byMessenger = Array.from(byMessengerMap.values())
      .map((row) => ({ ...row, fuelCost: row.distance * fuelRate }))
      .sort((a, b) => b.distance - a.distance)

    const byDepartment = Array.from(byDepartmentMap.values())
      .map((row) => ({ ...row, fuelCost: row.distance * fuelRate }))
      .sort((a, b) => b.distance - a.distance)

    return {
      totalTrips: filteredTrips.length,
      totalStops,
      completedStops,
      totalDistance,
      estimatedFuelCost: totalDistance * fuelRate,
      byMessenger,
      byDepartment,
    }
  }, [filteredTrips, fuelRate])

  const periodLabel = useMemo(() => {
    if (filterMode === 'daily') {
      return `ประจำวันที่ ${formatDateDDMMYYYY(activeRange.start)}`
    }
    if (filterMode === 'range') {
      return `ช่วงวันที่ ${formatDateDDMMYYYY(activeRange.start)} - ${formatDateDDMMYYYY(
        activeRange.end,
      )}`
    }
    return `สรุปรายเดือน ${formatMonthMMYYYY(yearMonth)}`
  }, [filterMode, activeRange, yearMonth])

  function handleExportCsv() {
    const suffix =
      filterMode === 'daily'
        ? activeRange.start
        : filterMode === 'range'
          ? `${activeRange.start}_to_${activeRange.end}`
          : yearMonth
    exportReportToCsv({
      trips: filteredTrips,
      fuelRate,
      fileName: `tpp-messenger-report-${suffix}.csv`,
    })
  }

  const [selectedYear, selectedMonth] = yearMonth.split('-')
  const currentYearNum = new Date().getFullYear()
  const yearOptions = Array.from({ length: 7 }, (_, i) =>
    String(currentYearNum - 2 + i),
  )

  return (
    <div className="space-y-6">
      {/* Filter & Summary Control Bar */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4">
          {/* Row 1: Mode Switcher + Date Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setFilterMode('daily')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    filterMode === 'daily'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  รายวัน
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('range')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    filterMode === 'range'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ช่วงวันที่
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('monthly')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    filterMode === 'monthly'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  รายเดือน
                </button>
              </div>

              {filterMode === 'daily' && (
                <DatePickerField
                  value={singleDate}
                  onChange={setSingleDate}
                  className="py-1.5"
                />
              )}

              {filterMode === 'range' && (
                <div className="flex flex-wrap items-center gap-2">
                  <DatePickerField
                    value={startDate}
                    onChange={setStartDate}
                    className="py-1.5"
                  />
                  <span className="text-xs font-bold text-slate-400">ถึง</span>
                  <DatePickerField
                    value={endDate}
                    onChange={setEndDate}
                    className="py-1.5"
                  />
                </div>
              )}

              {filterMode === 'monthly' && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="เลือกเดือน"
                    value={selectedMonth}
                    onChange={(e) => setYearMonth(`${selectedYear}-${e.target.value}`)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  >
                    {MONTHS_TH.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="เลือกปี ค.ศ."
                    value={selectedYear}
                    onChange={(e) => setYearMonth(`${e.target.value}-${selectedMonth}`)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                  >
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={fetchReportTrips}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>รีเฟรช</span>
              </button>
            </div>

            {/* Messenger & Department Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <select
                  aria-label="กรองตามพนักงาน"
                  value={messengerFilter}
                  onChange={(e) => setMessengerFilter(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">พนักงาน: ทั้งหมด</option>
                  {messengerOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                <select
                  aria-label="กรองตามแผนก"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">แผนก: ทั้งหมด</option>
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Row 2: KPI Summary Pills */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">รอบวิ่ง</div>
              <div className="text-base font-bold text-slate-900 tabular-nums">
                {reportSummary.totalTrips} รอบ
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-emerald-700">ส่งงานแล้ว</div>
              <div className="text-base font-bold text-emerald-800 tabular-nums">
                {reportSummary.completedStops}/{reportSummary.totalStops} จุด
              </div>
            </div>
            <div className="rounded-xl bg-blue-50 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-blue-700">ระยะทางรวม</div>
              <div className="text-base font-bold text-blue-800 tabular-nums">
                {reportSummary.totalDistance.toFixed(1)} km
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 px-3.5 py-2.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <Fuel className="h-3 w-3" />
                <span>ค่าน้ำมัน ({fuelRate.toFixed(2)} บ./กม.)</span>
              </div>
              <div className="text-base font-bold text-amber-900 tabular-nums">
                {formatCurrencyTHB(reportSummary.estimatedFuelCost)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {errorText && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {errorText}
        </div>
      )}

      {/* Main Report Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 print-container">
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              แบบรายงานการปฏิบัติงานและระยะทางพนักงานส่งเอกสาร (TPP Messenger)
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
              {periodLabel} | จำนวน {reportSummary.totalTrips} รอบวิ่ง (
              {reportSummary.totalStops} จุดแวะ) | ระยะทางรวม{' '}
              <span className="font-semibold text-slate-900">
                {reportSummary.totalDistance.toFixed(1)} km
              </span>{' '}
              | ค่าน้ำมันประมาณการ{' '}
              <span className="font-semibold text-emerald-700">
                {formatCurrencyTHB(reportSummary.estimatedFuelCost)}
              </span>
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || filteredTrips.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Export Excel (.csv)</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              <span>พิมพ์ตารางรายงาน</span>
            </button>
          </div>
        </div>

        {/* Summary Breakdown Mini-Tables (Range / Monthly view) */}
        {!loading && filterMode !== 'daily' && filteredTrips.length > 0 && (
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* By Messenger */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800">
                <Users className="h-3.5 w-3.5 text-blue-600" />
                <span>สรุปแยกตามพนักงาน (By Messenger)</span>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-600">
                    <th className="px-3 py-2 text-left font-semibold">พนักงาน</th>
                    <th className="px-2 py-2 text-center font-semibold">รอบ</th>
                    <th className="px-2 py-2 text-center font-semibold">เสร็จ/จุด</th>
                    <th className="px-3 py-2 text-right font-semibold">ระยะทาง</th>
                    <th className="px-3 py-2 text-right font-semibold">ค่าน้ำมัน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportSummary.byMessenger.map((row) => (
                    <tr key={row.name}>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {row.name}
                      </td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        {row.trips}
                      </td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        {row.completed}/{row.stops}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">
                        {row.distance.toFixed(1)} km
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                        {formatCurrencyTHB(row.fuelCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* By Department */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800">
                <Building2 className="h-3.5 w-3.5 text-blue-600" />
                <span>สรุปแยกตามแผนก (By Department)</span>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-600">
                    <th className="px-3 py-2 text-left font-semibold">แผนกผู้ใช้บริการ</th>
                    <th className="px-2 py-2 text-center font-semibold">จำนวนจุด</th>
                    <th className="px-3 py-2 text-right font-semibold">ระยะทาง</th>
                    <th className="px-3 py-2 text-right font-semibold">ค่าน้ำมัน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportSummary.byDepartment.map((row) => (
                    <tr key={row.name}>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {row.name}
                      </td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        {row.stops}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">
                        {row.distance.toFixed(1)} km
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                        {formatCurrencyTHB(row.fuelCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Report Table */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-14 text-slate-500">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-blue-600" />
            <p className="text-sm font-medium">กำลังโหลดข้อมูลตารางรายงาน...</p>
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            ไม่มีข้อมูลการวิ่งงานในเงื่อนไขที่เลือก ({periodLabel})
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="w-[95px] border border-slate-300 px-2 py-2.5 font-bold whitespace-nowrap">
                    วันที่
                  </th>
                  <th className="w-[115px] border border-slate-300 px-2 py-2.5 font-bold whitespace-nowrap">
                    เวลาออก
                  </th>
                  <th className="w-[12%] min-w-[100px] border border-slate-300 px-2 py-2.5 font-bold whitespace-nowrap">
                    แผนก
                  </th>
                  <th className="w-[20%] min-w-[170px] border border-slate-300 px-2.5 py-2.5 font-bold">
                    รายละเอียดงาน
                  </th>
                  <th className="w-[26%] min-w-[220px] border border-slate-300 px-2.5 py-2.5 font-bold">
                    สถานที่
                  </th>
                  <th className="w-[85px] border border-slate-300 px-2 py-2.5 text-right font-bold whitespace-nowrap">
                    ระยะทาง (km)
                  </th>
                  <th className="w-[80px] border border-slate-300 px-2 py-2.5 text-center font-bold whitespace-nowrap">
                    กำหนดเสร็จ
                  </th>
                  <th className="w-[125px] border border-slate-300 px-2 py-2.5 text-center font-bold whitespace-nowrap">
                    สถานะ/เวลาจริง
                  </th>
                  {canManageTrips && (
                    <th className="no-print w-[75px] border border-slate-300 px-2 py-2.5 text-center font-bold whitespace-nowrap">
                      จัดการ
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredTrips.map((trip) => {
                  const stops = trip.trip_stops
                  if (stops.length === 0) {
                    return (
                      <tr key={trip.id} className="hover:bg-slate-50">
                        <td className="w-[95px] border border-slate-300 px-2 py-2 whitespace-nowrap tabular-nums">
                          {formatDateDDMMYYYY(trip.trip_date)}
                        </td>
                        <td className="w-[115px] border border-slate-300 px-2 py-2 whitespace-nowrap tabular-nums">
                          <div>{formatTime24H(trip.departure_time)}</div>
                          <div className="text-[11px] text-slate-500">
                            {trip.messenger_name}
                          </div>
                          {canManageTrips && (
                            <div className="no-print mt-1.5 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditTrip(trip)}
                                className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                              >
                                <Pencil className="h-2.5 w-2.5" />
                                <span>แก้ไข</span>
                              </button>
                              {canDeleteTrip(trip) && (
                                <button
                                  type="button"
                                  disabled={deletingTripId === trip.id}
                                  onClick={() => onDeleteTrip(trip)}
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
                          className="border border-slate-300 px-2.5 py-2 text-center text-slate-400"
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
                              className="w-[95px] border border-slate-300 bg-white px-2 py-2 font-medium whitespace-nowrap tabular-nums"
                            >
                              {formatDateDDMMYYYY(trip.trip_date)}
                            </td>
                            <td
                              rowSpan={stops.length}
                              className="w-[115px] border border-slate-300 bg-white px-2 py-2 whitespace-nowrap tabular-nums"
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
                                    onClick={() => onEditTrip(trip)}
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
                                      onClick={() => onDeleteTrip(trip)}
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
                        <td className="w-[12%] min-w-[100px] border border-slate-300 px-2 py-2 whitespace-nowrap">
                          {stop.department}
                        </td>
                        <td className="w-[20%] min-w-[170px] border border-slate-300 px-2.5 py-2 break-words">
                          <span className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            #{stop.stop_order}
                          </span>
                          {stop.task_detail}
                        </td>
                        <td className="w-[26%] min-w-[220px] border border-slate-300 px-2.5 py-2 break-words">
                          {stop.origin} → {stop.destination}
                        </td>
                        <td className="w-[85px] border border-slate-300 px-2 py-2 text-right font-medium whitespace-nowrap tabular-nums">
                          {Number(stop.distance_km).toFixed(1)}
                        </td>
                        <td className="w-[80px] border border-slate-300 px-2 py-2 text-center whitespace-nowrap tabular-nums">
                          {formatTime24H(stop.due_time)}
                        </td>
                        <td className="w-[125px] border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                          {isDone ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums">
                                เสร็จแล้ว{completedTime ? ` (${completedTime})` : ''}
                              </span>
                              {stop.photo_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPreviewPhoto({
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
                          <td className="no-print w-[75px] border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditStop(trip, stop)}
                                title="แก้ไขจุดแวะนี้"
                                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {canDeleteStop(stop) && (
                                <button
                                  type="button"
                                  disabled={deletingStopId === stop.id}
                                  onClick={() => onDeleteStop(trip, stop)}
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
                    className="border border-slate-300 px-2.5 py-2.5 text-right"
                  >
                    รวมทั้งหมด ({reportSummary.totalTrips} รอบวิ่ง /{' '}
                    {reportSummary.totalStops} จุดแวะ)
                  </td>
                  <td className="w-[85px] border border-slate-300 px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                    <div>{reportSummary.totalDistance.toFixed(1)} km</div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      {formatCurrencyTHB(reportSummary.estimatedFuelCost)}
                    </div>
                  </td>
                  <td colSpan={2} className="border border-slate-300 px-2 py-2.5 text-center">
                    <div>
                      สำเร็จ {reportSummary.completedStops}/{reportSummary.totalStops} งาน
                    </div>
                    <div className="text-[11px] font-medium text-slate-600 tabular-nums">
                      อัตรา {fuelRate.toFixed(2)} บ./กม.
                    </div>
                  </td>
                  {canManageTrips && (
                    <td className="no-print w-[75px] border border-slate-300 px-2 py-2.5" />
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
