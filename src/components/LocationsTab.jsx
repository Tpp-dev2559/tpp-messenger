import { useRef, useState } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { supabase } from '../supabaseClient'
import {
  expandGoogleMapsUrl,
  hasValidCoordinates,
  isShortGoogleMapsUrl,
  parseGoogleMapsUrl,
} from '../utils/helpers'

export default function LocationsTab({
  sortedLocations,
  loadingLocations,
  loadingTppDistances,
  onRefresh,
  onLocationAdded,
  onLocationUpdated,
  onLocationDeleted,
}) {
  const [editingLocation, setEditingLocation] = useState(null)
  const [newLocationName, setNewLocationName] = useState('')
  const [newLocationLat, setNewLocationLat] = useState('')
  const [newLocationLng, setNewLocationLng] = useState('')
  const [savingLocation, setSavingLocation] = useState(false)
  const [deletingLocationId, setDeletingLocationId] = useState(null)
  const [locationFeedback, setLocationFeedback] = useState({ type: '', text: '' })

  const [placeQuery, setPlaceQuery] = useState('')
  const [searchingPlace, setSearchingPlace] = useState(false)
  const [placeResults, setPlaceResults] = useState([])
  const [mapsUrlInput, setMapsUrlInput] = useState('')
  const [mapsUrlStatus, setMapsUrlStatus] = useState({ type: '', text: '' })
  const [resolvingMapsUrl, setResolvingMapsUrl] = useState(false)
  const mapsUrlSeqRef = useRef(0)
  const formCardRef = useRef(null)

  async function handleSearchNominatim() {
    const query = placeQuery.trim()
    if (!query) return
    setSearchingPlace(true)
    setLocationFeedback({ type: '', text: '' })
    setPlaceResults([])

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        query,
      )}&countrycodes=th&limit=5`
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`)
      const data = await response.json()
      setPlaceResults(Array.isArray(data) ? data : [])
      if (!data || data.length === 0) {
        setLocationFeedback({
          type: 'error',
          text: `ไม่พบสถานที่สำหรับคำค้น "${query}" ลองระบุชื่อให้ละเอียดขึ้นหรือวางลิงก์ Google Maps แทน`,
        })
      }
    } catch (err) {
      setLocationFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถค้นหาพิกัดจาก OpenStreetMap Nominatim ได้',
      })
    } finally {
      setSearchingPlace(false)
    }
  }

  function handleSelectNominatimResult(item) {
    const parsedLat = Number(item.lat)
    const parsedLng = Number(item.lon)
    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
      setNewLocationLat(parsedLat.toFixed(6))
      setNewLocationLng(parsedLng.toFixed(6))
    }
    if (!newLocationName.trim()) {
      const shortName = item.name || (item.display_name || '').split(',')[0] || ''
      setNewLocationName(shortName.trim())
    }
    setPlaceResults([])
    setLocationFeedback({
      type: 'success',
      text: `ดึงพิกัดจากผลการค้นหาแล้ว (${parsedLat.toFixed(4)}, ${parsedLng.toFixed(4)})`,
    })
  }

  async function handleGoogleMapsUrlChange(value) {
    setMapsUrlInput(value)
    const seq = ++mapsUrlSeqRef.current
    const trimmed = value.trim()

    if (!trimmed) {
      setResolvingMapsUrl(false)
      setMapsUrlStatus({ type: '', text: '' })
      return
    }

    const directCoords = parseGoogleMapsUrl(trimmed)
    if (directCoords) {
      const latFormatted = Number(directCoords.lat).toFixed(6)
      const lngFormatted = Number(directCoords.lng).toFixed(6)
      setNewLocationLat(latFormatted)
      setNewLocationLng(lngFormatted)
      setResolvingMapsUrl(false)
      setMapsUrlStatus({
        type: 'success',
        text: `ดึงพิกัดสำเร็จ: ${latFormatted}, ${lngFormatted}`,
      })
      return
    }

    if (isShortGoogleMapsUrl(trimmed)) {
      setResolvingMapsUrl(true)
      setMapsUrlStatus({ type: 'loading', text: 'กำลังดึงพิกัดจากลิงก์สั้น...' })

      try {
        const { resolvedUrl, htmlContent } = await expandGoogleMapsUrl(trimmed)
        if (mapsUrlSeqRef.current !== seq) return

        const coords =
          parseGoogleMapsUrl(resolvedUrl) || parseGoogleMapsUrl(htmlContent)

        if (coords) {
          const latFormatted = Number(coords.lat).toFixed(6)
          const lngFormatted = Number(coords.lng).toFixed(6)
          setNewLocationLat(latFormatted)
          setNewLocationLng(lngFormatted)
          setMapsUrlStatus({
            type: 'success',
            text: `ดึงพิกัดจากลิงก์สั้นสำเร็จ: ${latFormatted}, ${lngFormatted}`,
          })
        } else {
          setMapsUrlStatus({
            type: 'error',
            text: 'ขยายลิงก์สั้นได้แล้ว แต่ไม่พบพิกัดใน URL ปลายทาง กรุณาเปิดลิงก์ใน Google Maps แล้วคัดลอก URL เต็มหรือใช้ช่องค้นหาชื่อสถานที่แทน',
          })
        }
      } catch (err) {
        if (mapsUrlSeqRef.current !== seq) return
        setMapsUrlStatus({
          type: 'error',
          text:
            err.message ||
            'ไม่สามารถดึงพิกัดจากลิงก์สั้นได้ กรุณาเปิดลิงก์ในเบราว์เซอร์แล้วคัดลอก URL เต็มที่มี @lat,lng',
        })
      } finally {
        if (mapsUrlSeqRef.current === seq) {
          setResolvingMapsUrl(false)
        }
      }
      return
    }

    setResolvingMapsUrl(false)
    setMapsUrlStatus({
      type: 'error',
      text: 'ไม่พบพิกัดใน URL นี้ (รองรับลิงก์สั้น maps.app.goo.gl, goo.gl/maps หรือ URL เต็มที่มี @lat,lng, ?q=lat,lng, !3dlat!4dlng, /search/lat,lng)',
    })
  }

  function resetFormFields() {
    setEditingLocation(null)
    setNewLocationName('')
    setNewLocationLat('')
    setNewLocationLng('')
    setPlaceQuery('')
    setPlaceResults([])
    setMapsUrlInput('')
    setMapsUrlStatus({ type: '', text: '' })
    setResolvingMapsUrl(false)
  }

  function handleStartEdit(location) {
    setEditingLocation(location)
    setNewLocationName(location.name || '')
    setNewLocationLat(
      location.lat !== null && location.lat !== undefined ? String(location.lat) : '',
    )
    setNewLocationLng(
      location.lng !== null && location.lng !== undefined ? String(location.lng) : '',
    )
    setPlaceQuery('')
    setPlaceResults([])
    setMapsUrlInput('')
    setMapsUrlStatus({ type: '', text: '' })
    setResolvingMapsUrl(false)
    setLocationFeedback({ type: '', text: '' })
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function handleSubmitLocation(e) {
    e.preventDefault()
    setLocationFeedback({ type: '', text: '' })

    const trimmedName = newLocationName.trim()
    const latNum = Number(newLocationLat)
    const lngNum = Number(newLocationLng)

    if (
      !trimmedName ||
      newLocationLat === '' ||
      newLocationLng === '' ||
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum)
    ) {
      setLocationFeedback({
        type: 'error',
        text: 'กรุณากรอกชื่อสถานที่และดึงพิกัด Lat / Lng ให้ถูกต้องก่อนบันทึก',
      })
      return
    }

    setSavingLocation(true)
    try {
      if (editingLocation) {
        const { data, error } = await supabase
          .from('locations')
          .update({
            name: trimmedName,
            lat: latNum,
            lng: lngNum,
          })
          .eq('id', editingLocation.id)
          .select()
          .single()

        if (error) throw error

        if (onLocationUpdated) {
          onLocationUpdated(data)
        }
        resetFormFields()
        setLocationFeedback({
          type: 'success',
          text: `อัปเดตสถานที่ "${data.name}" (${Number(data.lat).toFixed(4)}, ${Number(
            data.lng,
          ).toFixed(4)}) เรียบร้อยแล้ว`,
        })
      } else {
        const { data, error } = await supabase
          .from('locations')
          .insert({
            name: trimmedName,
            lat: latNum,
            lng: lngNum,
          })
          .select()
          .single()

        if (error) throw error

        onLocationAdded(data)
        resetFormFields()
        setLocationFeedback({
          type: 'success',
          text: `บันทึกสถานที่ "${data.name}" (${Number(data.lat).toFixed(4)}, ${Number(
            data.lng,
          ).toFixed(4)}) เรียบร้อยแล้ว`,
        })
      }
    } catch (err) {
      setLocationFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถบันทึกสถานที่ได้',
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

      onLocationDeleted(location.id)
      if (editingLocation && editingLocation.id === location.id) {
        resetFormFields()
      }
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
    <section className="mx-auto max-w-4xl space-y-6">
      <div
        ref={formCardRef}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              จัดการสถานที่ (Locations) และพิกัดแผนที่
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              เพิ่มหรือแก้ไขสถานที่พร้อมพิกัด (Lat, Lng) ด้วยการค้นหาชื่อสถานที่ หรือวางลิงก์ Google Maps เพื่อให้ระบบคำนวณระยะทางจริงผ่าน OSRM อัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loadingLocations}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLocations ? 'animate-spin' : ''}`} />
            <span>รีเฟรช</span>
          </button>
        </div>

        {locationFeedback.text && (
          <div
            className={`mb-5 rounded-xl border px-4 py-3 text-sm font-medium ${
              locationFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {locationFeedback.text}
          </div>
        )}

        {/* Two Coordinate Extraction Helpers */}
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Method A: Nominatim Search */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Search className="h-3.5 w-3.5 text-blue-600" />
              <span>วิธีที่ 1: ค้นหาชื่อสถานที่ (OpenStreetMap Nominatim)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSearchNominatim()
                  }
                }}
                placeholder="เช่น ธนาคารกรุงเทพ บางพลี, ไปรษณีย์ บางพลี"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
              <button
                type="button"
                disabled={searchingPlace || !placeQuery.trim()}
                onClick={handleSearchNominatim}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {searchingPlace ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                <span>ค้นหาพิกัด</span>
              </button>
            </div>

            {placeResults.length > 0 && (
              <ul className="mt-2.5 max-h-52 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xs">
                {placeResults.map((item) => (
                  <li key={item.place_id}>
                    <button
                      type="button"
                      onClick={() => handleSelectNominatimResult(item)}
                      className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-blue-50"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {item.name || item.display_name?.split(',')[0]}
                        </div>
                        <div className="line-clamp-2 text-[11px] text-slate-500">
                          {item.display_name}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 tabular-nums">
                        {Number(item.lat).toFixed(4)}, {Number(item.lon).toFixed(4)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Method B: Google Maps URL Parser */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Link2 className="h-3.5 w-3.5 text-blue-600" />
              <span>วิธีที่ 2: วางลิงก์ Google Maps (ดึง Lat/Lng อัตโนมัติ)</span>
            </label>
            <input
              type="text"
              value={mapsUrlInput}
              onChange={(e) => handleGoogleMapsUrlChange(e.target.value)}
              placeholder="วางลิงก์สั้น maps.app.goo.gl/... หรือ URL เต็มของ Google Maps"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
            />
            {resolvingMapsUrl ? (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>กำลังดึงพิกัดจากลิงก์สั้น...</span>
              </p>
            ) : mapsUrlStatus.text ? (
              <p
                className={`mt-2 text-xs font-medium ${
                  mapsUrlStatus.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {mapsUrlStatus.text}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-slate-500">
                รองรับทั้งลิงก์สั้น (<code>maps.app.goo.gl</code>, <code>goo.gl/maps</code>) และ URL เต็ม (<code>@lat,lng</code>, <code>?q=lat,lng</code>, <code>!3dlat!4dlng</code>, <code>/search/lat,lng</code>)
              </p>
            )}
          </div>
        </div>

        {/* Save / Edit Location Form */}
        {editingLocation && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
            <span className="inline-flex items-center gap-1.5">
              <Pencil className="h-3.5 w-3.5" />
              กำลังแก้ไขสถานที่: &quot;{editingLocation.name}&quot;
            </span>
            <button
              type="button"
              onClick={resetFormFields}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <X className="h-3 w-3" />
              <span>ยกเลิกการแก้ไข</span>
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmitLocation}
          className={`grid grid-cols-1 gap-4 rounded-xl border p-4 sm:grid-cols-12 sm:items-end ${
            editingLocation
              ? 'border-amber-200 bg-amber-50/40'
              : 'border-blue-100 bg-blue-50/40'
          }`}
        >
          <div className="sm:col-span-5">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              ชื่อสถานที่สำหรับแสดงในระบบ (name) *
            </label>
            <input
              type="text"
              required
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
              placeholder="เช่น ธ.กสิกรไทย, ไปรษณีย์ไทย บางพลี 202"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Latitude (lat) *
            </label>
            <input
              type="number"
              step="any"
              required
              value={newLocationLat}
              onChange={(e) => setNewLocationLat(e.target.value)}
              placeholder="13.6615"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Longitude (lng) *
            </label>
            <input
              type="number"
              step="any"
              required
              value={newLocationLng}
              onChange={(e) => setNewLocationLng(e.target.value)}
              placeholder="100.7285"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={savingLocation}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm transition disabled:opacity-60 ${
                editingLocation
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {savingLocation ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังบันทึก...</span>
                </>
              ) : editingLocation ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>บันทึกการแก้ไข</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>บันทึกสถานที่</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Locations List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <MapPin className="h-4 w-4 text-blue-600" />
            <span>รายการสถานที่ทั้งหมด ({sortedLocations.length} แห่ง)</span>
          </h3>
          {loadingTppDistances && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              กำลังคำนวณระยะทางจาก TPP...
            </span>
          )}
        </div>

        {loadingLocations ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500">
            <Loader2 className="mb-2 h-6 w-6 animate-spin text-blue-600" />
            <p className="text-sm font-medium">กำลังโหลดรายชื่อสถานที่...</p>
          </div>
        ) : sortedLocations.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            ยังไม่มีข้อมูลสถานที่ในตาราง locations
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-600">
                  <th className="w-16 px-5 py-3 text-center">#</th>
                  <th className="px-5 py-3">ชื่อสถานที่</th>
                  <th className="px-5 py-3">พิกัด (Lat, Lng)</th>
                  <th className="px-5 py-3 text-right">ระยะห่างจาก TPP</th>
                  <th className="w-36 px-5 py-3 text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedLocations.map((loc, idx) => {
                  const isDeleting = deletingLocationId === loc.id
                  const validCoords = hasValidCoordinates(loc)
                  const hasTppBase = sortedLocations.some((item) => item.isTpp)
                  const displayOrder = loc.isTpp ? 'ฐาน' : hasTppBase ? idx : idx + 1

                  return (
                    <tr
                      key={loc.id}
                      className={loc.isTpp ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}
                    >
                      <td className="px-5 py-3 text-center text-xs font-semibold text-slate-400">
                        {loc.isTpp ? (
                          <span className="inline-block rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            {displayOrder}
                          </span>
                        ) : (
                          displayOrder
                        )}
                      </td>
                      <td className="px-5 py-3 font-semibold text-slate-900">
                        {loc.name}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 tabular-nums">
                        {validCoords ? (
                          <a
                            href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <span>
                              {Number(loc.lat).toFixed(4)}, {Number(loc.lng).toFixed(4)}
                            </span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400">ไม่มีพิกัด</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-xs font-semibold tabular-nums">
                        {loc.isTpp ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            0.0 km (จุดเริ่มต้น)
                          </span>
                        ) : loadingTppDistances ? (
                          <span className="text-slate-400">กำลังคำนวณ...</span>
                        ) : loc.distanceFromTpp !== null ? (
                          <span className="text-slate-800">
                            {loc.distanceFromTpp.toFixed(1)} km
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(loc)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>แก้ไข</span>
                          </button>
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
                        </div>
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
  )
}
