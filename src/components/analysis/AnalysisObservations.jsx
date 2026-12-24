import Panel from '../dashboard/Panel'
import { asArray, categoryInfo } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// Gemini's observations about risk, concentration, diversification and goal fit, one card each.
function AnalysisObservations({ observations }) {
  const items = asArray(observations)

  return (
    <Panel title="Key observations" subtitle="What stands out about your portfolio">
      {items.length === 0 ? (
        <p className="ai-empty">No specific observations were returned.</p>
      ) : (
        <div className="ai-card-grid">
          {items.map((item, index) => {
            const category = categoryInfo(item.category)
            return (
              <article className="ai-card" key={`${item.title}-${index}`}>
                <span className={`ai-chip ai-chip--${category.tone}`}>{category.label}</span>
                <h3 className="ai-card-title">{item.title}</h3>
                <p className="ai-body">{item.explanation}</p>
              </article>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

export default AnalysisObservations
