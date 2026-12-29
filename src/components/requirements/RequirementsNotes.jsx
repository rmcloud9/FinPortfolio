import { CircleHelp } from 'lucide-react'
import Panel from '../dashboard/Panel'
import { asArray } from '../../utils/analysisPresentation'
import '../analysis/AiAnalysis.css'

// A short list under a title (the answer's assumptions, or the personal details it was missing).
// Nothing is drawn when the list is empty: these sections only appear when they apply.
function RequirementsNotes({ title, subtitle, items }) {
  const list = asArray(items)
  if (list.length === 0) return null

  return (
    <Panel title={title} subtitle={subtitle}>
      <ul className="ai-missing">
        {list.map((item, index) => (
          <li key={`${item}-${index}`}>
            <CircleHelp size={16} aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export default RequirementsNotes
