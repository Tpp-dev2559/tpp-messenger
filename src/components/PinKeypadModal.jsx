import { useCallback, useEffect, useState } from 'react'
import { Delete, Lock, X } from 'lucide-react'

const KEYPAD_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

export default function PinKeypadModal({
  targetRole,
  onVerify,
  onClose,
}) {
  const [pin, setPin] = useState('')
  const [errorText, setErrorText] = useState('')

  const handleDigit = useCallback(
    (digit) => {
      if (pin.length >= 4) return
      const next = `${pin}${digit}`
      setPin(next)
      setErrorText('')

      if (next.length === 4) {
        const ok = onVerify(targetRole, next)
        if (!ok) {
          setErrorText('รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง')
          setTimeout(() => setPin(''), 250)
        }
      }
    },
    [pin, targetRole, onVerify],
  )

  const handleBackspace = useCallback(() => {
    setPin((prev) => prev.slice(0, -1))
    setErrorText('')
  }, [])

  useEffect(() => {
    if (!targetRole) return
    function onKeyDown(e) {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key)
      } else if (e.key === 'Backspace') {
        handleBackspace()
      } else if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [targetRole, handleDigit, handleBackspace, onClose])

  if (!targetRole) return null

  const roleLabel =
    targetRole === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ / ธุรการ (Staff)'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xs overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">กรอกรหัส PIN 4 หลัก</h3>
              <p className="text-[11px] font-medium text-slate-500">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5">
          {/* PIN Dots */}
          <div className="mb-3 flex items-center justify-center gap-4">
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length
              return (
                <div
                  key={idx}
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 transition ${
                    errorText
                      ? 'border-red-400 bg-red-50'
                      : filled
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div
                    className={`h-3.5 w-3.5 rounded-full transition ${
                      errorText
                        ? 'bg-red-500'
                        : filled
                          ? 'bg-blue-600 scale-110'
                          : 'bg-slate-300'
                    }`}
                  />
                </div>
              )
            })}
          </div>

          <div className="mb-4 min-h-5 text-center">
            {errorText && (
              <p className="text-xs font-semibold text-red-600">{errorText}</p>
            )}
          </div>

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5">
            {KEYPAD_NUMBERS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleDigit(num)}
                className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xl font-bold text-slate-900 transition hover:bg-slate-100 active:scale-95 active:bg-blue-50"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setPin('')
                setErrorText('')
              }}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-semibold text-slate-500 transition hover:bg-slate-50 active:scale-95"
            >
              ล้างค่า
            </button>

            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xl font-bold text-slate-900 transition hover:bg-slate-100 active:scale-95 active:bg-blue-50"
            >
              0
            </button>

            <button
              type="button"
              onClick={handleBackspace}
              aria-label="ลบตัวเลข"
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 active:scale-95"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
