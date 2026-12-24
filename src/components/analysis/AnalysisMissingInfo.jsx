import { CircleHelp } from 'lucide-react'
import Panel from '../dashboard/Panel'
import { asArray } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// What the AI said it could not know. Adding these details makes the next analysis better.
function AnalysisMissingInfo({ items }) {
  const list = asArray(items)

  return (
    <Panel title="Missing information" subtitle="Details that would make this analysis more reliable">
      {list.length === 0 ? (
        <p className="ai-empty">The AI did not flag any missing information.</p>
      ) : (
        <ul className="ai-missing">
          {list.map((item) => (
            <li key={item}>
              <CircleHelp size={16} aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export default AnalysisMissingInfo
