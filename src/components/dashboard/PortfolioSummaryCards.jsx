import { Wallet, Banknote, TrendingUp, Layers } from 'lucide-react'
import SummaryCard from './SummaryCard'
import { formatCurrency, formatPercent } from '../../utils/formatters'
import { ASSET_TYPES } from '../../utils/assetTypes'

// The row of headline numbers, built from the result of calculatePortfolioSummary().
// The Dashboard and My Portfolio both use it, so their figures and wording can never differ.
//   showInvestmentCount: adds a fourth card with the number of investments (used on the Dashboard)
function PortfolioSummaryCards({ summary, showInvestmentCount = false }) {
  const { count, classesHeld, totalInvested, portfolioValue, totalReturns, returnPercent } = summary
  const returnTone = totalReturns > 0 ? 'positive' : totalReturns < 0 ? 'negative' : 'neutral'

  const cards = [
    {
      label: 'Total Portfolio Value',
      icon: Wallet,
      value: formatCurrency(portfolioValue),
      detail: count === 0 ? 'No investments yet' : `Across ${count} investment${count === 1 ? '' : 's'}`,
    },
    {
      label: 'Total Invested Amount',
      icon: Banknote,
      value: formatCurrency(totalInvested),
      detail: 'Capital you have invested',
    },
    {
      label: 'Total Returns',
      icon: TrendingUp,
      value: formatCurrency(totalReturns),
      badge: formatPercent(returnPercent),
      badgeTone: returnTone,
      detail: 'Portfolio value minus invested amount',
    },
  ]

  if (showInvestmentCount) {
    cards.push({
      label: 'Investments',
      icon: Layers,
      value: String(count),
      detail: count === 0 ? 'Add your first investment' : `Across ${classesHeld} of ${ASSET_TYPES.length} asset classes`,
    })
  }

  return (
    <section className={`summary-grid${showInvestmentCount ? '' : ' summary-grid--three'}`} aria-label="Portfolio summary">
      {cards.map((card) => (
        <SummaryCard key={card.label} {...card} />
      ))}
    </section>
  )
}

export default PortfolioSummaryCards
