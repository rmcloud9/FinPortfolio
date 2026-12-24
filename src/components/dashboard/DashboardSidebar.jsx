import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  SlidersHorizontal,
  ChartPie,
  TrendingUp,
  FileText,
  UserRound,
  Settings,
  LogOut,
  X,
} from 'lucide-react'
import Logo from '../Logo'
import { useAuth } from '../../hooks/useAuth'
import './DashboardSidebar.css'

// Items with a "to" address are real pages. The others are planned modules.
const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard' },
  { label: 'My Portfolio', icon: Briefcase, to: '/portfolio' },
  { label: 'AI Portfolio Analysis', icon: ChartPie, to: '/ai-portfolio-analysis' },
  { label: 'Portfolio Optimization', icon: SlidersHorizontal },
  { label: 'Performance Tracking', icon: TrendingUp },
  { label: 'Documents', icon: FileText },
  { label: 'Investor Profile', icon: UserRound, to: '/investor-profile' },
]

const SETTINGS_ITEM = { label: 'Settings', icon: Settings }

function SidebarItem({ item, onNavigate }) {
  const { label, icon: Icon, to } = item
  const content = (
    <>
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      <span className="sidebar-link-label">{label}</span>
    </>
  )

  if (to) {
    return (
      <NavLink
        to={to}
        end
        onClick={onNavigate}
        className={({ isActive }) => `sidebar-link${isActive ? ' is-active' : ''}`}
      >
        {content}
      </NavLink>
    )
  }

  // Module not built yet: a disabled button with a "Soon" tag
  return (
    <button type="button" className="sidebar-link" disabled title={`${label} is coming soon`}>
      {content}
      <span className="sidebar-soon">Soon</span>
    </button>
  )
}

// Props: isOpen (mobile drawer state) and onClose (function that closes the drawer)
function DashboardSidebar({ isOpen, onClose }) {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  // Let the Escape key close the mobile drawer
  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Asks the backend to end the session (it clears the cookie), then goes to the login page.
  // If the request fails we stay logged in and say so, instead of pretending to log out.
  const handleLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    setLogoutError('')

    try {
      await logout()
      onClose()
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(error.message)
      setIsLoggingOut(false)
    }
  }

  return (
    <aside className={`sidebar${isOpen ? ' is-open' : ''}`} aria-label="Sidebar">
      <div className="sidebar-top">
        <Logo variant="light" />
        <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close menu">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        <ul className="sidebar-list">
          {NAV_ITEMS.map((item) => (
            <li key={item.label}>
              <SidebarItem item={item} onNavigate={onClose} />
            </li>
          ))}
        </ul>
      </nav>

      <ul className="sidebar-list sidebar-bottom">
        <li>
          <SidebarItem item={SETTINGS_ITEM} />
        </li>
        <li>
          <button type="button" className="sidebar-link" onClick={handleLogout} disabled={isLoggingOut}>
            <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="sidebar-link-label">{isLoggingOut ? 'Logging out…' : 'Logout'}</span>
          </button>
        </li>
      </ul>
      {logoutError && (
        <p className="sidebar-error" role="alert">
          {logoutError}
        </p>
      )}
    </aside>
  )
}

export default DashboardSidebar
