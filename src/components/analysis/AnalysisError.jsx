import { Link } from 'react-router-dom'
import { CircleAlert } from 'lucide-react'
import Panel from '../dashboard/Panel'
import { describeAnalysisError } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// A failed request, in plain words, with the right next step:
//   missing Investor Profile -> link to the profile page      most other problems -> "Try again"
// Nothing is retried automatically. `hasPrevious` says an earlier analysis is still shown below.
function AnalysisError({ error, onRetry, hasPrevious = false }) {
  const info = describeAnalysisError(error)
  const isGuidance = info.kind === 'profile_required' || info.kind === 'not_configured'

  return (
    <Panel title={info.title}>
      <div className={`ai-error${isGuidance ? ' ai-error--guidance' : ''}`} role="alert" data-kind={info.kind}>
        <CircleAlert size={20} aria-hidden="true" />
        <p>{info.message}</p>
      </div>
      {hasPrevious && <p className="ai-error-note">Your previous analysis is still shown below.</p>}

      <div className="ai-actions">
        {info.goToProfile && (
          <Link className="ai-button ai-button--primary" to="/investor-profile">
            Go to Investor Profile
          </Link>
        )}
        {info.canRetry && (
          <button type="button" className="ai-button ai-button--primary" onClick={onRetry}>
            Try again
          </button>
        )}
        <Link className="ai-button ai-button--secondary" to="/dashboard">
          Back to dashboard
        </Link>
      </div>
    </Panel>
  )
}

export default AnalysisError
