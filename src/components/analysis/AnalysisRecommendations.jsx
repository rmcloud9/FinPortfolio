import Panel from '../dashboard/Panel'
import { actionInfo, asArray, assetClassLabel, recommendationFigures } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// One card per recommendation. A number is shown only when the backend gave one: a missing amount or
// percentage shows no figure at all (never "0%"), and the reasoning is shown either way.
// `definitions` (from the backend) explains what the amounts and percentages mean.
function AnalysisRecommendations({ recommendations, definitions }) {
  const items = asArray(recommendations)
  const explanations = [definitions?.['recommendations[].suggestedAmount'], definitions?.['recommendations[].suggestedPercentage']].filter(Boolean)

  return (
    <Panel title="AI recommendations" subtitle="Suggestions to consider. Nothing is bought, sold or changed for you.">
      {explanations.length > 0 && (
        <details className="ai-definitions">
          <summary>How to read the amounts and percentages</summary>
          {explanations.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </details>
      )}

      {items.length === 0 ? (
        <p className="ai-empty">No specific changes were recommended.</p>
      ) : (
        <div className="ai-card-grid ai-card-grid--wide">
          {items.map((item, index) => {
            const action = actionInfo(item.action)
            const figures = recommendationFigures(item)
            return (
              <article className="ai-card" key={`${item.title}-${index}`}>
                <div className="ai-card-chips">
                  <span className={`ai-chip ai-chip--${action.tone}`}>{action.label}</span>
                  <span className="ai-chip ai-chip--neutral">{assetClassLabel(item.assetClass)}</span>
                </div>
                <h3 className="ai-card-title">{item.title}</h3>

                {figures.length > 0 && (
                  <dl className="ai-figures">
                    {figures.map((figure) => (
                      <div className="ai-figure" key={figure.key}>
                        <dt>{figure.label}</dt>
                        <dd>{figure.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                <h4 className="ai-card-label">Why</h4>
                <p className="ai-body">{item.reasoning}</p>
                <h4 className="ai-card-label">Risks and trade-offs</h4>
                <p className="ai-body">{item.risks}</p>
                {item.timeHorizon && <p className="ai-horizon">Time horizon: {item.timeHorizon}</p>}
              </article>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

export default AnalysisRecommendations
