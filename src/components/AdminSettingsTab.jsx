import { useEffect, useState } from 'react'
import {
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Fuel,
  HardDrive,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Save,
  Send,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { supabase } from '../supabaseClient'
import {
  extractStoragePathFromUrl,
  parseFuelRate,
  parseMessengerEntries,
  sendTelegramMessage,
} from '../utils/helpers'
import { formatDateDDMMYYYY, formatTime24H } from '../utils/dateTime'

function ToggleSwitch({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:bg-slate-100/70">
      <div>
        <div className="text-sm font-semibold text-slate-900">{label}</div>
        {description && (
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-blue-600' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  )
}

export default function AdminSettingsTab({
  settings,
  isAdmin = false,
  onSettingsUpdated,
  onMessengerRenamed,
  onPhotosCleaned,
}) {
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)
  const [testingTelegram, setTestingTelegram] = useState(false)
  const [saveFeedback, setSaveFeedback] = useState({ type: '', text: '' })
  const [telegramFeedback, setTelegramFeedback] = useState({ type: '', text: '' })
  const [cleaningStorage, setCleaningStorage] = useState(false)
  const [cleanupFeedback, setCleanupFeedback] = useState({ type: '', text: '' })
  const [newMessengerName, setNewMessengerName] = useState('')
  const [editingMessengerOriginal, setEditingMessengerOriginal] = useState(null)
  const [editingMessengerDraft, setEditingMessengerDraft] = useState('')
  const [savingMessengerList, setSavingMessengerList] = useState(false)
  const [messengerFeedback, setMessengerFeedback] = useState({ type: '', text: '' })
  const [savingFuelRate, setSavingFuelRate] = useState(false)
  const [fuelFeedback, setFuelFeedback] = useState({ type: '', text: '' })

  useEffect(() => {
    setDraft(settings)
  }, [settings])

  function updateField(key, value) {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setSaveFeedback({ type: '', text: '' })
  }

  const messengerEntries = parseMessengerEntries(draft.messenger_list)

  async function persistSingleSetting(key, value) {
    const nowIso = new Date().toISOString()
    const { error } = await supabase
      .from('app_settings')
      .upsert([{ key, value: String(value), updated_at: nowIso }], {
        onConflict: 'key',
      })
    if (error) throw error
    const updated = { ...draft, [key]: String(value) }
    setDraft(updated)
    onSettingsUpdated(updated)
  }

  async function handleAddMessenger() {
    const trimmed = newMessengerName.trim()
    setMessengerFeedback({ type: '', text: '' })
    if (!trimmed) return

    if (
      messengerEntries.some(
        (m) => m.name.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setMessengerFeedback({
        type: 'error',
        text: `มีชื่อ "${trimmed}" อยู่ในรายการแล้ว`,
      })
      return
    }

    setSavingMessengerList(true)
    try {
      const nextList = [...messengerEntries, { name: trimmed, active: true }]
      await persistSingleSetting('messenger_list', JSON.stringify(nextList))
      setNewMessengerName('')
      setMessengerFeedback({
        type: 'success',
        text: `เพิ่ม "${trimmed}" (ปฏิบัติงาน) เรียบร้อยแล้ว`,
      })
    } catch (err) {
      setMessengerFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถบันทึกรายชื่อพนักงานได้',
      })
    } finally {
      setSavingMessengerList(false)
    }
  }

  async function handleToggleMessengerActive(nameToToggle) {
    setMessengerFeedback({ type: '', text: '' })
    const target = messengerEntries.find((entry) => entry.name === nameToToggle)
    if (!target) return

    const nextActive = !target.active
    setSavingMessengerList(true)
    try {
      const nextList = messengerEntries.map((entry) =>
        entry.name === nameToToggle ? { ...entry, active: nextActive } : entry,
      )
      await persistSingleSetting('messenger_list', JSON.stringify(nextList))
      setMessengerFeedback({
        type: 'success',
        text: nextActive
          ? `เปิดสถานะปฏิบัติงาน (Active) ของ "${nameToToggle}" แล้ว`
          : `ปิดใช้งาน (Inactive) "${nameToToggle}" แล้ว — ข้อมูลประวัติเดิมยังคงอยู่ครบถ้วน`,
      })
    } catch (err) {
      setMessengerFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถเปลี่ยนสถานะพนักงานได้',
      })
    } finally {
      setSavingMessengerList(false)
    }
  }

  async function handleDeleteMessenger(nameToRemove) {
    setMessengerFeedback({ type: '', text: '' })
    if (messengerEntries.length <= 1) {
      setMessengerFeedback({
        type: 'error',
        text: 'ต้องมีรายชื่อพนักงานส่งเอกสารอย่างน้อย 1 คน',
      })
      return
    }
    if (
      !window.confirm(
        `ยืนยันลบ "${nameToRemove}" ออกจากรายชื่อพนักงานประจำใช่หรือไม่?\n(ข้อมูลรอบวิ่งและรายงานย้อนหลังยังคงอยู่ครบถ้วน หรือแนะนำให้ใช้การปิดใช้งานแทน)`,
      )
    ) {
      return
    }

    setSavingMessengerList(true)
    try {
      const nextList = messengerEntries.filter(
        (entry) => entry.name !== nameToRemove,
      )
      await persistSingleSetting('messenger_list', JSON.stringify(nextList))
      if (editingMessengerOriginal === nameToRemove) {
        setEditingMessengerOriginal(null)
        setEditingMessengerDraft('')
      }
      setMessengerFeedback({
        type: 'success',
        text: `ลบ "${nameToRemove}" ออกจากรายชื่อแล้ว`,
      })
    } catch (err) {
      setMessengerFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถลบรายชื่อพนักงานได้',
      })
    } finally {
      setSavingMessengerList(false)
    }
  }

  function handleStartEditMessenger(entry) {
    setMessengerFeedback({ type: '', text: '' })
    setEditingMessengerOriginal(entry.name)
    setEditingMessengerDraft(entry.name)
  }

  function handleCancelEditMessenger() {
    setEditingMessengerOriginal(null)
    setEditingMessengerDraft('')
  }

  async function handleSaveMessengerRename() {
    const oldName = editingMessengerOriginal
    const newName = editingMessengerDraft.trim()
    setMessengerFeedback({ type: '', text: '' })
    if (!oldName) return

    if (!newName) {
      setMessengerFeedback({
        type: 'error',
        text: 'กรุณาระบุชื่อพนักงานส่งเอกสาร (ห้ามเว้นว่าง)',
      })
      return
    }

    if (newName === oldName) {
      handleCancelEditMessenger()
      return
    }

    if (
      messengerEntries.some(
        (m) => m.name !== oldName && m.name.toLowerCase() === newName.toLowerCase(),
      )
    ) {
      setMessengerFeedback({
        type: 'error',
        text: `มีชื่อ "${newName}" อยู่ในรายการแล้ว กรุณาใช้ชื่ออื่น`,
      })
      return
    }

    setSavingMessengerList(true)
    try {
      const { error: tripsError } = await supabase
        .from('trips')
        .update({ messenger_name: newName })
        .eq('messenger_name', oldName)

      if (tripsError) throw tripsError

      const nextList = messengerEntries.map((entry) =>
        entry.name === oldName ? { ...entry, name: newName } : entry,
      )
      await persistSingleSetting('messenger_list', JSON.stringify(nextList))

      try {
        if (localStorage.getItem('tpp_selected_messenger') === oldName) {
          localStorage.setItem('tpp_selected_messenger', newName)
        }
      } catch {
        // Ignore storage errors
      }

      if (onMessengerRenamed) {
        onMessengerRenamed(oldName, newName)
      }

      handleCancelEditMessenger()
      setMessengerFeedback({
        type: 'success',
        text: `เปลี่ยนชื่อจาก "${oldName}" เป็น "${newName}" และอัปเดตประวัติรอบวิ่งทั้งหมดเรียบร้อยแล้ว`,
      })
    } catch (err) {
      setMessengerFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถเปลี่ยนชื่อพนักงานได้',
      })
    } finally {
      setSavingMessengerList(false)
    }
  }

  async function handleSaveFuelRate() {
    setFuelFeedback({ type: '', text: '' })
    const numericRate = Number(draft.fuel_rate_per_km)
    if (
      draft.fuel_rate_per_km === '' ||
      !Number.isFinite(numericRate) ||
      numericRate < 0
    ) {
      setFuelFeedback({
        type: 'error',
        text: 'กรุณากรอกอัตราค่าน้ำมันเป็นตัวเลขที่มากกว่าหรือเท่ากับ 0',
      })
      return
    }

    setSavingFuelRate(true)
    try {
      const formatted = numericRate.toFixed(2)
      await persistSingleSetting('fuel_rate_per_km', formatted)
      setFuelFeedback({
        type: 'success',
        text: `บันทึกอัตราค่าน้ำมัน ${formatted} บาท/กม. เรียบร้อยแล้ว`,
      })
    } catch (err) {
      setFuelFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถบันทึกอัตราค่าน้ำมันได้',
      })
    } finally {
      setSavingFuelRate(false)
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault()
    setSaveFeedback({ type: '', text: '' })

    if (!/^\d{4}$/.test(draft.staff_pin || '')) {
      setSaveFeedback({
        type: 'error',
        text: 'รหัส Staff PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น',
      })
      return
    }
    if (!/^\d{4}$/.test(draft.admin_pin || '')) {
      setSaveFeedback({
        type: 'error',
        text: 'รหัส Admin PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น',
      })
      return
    }

    setSaving(true)
    try {
      const nowIso = new Date().toISOString()
      const rows = Object.entries(draft).map(([key, value]) => ({
        key,
        value: String(value ?? ''),
        updated_at: nowIso,
      }))

      const { error } = await supabase
        .from('app_settings')
        .upsert(rows, { onConflict: 'key' })

      if (error) throw error

      onSettingsUpdated(draft)
      setSaveFeedback({
        type: 'success',
        text: 'บันทึกการตั้งค่าระบบลงฐานข้อมูลเรียบร้อยแล้ว',
      })
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        text: err.message || 'ไม่สามารถบันทึกการตั้งค่าระบบได้',
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleTestTelegram() {
    setTelegramFeedback({ type: '', text: '' })
    setTestingTelegram(true)
    try {
      const now = new Date()
      const testText = [
        '🔔 ทดสอบการเชื่อมต่อ Telegram Bot',
        'ระบบ: TPP Messenger Tracking',
        `วันที่/เวลา: ${formatDateDDMMYYYY(now)} ${formatTime24H(now)}`,
        'สถานะ: พร้อมรับแจ้งเตือนงานวิ่งและหลักฐานการส่งเอกสารแล้ว ✅',
      ].join('\n')

      await sendTelegramMessage(
        draft.telegram_bot_token,
        draft.telegram_chat_id,
        testText,
      )
      setTelegramFeedback({
        type: 'success',
        text: 'ส่งข้อความทดสอบไปยัง Telegram สำเร็จแล้ว! กรุณาตรวจสอบในกลุ่มแชท',
      })
    } catch (err) {
      setTelegramFeedback({
        type: 'error',
        text: err.message || 'ส่งข้อความทดสอบไม่สำเร็จ กรุณาตรวจสอบ Bot Token และ Chat ID',
      })
    } finally {
      setTestingTelegram(false)
    }
  }

  async function handleCleanupOldPhotos() {
    if (cleaningStorage) return
    setCleanupFeedback({ type: '', text: '' })
    setCleaningStorage(true)

    try {
      const cutoffIso = new Date(
        Date.now() - 90 * 24 * 60 * 60 * 1000,
      ).toISOString()

      const { data: oldStops, error: fetchError } = await supabase
        .from('trip_stops')
        .select('id, photo_url, completed_at')
        .not('photo_url', 'is', null)
        .lt('completed_at', cutoffIso)

      if (fetchError) throw fetchError

      const targets = (oldStops || []).filter(
        (stop) => (stop.photo_url || '').trim() !== '',
      )

      if (targets.length === 0) {
        setCleanupFeedback({
          type: 'success',
          text: 'ไม่พบรูปหลักฐานที่เก่ากว่า 90 วัน พื้นที่จัดเก็บสะอาดเรียบร้อยแล้ว',
        })
        return
      }

      const confirmed = window.confirm(
        `พบรูปหลักฐานที่เก่ากว่า 90 วัน จำนวน ${targets.length} รายการ ต้องการลบไฟล์ออกจาก Storage และล้างข้อมูลลิงก์ใช่หรือไม่?`,
      )
      if (!confirmed) {
        return
      }

      const filePaths = targets
        .map((stop) => extractStoragePathFromUrl(stop.photo_url))
        .filter(Boolean)

      for (let i = 0; i < filePaths.length; i += 100) {
        const batch = filePaths.slice(i, i + 100)
        const { error: removeError } = await supabase.storage
          .from('pod-images')
          .remove(batch)
        if (removeError) throw removeError
      }

      const stopIds = targets.map((stop) => stop.id)
      const { error: updateError } = await supabase
        .from('trip_stops')
        .update({ photo_url: null })
        .in('id', stopIds)

      if (updateError) throw updateError

      if (onPhotosCleaned) {
        onPhotosCleaned(stopIds)
      }

      setCleanupFeedback({
        type: 'success',
        text: `ลบรูปหลักฐานที่เก่ากว่า 90 วันสำเร็จแล้ว จำนวน ${targets.length} รูป`,
      })
    } catch (err) {
      setCleanupFeedback({
        type: 'error',
        text: err.message || 'เกิดข้อผิดพลาดในการลบรูปหลักฐานเก่า',
      })
    } finally {
      setCleaningStorage(false)
    }
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      {!isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                ตั้งค่าระบบ (เจ้าหน้าที่ / ธุรการ)
              </h2>
              <p className="text-xs text-slate-500">
                จัดการรายชื่อพนักงานส่งเอกสารประจำและอัตราคำนวณค่าน้ำมัน
              </p>
            </div>
          </div>
        </div>
      )}

      {isAdmin && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* Header Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                <Settings className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  ตั้งค่าระบบ (Admin Settings)
                </h2>
                <p className="text-xs text-slate-500">
                  จัดการรหัส PIN เข้าใช้งาน กฎการแนบรูปหลักฐาน และแจ้งเตือน Telegram Bot
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังบันทึก...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>บันทึกการตั้งค่าทั้งหมด</span>
                </>
              )}
            </button>
          </div>

          {saveFeedback.text && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
                saveFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveFeedback.text}</span>
            </div>
          )}

          {/* Section A: PIN Access Control */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <KeyRound className="h-5 w-5 text-amber-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                1. ความปลอดภัย (PIN Access Control)
              </h3>
              <p className="text-xs text-slate-500">
                กำหนดรหัส PIN ตัวเลข 4 หลักสำหรับสิทธิ์เจ้าหน้าที่และผู้ดูแลระบบ
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                รหัส PIN เจ้าหน้าที่ / ธุรการ (`staff_pin`) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                required
                value={draft.staff_pin}
                onChange={(e) =>
                  updateField('staff_pin', e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="1111"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold tracking-widest tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                รหัส PIN ผู้ดูแลระบบ (`admin_pin`) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                required
                value={draft.admin_pin}
                onChange={(e) =>
                  updateField('admin_pin', e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="9999"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold tracking-widest tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section B: Delivery Rules */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Camera className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                2. กฎการส่งงาน (Delivery Rules)
              </h3>
              <p className="text-xs text-slate-500">
                ควบคุมเงื่อนไขการยืนยันส่งงานของพนักงานวิ่งงาน
              </p>
            </div>
          </div>

          <ToggleSwitch
            checked={draft.require_pod_photo === 'true'}
            onChange={(val) => updateField('require_pod_photo', val ? 'true' : 'false')}
            label="บังคับถ่ายรูปหลักฐานทุกครั้งที่ส่งงาน"
            description="หากเปิดใช้งาน พนักงานต้องถ่ายรูปหรือเลือกรูปสลิป/ใบเซ็นรับเอกสารก่อนจึงจะกดส่งงานได้"
          />
        </div>

        {/* Section C: Telegram Bot Notifications */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Bell className="h-5 w-5 text-sky-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                3. การแจ้งเตือน Telegram (Telegram Bot Notifications)
              </h3>
              <p className="text-xs text-slate-500">
                ส่งสรุปงานวิ่งและการส่งงานสำเร็จเข้ากลุ่ม Telegram อัตโนมัติ
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <ToggleSwitch
              checked={draft.telegram_enabled === 'true'}
              onChange={(val) => updateField('telegram_enabled', val ? 'true' : 'false')}
              label="เปิดใช้งานแจ้งเตือน Telegram"
              description="สวิตช์หลักสำหรับเปิดหรือปิดการส่งข้อความแจ้งเตือนทั้งหมด"
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Telegram Bot Token (`telegram_bot_token`)
                </label>
                <input
                  type="text"
                  value={draft.telegram_bot_token}
                  onChange={(e) => updateField('telegram_bot_token', e.target.value)}
                  placeholder="เช่น 123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  สร้าง Bot และรับ Token ได้จาก @BotFather บน Telegram
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Telegram Chat ID (`telegram_chat_id`)
                </label>
                <input
                  type="text"
                  value={draft.telegram_chat_id}
                  onChange={(e) => updateField('telegram_chat_id', e.target.value)}
                  placeholder="เช่น -1001234567890"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  ใช้ Chat ID ของกลุ่มหรือผู้ใช้ (กลุ่มมักขึ้นต้นด้วยเครื่องหมายลบ `-`)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ToggleSwitch
                checked={draft.telegram_notify_new_trip === 'true'}
                onChange={(val) =>
                  updateField('telegram_notify_new_trip', val ? 'true' : 'false')
                }
                label="แจ้งเตือนเมื่อสร้างรอบวิ่ง / แทรกงานใหม่"
                description="ส่งรายละเอียดรอบวิ่งใหม่หรืองานด่วนที่แทรกเข้ามา"
              />

              <ToggleSwitch
                checked={draft.telegram_notify_stop_done === 'true'}
                onChange={(val) =>
                  updateField('telegram_notify_stop_done', val ? 'true' : 'false')
                }
                label="แจ้งเตือนเมื่อส่งงานแต่ละจุดเสร็จ / จบรอบ"
                description="ส่งเวลาเสร็จ ลิงก์รูปหลักฐาน (ถ้ามี) และสรุปเมื่อครบทุกจุด"
              />
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-sky-100 bg-sky-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-slate-600">
                ทดสอบส่งข้อความด้วย Bot Token และ Chat ID ด้านบนก่อนกดบันทึกได้ทันที
              </div>
              <button
                type="button"
                disabled={testingTelegram}
                onClick={handleTestTelegram}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
              >
                {testingTelegram ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>กำลังส่งทดสอบ...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>ทดสอบส่งข้อความ (Test Telegram)</span>
                  </>
                )}
              </button>
            </div>

            {telegramFeedback.text && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
                  telegramFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {telegramFeedback.text}
              </div>
            )}
          </div>
        </div>
        </form>
      )}

      {/* Section D: Master Messengers & Fuel Cost Rate (Staff & Admin) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Master Messengers Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Users className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isAdmin ? '4. ' : '1. '}รายชื่อพนักงานส่งเอกสาร (Master Messengers)
              </h3>
              <p className="text-xs text-slate-500">
                เปิด/ปิดสถานะพนักงาน (Active/Inactive) สำหรับหน้าสร้างรอบวิ่งและคิวงานมือถือ
              </p>
            </div>
          </div>

          <div className="mb-3 flex gap-2">
            <input
              type="text"
              value={newMessengerName}
              onChange={(e) => setNewMessengerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddMessenger()
                }
              }}
              placeholder="เพิ่มชื่อพนักงาน เช่น แมสเซ็นเจอร์ 3"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
            />
            <button
              type="button"
              disabled={savingMessengerList || !newMessengerName.trim()}
              onClick={handleAddMessenger}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
            >
              {savingMessengerList ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>เพิ่ม</span>
            </button>
          </div>

          {messengerFeedback.text && (
            <div
              className={`mb-3 rounded-xl border px-3 py-2 text-xs font-semibold ${
                messengerFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {messengerFeedback.text}
            </div>
          )}

          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
            {messengerEntries.map((entry, idx) => {
              const isEditingThis = editingMessengerOriginal === entry.name
              return (
                <li
                  key={entry.name}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm transition ${
                    entry.active ? '' : 'bg-slate-100/70'
                  }`}
                >
                  {isEditingThis ? (
                    <div className="flex w-full flex-wrap items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[11px] font-bold text-amber-700">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        autoFocus
                        value={editingMessengerDraft}
                        disabled={savingMessengerList}
                        onChange={(e) => setEditingMessengerDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            handleSaveMessengerRename()
                          } else if (e.key === 'Escape') {
                            e.preventDefault()
                            handleCancelEditMessenger()
                          }
                        }}
                        placeholder="ระบุชื่อพนักงานใหม่"
                        className="min-w-0 flex-1 rounded-lg border border-blue-400 bg-white px-2.5 py-1 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                      />
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingMessengerList || !editingMessengerDraft.trim()}
                          onClick={handleSaveMessengerRename}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {savingMessengerList ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>บันทึก</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingMessengerList}
                          onClick={handleCancelEditMessenger}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>ยกเลิก</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            entry.active
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span
                          className={`truncate font-semibold ${
                            entry.active ? 'text-slate-800' : 'text-slate-400 line-through'
                          }`}
                        >
                          {entry.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            entry.active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          {entry.active ? 'ปฏิบัติงาน (Active)' : 'ปิดใช้งาน (Inactive)'}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={entry.active}
                          aria-label={`เปลี่ยนสถานะของ ${entry.name}`}
                          title={
                            entry.active
                              ? 'คลิกเพื่อปิดใช้งาน (Inactive)'
                              : 'คลิกเพื่อเปิดใช้งาน (Active)'
                          }
                          disabled={savingMessengerList}
                          onClick={() => handleToggleMessengerActive(entry.name)}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                            entry.active ? 'bg-emerald-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                              entry.active ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          disabled={savingMessengerList}
                          onClick={() => handleStartEditMessenger(entry)}
                          title="แก้ไขชื่อพนักงาน"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>แก้ไขชื่อ</span>
                        </button>

                        <button
                          type="button"
                          disabled={savingMessengerList}
                          onClick={() => handleDeleteMessenger(entry.name)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        {/* Fuel Cost Rate Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Fuel className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isAdmin ? '5. ' : '2. '}อัตราคำนวณค่าน้ำมัน (Fuel Cost Rate)
              </h3>
              <p className="text-xs text-slate-500">
                ใช้คำนวณค่าน้ำมันประมาณการในหน้ารายงานประจำวันและสรุปรายเดือน
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                อัตราค่าน้ำมัน (บาท / กิโลเมตร) (`fuel_rate_per_km`)
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={draft.fuel_rate_per_km ?? ''}
                  onChange={(e) => {
                    updateField('fuel_rate_per_km', e.target.value)
                    setFuelFeedback({ type: '', text: '' })
                  }}
                  placeholder="2.50"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-bold tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingFuelRate}
                  onClick={handleSaveFuelRate}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingFuelRate ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>บันทึกอัตรา</span>
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                ตัวอย่าง: หากวิ่งระยะทาง 10.0 km ที่อัตรา {parseFuelRate(draft.fuel_rate_per_km).toFixed(2)} บาท/กม. ค่าน้ำมันประมาณการคือ{' '}
                <span className="font-semibold text-slate-800">
                  ฿{(10 * parseFuelRate(draft.fuel_rate_per_km)).toFixed(2)}
                </span>
              </p>
            </div>

            {fuelFeedback.text && (
              <div
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  fuelFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {fuelFeedback.text}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Section E: Storage Cleanup (Admin only) */}
      {isAdmin && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <HardDrive className="h-5 w-5 text-rose-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                6. จัดการพื้นที่เก็บรูป (Storage Cleanup)
              </h3>
              <p className="text-xs text-slate-500">
                ลบรูปภาพหลักฐานการส่งงาน (POD) ที่เสร็จสิ้นมานานกว่า 90 วันออกจาก bucket{' '}
                <code>pod-images</code> เพื่อประหยัดพื้นที่จัดเก็บ (ข้อมูลประวัติงานในตารางยังคงอยู่)
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-rose-100 bg-rose-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-600">
              ระบบจะค้นหารายการใน <code>trip_stops</code> ที่มี <code>completed_at</code>{' '}
              เก่ากว่า 90 วัน และมีไฟล์รูปภาพ เพื่อลบไฟล์และล้าง <code>photo_url</code>
            </div>
            <button
              type="button"
              disabled={cleaningStorage}
              onClick={handleCleanupOldPhotos}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              {cleaningStorage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>กำลังตรวจสอบและลบรูปเก่า...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ลบรูปหลักฐานที่เก่ากว่า 90 วัน</span>
                </>
              )}
            </button>
          </div>

          {cleanupFeedback.text && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
                cleanupFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {cleanupFeedback.text}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
