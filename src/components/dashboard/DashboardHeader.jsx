import { Menu, Bell, Info, UserRound } from 'lucide-react'
import './DashboardHeader.css'

// Props: investorName (first name, for the greeting), fullName and email (for the profile chip),
// and onMenuClick (opens the mobile drawer)
function DashboardHeader({ investorName, fullName, email, onMenuClick }) {
  return (
    <header className="dashboard-header">
      <div className="header-left">
        <button type="button" className="menu-button" onClick={onMenuClick} aria-label="Open menu">
          <Menu size={20} aria-hidden="true" />
        </button>
        <div>
          <h1 className="header-title">Welcome back, {investorName}</h1>
          <p className="header-description">Here&rsquo;s an overview of your investment portfolio.</p>
        </div>
      </div>

      <div className="header-right">
        <span className="demo-badge" title="All figures on this dashboard are illustrative">
          <Info size={14} aria-hidden="true" />
          Demo Data
        </span>

        {/* Visual placeholder: notifications are not built yet */}
        <button
          type="button"
          className="icon-button"
          disabled
          aria-label="Notifications (not available yet)"
          title="Notifications are not available yet"
        >
          <Bell size={18} aria-hidden="true" />
        </button>

        <div className="investor-chip">
          <span className="investor-avatar">
            <UserRound size={18} aria-hidden="true" />
          </span>
          <span className="investor-text">
            <span className="investor-name">{fullName}</span>
            <span className="investor-role">{email}</span>
          </span>
        </div>
      </div>
    </header>
  )
}

export default DashboardHeader
