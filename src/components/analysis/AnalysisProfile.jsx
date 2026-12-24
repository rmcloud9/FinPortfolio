import { Link } from 'react-router-dom'
import Panel from '../dashboard/Panel'
import { profileFacts } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// The investor profile the analysis was based on (`facts.profile`). Optional details the user never
// entered are shown as "Not provided". They are not guessed.
function AnalysisProfile({ profile }) {
  return (
    <Panel
      title="Investor profile"
      subtitle="What this analysis is based on"
      action={
        <Link className="panel-link" to="/investor-profile">
          Edit profile
        </Link>
      }
    >
      <dl className="ai-facts">
        {profileFacts(profile).map((fact) => (
          <div className="ai-fact" key={fact.label}>
            <dt>{fact.label}</dt>
            <dd className={fact.value === 'Not provided' ? 'ai-fact-empty' : undefined}>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

export default AnalysisProfile
