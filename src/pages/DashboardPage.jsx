import { useMemo } from 'react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import DataState from '../components/dashboard/DataState'
import PortfolioSummaryCards from '../components/dashboard/PortfolioSummaryCards'
import PortfolioAllocation from '../components/dashboard/PortfolioAllocation'
import RecentInvestments from '../components/dashboard/RecentInvestments'
import QuickActions from '../components/dashboard/QuickActions'
import InvestorProfileCard from '../components/dashboard/InvestorProfileCard'
import { useAuth } from '../hooks/useAuth'
import { useInvestments } from '../hooks/useInvestments'
import { useInvestorProfile } from '../hooks/useInvestorProfile'
import { calculatePortfolioSummary } from '../utils/portfolioCalculations'
import './DashboardPage.css'

const LATEST_COUNT = 5 // how many investments the "Latest Investments" card shows

// The dashboard: an overview built from the SAME investment records as My Portfolio.
// Data flow:  MongoDB -> GET /api/investments -> useInvestments() -> calculatePortfolioSummary() -> cards and charts
function DashboardPage() {
  // This page sits behind ProtectedRoute, so a logged-in user always exists here
  const { user } = useAuth()
  const firstName = user.name.split(' ')[0]

  const { investments, isLoading, loadError, reload } = useInvestments()

  // The investor profile is loaded separately, so a problem with it never hides the investment figures
  const profileState = useInvestorProfile()

  // Recalculated only when the list of investments changes
  const summary = useMemo(() => calculatePortfolioSummary(investments), [investments])

  return (
    <DashboardLayout
      title={`Welcome back, ${firstName}`}
      description="Here’s an overview of your investment portfolio."
    >
      <DataState isLoading={isLoading} error={loadError} onRetry={reload}>
        <PortfolioSummaryCards summary={summary} showInvestmentCount />

        <InvestorProfileCard
          profile={profileState.profile}
          isLoading={profileState.isLoading}
          error={profileState.loadError}
          onRetry={profileState.reload}
        />

        <div className="dashboard-row">
          <PortfolioAllocation summary={summary} />

          {/* useInvestments keeps the list newest-first, so the first few are the latest */}
          <RecentInvestments investments={investments.slice(0, LATEST_COUNT)} totalCount={summary.count} />
        </div>

        <QuickActions />
      </DataState>
    </DashboardLayout>
  )
}

export default DashboardPage
