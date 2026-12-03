import { useEffect, useState } from 'react'
import { Camera, CheckCircle2, Clock, ImagePlus, Loader2, MapPin, Trash2, X } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { compressImageToJpegBlob } from '../utils/helpers'
import { formatDateDDMMYYYY, formatTime24H } from '../utils/dateTime'

export default function PodUploadModal({
  target,
  requirePhoto,
  onConfirm,
  onClose,
}) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [errorText, setErrorText] = useState('')

  useEffect(() => {
    setSelectedFile(null)
    setErrorText('')
    setPreviewUrl('')
  }, [target])

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('')
      return undefined
    }
    const url = URL.createObjectURL(selectedFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [selectedFile])

  if (!target) return null
  const { trip, stop, mode = 'complete' } = target
  const isEditPhotoMode = mode === 'edit_photo'
  const mustHavePhoto = isEditPhotoMode || requirePhoto

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setSelectedFile(file)
    setErrorText('')
  }

  async function handleSubmit() {
    if (mustHavePhoto && !selectedFile) {
      setErrorText(
        isEditPhotoMode
          ? 'กรุณาเลือกรูปหลักฐานใหม่ที่ต้องการเปลี่ยน'
          : 'ระบบตั้งค่าให้จำเป็นต้องแนบรูปหลักฐานการส่งงานทุกครั้ง',
      )
      return
    }

    setUploading(true)
    setErrorText('')
    let uploadedPhotoUrl = null

    try {
      if (selectedFile) {
        const compressedBlob = await compressImageToJpegBlob(selectedFile, 1024, 0.75)
        const filePath = `stops/${stop.id}_${Date.now()}.jpg`

        const { error: uploadError } = await supabase.storage
          .from('pod-images')
          .upload(filePath, compressedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          })

        if (uploadError) throw uploadError

        const { data: publicData } = supabase.storage
          .from('pod-images')
          .getPublicUrl(filePath)

        uploadedPhotoUrl = publicData?.publicUrl || null
      }

      await onConfirm(trip, stop, uploadedPhotoUrl, isEditPhotoMode)
    } catch (err) {
      setErrorText(err.message || 'ไม่สามารถอัปโหลดรูปหลักฐานหรือบันทึกสถานะได้')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditPhotoMode
                  ? 'แก้ไขรูปหลักฐาน (เหลือสิทธิ์แก้ไข 1 ครั้ง)'
                  : `ยืนยันการส่งงาน (จุดที่ ${stop.stop_order})`}
              </h3>
              <p className="text-xs text-slate-500">{stop.department}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Stop Summary */}
          <div className="rounded-xl bg-slate-50 p-3.5 text-sm">
            <p className="font-semibold text-slate-900">{stop.task_detail}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span>
                {stop.origin} → {stop.destination}
              </span>
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500 tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>
                วันที่ {formatDateDDMMYYYY(trip.trip_date)} • ออก {formatTime24H(trip.departure_time)} • กำหนดเสร็จ {formatTime24H(stop.due_time)}
              </span>
            </p>
          </div>

          {/* Photo Input & Preview */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {isEditPhotoMode
                  ? 'เลือกรูปหลักฐานใหม่ (แทนที่รูปเดิม)'
                  : 'รูปภาพหลักฐานการส่งงาน (Proof of Delivery)'}
              </span>
              {isEditPhotoMode ? (
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  แก้ไขได้ 1 ครั้ง
                </span>
              ) : requirePhoto ? (
                <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">
                  บังคับแนบรูป
                </span>
              ) : (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  ไม่บังคับ (เลือกได้)
                </span>
              )}
            </div>

            {isEditPhotoMode && stop.photo_url && !previewUrl && (
              <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
                <img
                  src={stop.photo_url}
                  alt="รูปหลักฐานเดิม"
                  className="h-12 w-12 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 text-[11px] text-slate-600">
                  <div className="font-semibold text-slate-800">รูปหลักฐานเดิมปัจจุบัน</div>
                  <div>เมื่อบันทึกรูปใหม่ ระบบจะลบรูปเดิมให้อัตโนมัติ (ไม่เปลี่ยนเวลาส่งงานเดิม)</div>
                </div>
              </div>
            )}

            {previewUrl ? (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                <img
                  src={previewUrl}
                  alt="ตัวอย่างรูปหลักฐานส่งงาน"
                  className="max-h-64 w-full object-contain"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setSelectedFile(null)}
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-xl bg-slate-900/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ลบรูป</span>
                </button>
              </div>
            ) : (
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 px-4 py-8 text-center transition hover:border-blue-400 hover:bg-blue-50">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                  <ImagePlus className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-blue-700">
                    กดเพื่อถ่ายรูป หรือเลือกรูปหลักฐาน
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    ระบบจะย่อขนาดรูปอัตโนมัติ (ไม่เกิน 1024px) เพื่อความรวดเร็ว
                  </p>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {errorText && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {errorText}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              disabled={uploading}
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-1/3"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={uploading || (mustHavePhoto && !selectedFile)}
              onClick={handleSubmit}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm transition disabled:opacity-50 sm:w-2/3 ${
                isEditPhotoMode
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังอัปโหลดและบันทึก...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {isEditPhotoMode
                      ? 'บันทึกรูปหลักฐานใหม่'
                      : selectedFile
                        ? 'ส่งงานพร้อมรูปหลักฐาน'
                        : 'ส่งงานแบบไม่แนบรูป'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
