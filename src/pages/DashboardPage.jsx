import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import Logo from '../components/Logo'
import './DashboardPage.css'

// Temporary placeholder. The real portfolio dashboard will replace this later.
function DashboardPage() {
  const navigate = useNavigate()

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <Logo variant="dark" />
        <button type="button" className="dashboard-logout" onClick={() => navigate('/login')}>
          <LogOut size={16} aria-hidden="true" />
          Logout
        </button>
      </header>

      <main className="dashboard-main">
        <div className="dashboard-card">
          <span className="dashboard-badge">Demo session</span>
          <h1 className="dashboard-title">FinPortfolio Dashboard</h1>
          <p className="dashboard-welcome">
            Welcome to the FinPortfolio demo. This is a frontend preview, so no real sign-in
            took place.
          </p>
          <p className="dashboard-note">
            The dashboard is under development. Portfolio, planning and reporting tools will
            appear here in a later stage.
          </p>
        </div>
      </main>
    </div>
  )
}

export default DashboardPage
