import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Panel from './Panel'
import { CATEGORY_COLORS, FALLBACK_CATEGORY_COLOR } from './categoryColors'
import { calculateReturn } from '../../utils/portfolioCalculations'
import { formatCurrency, formatSignedCurrency, formatPercent, formatDate } from '../../utils/formatters'
import './RecentInvestments.css'

// The user's latest investments (real records). Props:
//   investments: the few investments to show (the page passes the newest ones)
//   totalCount: how many investments the user has in total
function RecentInvestments({ investments, totalCount }) {
  const viewAll =
    totalCount > 0 ? (
      <Link className="panel-link" to="/portfolio">
        View all
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    ) : undefined

  return (
    <Panel
      title="Latest Investments"
      subtitle={totalCount === 0 ? 'Nothing added yet' : 'Your most recent investments by date'}
      action={viewAll}
    >
      {investments.length === 0 ? (
        <div className="recent-empty">
          <p>You have not added any investments yet.</p>
          <Link className="recent-empty-link" to="/portfolio">
            Add your first investment
          </Link>
        </div>
      ) : (
        <ul className="recent-list">
          {investments.map((investment) => {
            const { amount, percent } = calculateReturn(investment.investedAmount, investment.currentValue)
            const tone = amount > 0 ? 'positive' : amount < 0 ? 'negative' : 'neutral'

            return (
              <li className="recent-item" key={investment.id}>
                <div className="recent-main">
                  <p className="recent-name">{investment.assetName}</p>
                  <p className="recent-meta">
                    <span
                      className="recent-dot"
                      style={{ backgroundColor: CATEGORY_COLORS[investment.assetType] ?? FALLBACK_CATEGORY_COLOR }}
                      aria-hidden="true"
                    />
                    {investment.assetType}
                    <span aria-hidden="true">·</span>
                    {formatDate(investment.investmentDate)}
                  </p>
                  <p className="recent-meta">Invested {formatCurrency(investment.investedAmount)}</p>
                </div>
                <div className="recent-figures">
                  <p className="recent-value">{formatCurrency(investment.currentValue)}</p>
                  <p className={`recent-return recent-return--${tone}`}>
                    {formatSignedCurrency(amount)} ({formatPercent(percent)})
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

export default RecentInvestments
