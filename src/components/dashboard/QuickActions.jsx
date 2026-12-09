import { Plus, SlidersHorizontal, Upload } from 'lucide-react'
import Panel from './Panel'
import './QuickActions.css'

const ACTIONS = [
  { title: 'Add Investment', description: 'Record a new holding in your portfolio.', icon: Plus },
  { title: 'Optimize Portfolio', description: 'Review a suggested allocation for your goals.', icon: SlidersHorizontal },
  { title: 'Upload Document', description: 'Store statements and investment documents.', icon: Upload },
]

// These features are not built yet, so the buttons are disabled and clearly labelled.
function QuickActions() {
  return (
    <Panel title="Quick Actions" subtitle="Planned features, not available yet">
      <ul className="quick-actions">
        {ACTIONS.map(({ title, description, icon: Icon }) => (
          <li key={title}>
            <button type="button" className="quick-action" disabled>
              <span className="quick-action-icon">
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="quick-action-text">
                <span className="quick-action-title">{title}</span>
                <span className="quick-action-description">{description}</span>
              </span>
              <span className="quick-action-tag">Coming soon</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export default QuickActions
