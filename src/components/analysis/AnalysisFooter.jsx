import { Info } from 'lucide-react'
import { formatGeneratedAt, formatLatency } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// The disclaimer (always visible, quietly styled) and the small print about how the analysis was made.
function AnalysisFooter({ disclaimer, generatedAt, meta }) {
  const when = formatGeneratedAt(generatedAt)
  const took = formatLatency(meta?.latencyMs)
  const details = [when && `Generated ${when}`, meta?.model && `Model: ${meta.model}`, took && `Took ${took}`].filter(Boolean)

  return (
    <footer className="ai-footer">
      <p className="ai-disclaimer">
        <Info size={16} aria-hidden="true" />
        <span>{disclaimer || 'This analysis is AI-generated guidance based only on the information you recorded. It is not financial advice.'}</span>
      </p>
      {details.length > 0 && <p className="ai-meta">{details.join(' · ')}</p>}
    </footer>
  )
}

export default AnalysisFooter
