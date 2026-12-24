import { Banknote, Wallet, TrendingUp, Layers, Info } from 'lucide-react'
import SummaryCard from '../dashboard/SummaryCard'
import { formatCurrency, formatPercent } from '../../utils/formatters'
import { asArray } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// The headline numbers. Every figure is the backend's (`facts.portfolio`). An unavailable figure says
// "Unavailable", never 0, and the backend's own notes about missing data are shown underneath.
function AnalysisOverview({ portfolio }) {
  const { invested, currentValue, returns, valuation, count } = portfolio
  const classesTotal = asArray(portfolio.classesHeld).length + asArray(portfolio.classesNotHeld).length
  const returnTone = returns && returns.amount > 0 ? 'positive' : returns && returns.amount < 0 ? 'negative' : 'neutral'

  let currentDetail = 'No current values are recorded'
  if (currentValue) {
    currentDetail = valuation?.complete
      ? 'As you recorded it, not a live price'
      : `Only ${valuation?.investmentsWithCurrentValue} of ${valuation?.investmentsTotal} investments have a current value`
  }

  const cards = [
    { label: 'Total Invested Amount', icon: Banknote, value: invested ? formatCurrency(invested.total) : 'Unavailable', detail: 'Capital you have invested' },
    { label: 'Current Value', icon: Wallet, value: currentValue ? formatCurrency(currentValue.total) : 'Unavailable', detail: currentDetail },
    {
      label: 'Total Returns',
      icon: TrendingUp,
      value: returns ? formatCurrency(returns.amount) : 'Unavailable',
      badge: returns && typeof returns.percent === 'number' ? formatPercent(returns.percent) : undefined,
      badgeTone: returnTone,
      detail: !returns
        ? 'Needs at least one current value'
        : returns.basis === 'all_investments'
          ? 'Current value minus invested amount'
          : 'Counts only investments with a current value',
    },
    {
      label: 'Investments',
      icon: Layers,
      value: String(count ?? 0),
      detail: `Across ${asArray(portfolio.classesHeld).length} of ${classesTotal} asset classes`,
    },
  ]
  const notes = asArray(portfolio.unavailable)

  return (
    <>
      <section className="summary-grid" aria-label="Portfolio overview">
        {cards.map((card) => (
          <SummaryCard key={card.label} {...card} />
        ))}
      </section>
      {notes.length > 0 && (
        <ul className="ai-notes" aria-label="Unavailable information">
          {notes.map((note) => (
            <li className="ai-note" key={note}>
              <Info size={16} aria-hidden="true" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default AnalysisOverview
