import { Link } from 'react-router-dom'
import Panel from '../dashboard/Panel'
import { asArray, assetClassLabel, monthlyFigures } from '../../utils/analysisPresentation'
import { formatCurrency } from '../../utils/formatters'
import './AiAnalysis.css'

// How the NEW money invested each month could be split. This is not a change to the existing portfolio,
// and the page says so. Amounts appear only when the backend gave them (they need a recorded capacity).
function AnalysisMonthlyPlan({ plan, capacity, definitions }) {
  const allocations = asArray(plan?.allocations)
  const hasCapacity = typeof capacity === 'number' && Number.isFinite(capacity)
  const explanations = [
    definitions?.['monthlyContributionPlan.allocations[].amount'],
    definitions?.['monthlyContributionPlan.allocations[].percentage'],
  ].filter(Boolean)

  return (
    <Panel
      title="Monthly contribution plan"
      subtitle="How the money you invest each month could be split. This is about new monthly contributions, not your existing portfolio."
    >
      {hasCapacity ? (
        <p className="ai-body ai-capacity">
          Based on your recorded monthly investment capacity of <strong>{formatCurrency(capacity)}</strong>.
        </p>
      ) : (
        <p className="ai-note ai-note--inline">
          <span>
            No monthly investment capacity is recorded, so no rupee amounts are suggested.{' '}
            <Link className="ai-inline-link" to="/investor-profile">
              Add it to your profile
            </Link>{' '}
            to get them.
          </span>
        </p>
      )}

      {explanations.length > 0 && (
        <details className="ai-definitions">
          <summary>How to read the amounts and percentages</summary>
          {explanations.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </details>
      )}

      {allocations.length === 0 ? (
        <p className="ai-empty">No monthly split was suggested.</p>
      ) : (
        <ul className="ai-plan">
          {allocations.map((item, index) => {
            const figures = monthlyFigures(item)
            return (
              <li className="ai-plan-row" key={`${item.assetClass}-${index}`}>
                <div className="ai-plan-main">
                  <h3 className="ai-card-title">{assetClassLabel(item.assetClass)}</h3>
                  <p className="ai-body">{item.reasoning}</p>
                </div>
                {figures.length > 0 && (
                  <dl className="ai-plan-figures">
                    {figures.map((figure) => (
                      <div key={figure.key}>
                        <dd>{figure.value}</dd>
                        <dt>{figure.hint}</dt>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {plan?.explanation && <p className="ai-body ai-plan-explanation">{plan.explanation}</p>}
    </Panel>
  )
}

export default AnalysisMonthlyPlan
