import { ClipboardList, Lock, ShieldCheck, Smartphone, Truck } from 'lucide-react'

export default function HomePortal({ onSelectRole, loadingSettings }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-blue-50/30 to-slate-100 px-4 py-10">
      <div className="w-full max-w-3xl">
        {/* Brand Hero */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/25">
            <Truck className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            TPP Messenger Tracking
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
            ระบบติดตามงานและบันทึกระยะทางพนักงานส่งเอกสาร — กรุณาเลือกโหมดผู้ใช้งาน
          </p>
          {loadingSettings && (
            <p className="mt-2 text-xs font-medium text-blue-600">
              กำลังโหลดการตั้งค่าระบบ...
            </p>
          )}
        </div>

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {/* 1. Messenger */}
          <button
            type="button"
            onClick={() => onSelectRole('messenger')}
            className="group flex flex-col items-start justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-500 hover:shadow-md active:scale-[0.99]"
          >
            <div className="w-full">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white">
                  <Smartphone className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  เข้าใช้งานทันที
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                1. พนักงานวิ่งงาน
              </h2>
              <p className="text-xs font-semibold text-blue-600">Messenger</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                ดูคิวงานวิ่งตามวันที่ กดส่งงาน และถ่ายรูปแนบหลักฐานการส่งเอกสาร
              </p>
            </div>
            <div className="mt-5 w-full rounded-xl bg-blue-50 py-2 text-center text-xs font-bold text-blue-700 transition group-hover:bg-blue-600 group-hover:text-white">
              เปิดหน้าจอวิ่งงาน →
            </div>
          </button>

          {/* 2. Staff */}
          <button
            type="button"
            onClick={() => onSelectRole('staff')}
            className="group flex flex-col items-start justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md active:scale-[0.99]"
          >
            <div className="w-full">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition group-hover:bg-amber-500 group-hover:text-white">
                  <ClipboardList className="h-6 w-6" />
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  <Lock className="h-3 w-3" />
                  PIN 4 หลัก
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                2. เจ้าหน้าที่ / ธุรการ
              </h2>
              <p className="text-xs font-semibold text-amber-700">Staff / Operations</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                จัดการคิวงาน เพิ่ม/แก้ไข/ลบรอบวิ่ง จัดการสถานที่ รายชื่อพนักงาน อัตราค่าน้ำมัน และพิมพ์รายงาน
              </p>
            </div>
            <div className="mt-5 w-full rounded-xl bg-amber-50 py-2 text-center text-xs font-bold text-amber-800 transition group-hover:bg-amber-500 group-hover:text-white">
              ใส่รหัส PIN เข้าใช้งาน →
            </div>
          </button>

          {/* 3. Admin */}
          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className="group flex flex-col items-start justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-purple-500 hover:shadow-md active:scale-[0.99]"
          >
            <div className="w-full">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-100 text-purple-700 transition group-hover:bg-purple-600 group-hover:text-white">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  <Lock className="h-3 w-3" />
                  Admin PIN
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                3. ผู้ดูแลระบบ
              </h2>
              <p className="text-xs font-semibold text-purple-700">Administrator</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                สิทธิ์เต็มทั้งหมด รวมถึงตั้งค่าระบบ PIN, กฎการส่งงาน, Telegram และจัดการพื้นที่เก็บรูป
              </p>
            </div>
            <div className="mt-5 w-full rounded-xl bg-purple-50 py-2 text-center text-xs font-bold text-purple-800 transition group-hover:bg-purple-600 group-hover:text-white">
              ใส่รหัส PIN ผู้ดูแลระบบ →
            </div>
          </button>
        </div>
      </div>
    </div>
  )
}
