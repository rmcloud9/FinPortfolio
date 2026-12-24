import { useEffect, useId, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, X } from 'lucide-react'
import Logo from '../Logo'
import { useAuth } from '../../hooks/useAuth'
import { NAV_ITEMS, SETTINGS_ITEM, hasActiveChild, isChildActive, isGroup } from '../../utils/sidebarNavigation'
import './DashboardSidebar.css'

// What the sidebar contains lives in utils/sidebarNavigation.js. This file only draws it.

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

// One entry of a submenu: a link to a real page, or a visible but disabled "Coming Soon" button.
// The disabled button has no address and no click handler, so it cannot take the user anywhere.
// "Active" comes from the same rule that opens the group (isChildActive), so the two always agree.
function SidebarSubItem({ child, pathname, onNavigate }) {
  if (child.to) {
    const active = isChildActive(child, pathname)
    return (
      <Link
        to={child.to}
        onClick={onNavigate}
        className={`sidebar-sublink${active ? ' is-active' : ''}`}
        aria-current={active ? 'page' : undefined}
      >
        <span className="sidebar-link-label">{child.label}</span>
      </Link>
    )
  }

  return (
    <button type="button" className="sidebar-sublink" disabled title={`${child.label} is coming soon`}>
      <span className="sidebar-link-label">{child.label}</span>
      <span className="sidebar-soon">Coming Soon</span>
    </button>
  )
}

// A heading that expands or collapses a submenu (a real <button>, so Enter and Space work and screen readers
// hear "expanded" or "collapsed"). It starts open when the user is already on one of its pages, and it opens
// by itself when the user arrives on one of them. Clicking it never closes the mobile drawer: only choosing
// a page does.
function SidebarGroup({ item, onNavigate }) {
  const { label, icon: Icon, children } = item
  const { pathname } = useLocation()
  const onChildPage = hasActiveChild(item, pathname)
  const [isOpen, setIsOpen] = useState(onChildPage)
  const submenuId = useId()

  useEffect(() => {
    if (onChildPage) setIsOpen(true)
  }, [onChildPage])

  return (
    <>
      <button
        type="button"
        className={`sidebar-link sidebar-group-toggle${onChildPage ? ' has-active-child' : ''}`}
        aria-expanded={isOpen}
        aria-controls={submenuId}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        <span className="sidebar-link-label">{label}</span>
        <ChevronDown className={`sidebar-chevron${isOpen ? ' is-open' : ''}`} size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <ul id={submenuId} className="sidebar-submenu" hidden={!isOpen} aria-label={`${label} options`}>
        {children.map((child) => (
          <li key={child.label}>
            <SidebarSubItem child={child} pathname={pathname} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </>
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
              {isGroup(item) ? <SidebarGroup item={item} onNavigate={onClose} /> : <SidebarItem item={item} onNavigate={onClose} />}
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
