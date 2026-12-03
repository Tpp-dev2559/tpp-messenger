import { useEffect } from 'react'
import { ExternalLink, X } from 'lucide-react'

export default function PhotoLightboxModal({ photo, onClose }) {
  useEffect(() => {
    if (!photo) return undefined
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [photo, onClose])

  if (!photo) return null

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-900">
              {photo.title || 'รูปภาพหลักฐานการส่งงาน (POD)'}
            </h3>
            {photo.subtitle && (
              <p className="truncate text-xs text-slate-500">{photo.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <a
              href={photo.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>เปิดแท็บใหม่</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex max-h-[75vh] items-center justify-center bg-slate-900 p-2">
          <img
            src={photo.url}
            alt={photo.title || 'POD Photo'}
            className="max-h-[72vh] w-auto rounded-lg object-contain"
          />
        </div>
      </div>
    </div>
  )
}
