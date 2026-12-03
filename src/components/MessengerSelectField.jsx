import { useEffect, useState } from 'react'

const CUSTOM_OPTION_VALUE = '__CUSTOM__'

export default function MessengerSelectField({
  value = '',
  onChange,
  messengerList = [],
  required = false,
  className = '',
}) {
  const inMasterList = messengerList.includes(value)
  const [customMode, setCustomMode] = useState(Boolean(value && !inMasterList))

  useEffect(() => {
    if (value && !messengerList.includes(value)) {
      setCustomMode(true)
    } else if (inMasterList) {
      setCustomMode(false)
    }
  }, [value, messengerList, inMasterList])

  function handleSelectChange(selected) {
    if (selected === CUSTOM_OPTION_VALUE) {
      setCustomMode(true)
      if (messengerList.includes(value)) {
        onChange('')
      }
      return
    }
    setCustomMode(false)
    onChange(selected)
  }

  return (
    <div className="space-y-2">
      <select
        required={required && !customMode}
        value={customMode ? CUSTOM_OPTION_VALUE : value}
        onChange={(e) => handleSelectChange(e.target.value)}
        className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none ${className}`}
      >
        <option value="" disabled>
          -- เลือกพนักงานส่งเอกสาร --
        </option>
        {messengerList.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={CUSTOM_OPTION_VALUE}>+ พิมพ์ชื่อพนักงานเอง...</option>
      </select>

      {customMode && (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="ระบุชื่อพนักงานส่งเอกสาร"
          className="w-full rounded-xl border border-blue-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
        />
      )}
    </div>
  )
}
