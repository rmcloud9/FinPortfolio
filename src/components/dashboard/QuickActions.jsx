import { Link } from 'react-router-dom'
import { Plus, ChartPie, Upload, ArrowRight } from 'lucide-react'
import Panel from './Panel'
import { CURRENT_PROFILE_ANALYSIS_PATH } from '../../utils/sidebarNavigation'
import './QuickActions.css'

// An action with a `to` address is a working link; the others are planned features.
const ACTIONS = [
  { title: 'Add Investment', description: 'Record a new holding in your portfolio.', icon: Plus, to: '/portfolio' },
  { title: 'Portfolio Analysis', description: 'See how your portfolio fits your investor profile.', icon: ChartPie, to: CURRENT_PROFILE_ANALYSIS_PATH },
  { title: 'Upload Document', description: 'Store statements and investment documents.', icon: Upload },
]

// Features that are not built yet are disabled buttons with a visible "Coming soon" tag.
function QuickActions() {
  return (
    <Panel title="Quick Actions" subtitle="Shortcuts and planned features">
      <ul className="quick-actions">
        {ACTIONS.map(({ title, description, icon: Icon, to }) => {
          const content = (
            <>
              <span className="quick-action-icon">
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="quick-action-text">
                <span className="quick-action-heading">
                  <span className="quick-action-title">{title}</span>
                  {!to && <span className="quick-action-tag">Coming soon</span>}
                </span>
                <span className="quick-action-description">{description}</span>
              </span>
            </>
          )

          return (
            <li key={title}>
              {to ? (
                <Link to={to} className="quick-action quick-action--link">
                  {content}
                  <ArrowRight className="quick-action-arrow" size={18} aria-hidden="true" />
                </Link>
              ) : (
                <button type="button" className="quick-action" disabled>
                  {content}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

export default QuickActions
