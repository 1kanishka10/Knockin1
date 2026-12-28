import { useNavigate } from 'react-router-dom'
import { getStoredDemoRole, setStoredDemoRole } from '../services/index.js'
import { useState } from 'react'

const ROLE_TARGETS = [
  { role: 'secretary', label: 'Secretary', path: '/secretary/join-requests' },
  { role: 'guard', label: 'Guard', path: '/guard' },
  { role: 'resident', label: 'Resident', path: '/resident' },
]

export default function RoleSwitcher() {
  const navigate = useNavigate()
  const [activeRole, setActiveRole] = useState(() => getStoredDemoRole())

  const shouldShow =
    import.meta.env.DEV || import.meta.env.VITE_SHOW_ROLE_SWITCHER === 'true'

  if (!shouldShow) {
    return null
  }

  function handleSelect(role, path) {
    setStoredDemoRole(role)
    setActiveRole(role)
    navigate(path)
  }

  return (
    <aside className="p-2 border-t flex items-center gap-2 text-sm">
      <span>Role:</span>
      {ROLE_TARGETS.map((item) => (
        <button
          key={item.role}
          type="button"
          onClick={() => handleSelect(item.role, item.path)}
          aria-pressed={activeRole === item.role}
          className={activeRole === item.role ? 'font-bold underline' : ''}
        >
          {item.label}
        </button>
      ))}
    </aside>
  )
}
