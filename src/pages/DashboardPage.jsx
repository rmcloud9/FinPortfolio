import { Wallet, Banknote, TrendingUp, ShieldCheck } from 'lucide-react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import SummaryCard from '../components/dashboard/SummaryCard'
import AssetAllocationChart from '../components/dashboard/AssetAllocationChart'
import PortfolioPerformanceChart from '../components/dashboard/PortfolioPerformanceChart'
import RecentActivity from '../components/dashboard/RecentActivity'
import QuickActions from '../components/dashboard/QuickActions'
import {
  portfolioSummary,
  assetAllocation,
  performanceHistory,
  recentActivity,
} from '../data/dashboardData'
import { formatCurrency } from '../utils/formatters'
import { useAuth } from '../hooks/useAuth'
import './DashboardPage.css'

// The dashboard screen (still showing sample data). The frame around it comes from DashboardLayout.
function DashboardPage() {
  // This page sits behind ProtectedRoute, so a logged-in user always exists here
  const { user } = useAuth()
  const firstName = user.name.split(' ')[0]

  const { portfolioValue, investedAmount, riskProfile, investmentHorizon } = portfolioSummary

  // Returns are calculated from the two stored numbers, so they can never disagree
  const totalReturns = portfolioValue - investedAmount
  const returnsPercent = (totalReturns / investedAmount) * 100

  const summaryCards = [
    {
      label: 'Total Portfolio Value',
      icon: Wallet,
      value: formatCurrency(portfolioValue),
      detail: 'Across 5 investment categories',
    },
    {
      label: 'Total Invested Amount',
      icon: Banknote,
      value: formatCurrency(investedAmount),
      detail: 'Capital invested to date',
    },
    {
      label: 'Total Returns',
      icon: TrendingUp,
      value: formatCurrency(totalReturns),
      badge: `+${returnsPercent.toFixed(1)}%`,
      detail: 'Positive returns on invested capital',
    },
    {
      label: 'Risk Profile',
      icon: ShieldCheck,
      value: riskProfile,
      detail: `Investment horizon: ${investmentHorizon}`,
    },
  ]

  return (
    <DashboardLayout
      title={`Welcome back, ${firstName}`}
      description="Here’s an overview of your investment portfolio."
      showDemoBadge
    >
      <section className="summary-grid" aria-label="Portfolio summary">
        {summaryCards.map((card) => (
          <SummaryCard key={card.label} {...card} />
        ))}
      </section>

      <div className="dashboard-row dashboard-row--charts">
        <AssetAllocationChart allocation={assetAllocation} totalValue={portfolioValue} />
        <PortfolioPerformanceChart history={performanceHistory} />
      </div>

      <div className="dashboard-row dashboard-row--lower">
        <RecentActivity activities={recentActivity} />
        <QuickActions />
      </div>
    </DashboardLayout>
  )
}

export default DashboardPage
