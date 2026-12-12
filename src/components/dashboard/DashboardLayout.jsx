import { useState } from 'react'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import { useAuth } from '../../hooks/useAuth'
import './DashboardLayout.css'

// The frame around every logged-in page: sidebar + header + a content area for `children`.
// It also remembers whether the mobile menu drawer is open.
function DashboardLayout({ title, description, showDemoBadge = false, children }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  // Pages using this layout sit behind ProtectedRoute, so a logged-in user always exists here
  const { user } = useAuth()

  return (
    <div className="dashboard-shell">
      <DashboardSidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      {/* Dark overlay behind the mobile drawer; clicking it closes the menu */}
      {isSidebarOpen && (
        <div className="dashboard-overlay" onClick={() => setIsSidebarOpen(false)} aria-hidden="true" />
      )}

      <div className="dashboard-content">
        <div className="dashboard-container">
          <DashboardHeader
            title={title}
            description={description}
            showDemoBadge={showDemoBadge}
            fullName={user.name}
            email={user.email}
            onMenuClick={() => setIsSidebarOpen(true)}
          />
          <main className="dashboard-main">{children}</main>
        </div>
      </div>
    </div>
  )
}

export default DashboardLayout
