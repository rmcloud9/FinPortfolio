import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Panel from './Panel'
import FormError from '../FormError'
import { riskToleranceLabel, yearsLabel } from '../../utils/investorProfileOptions'
import './InvestorProfileCard.css'

// A small summary of the investor profile for the Dashboard. It handles its own loading and error
// states, so a problem here never hides the investment figures. Props come from useInvestorProfile().
function InvestorProfileCard({ profile, isLoading, error, onRetry }) {
  if (isLoading) {
    return (
      <Panel title="Investor Profile">
        <p className="profile-card-text" role="status">
          Loading your investor profile…
        </p>
      </Panel>
    )
  }

  if (error) {
    return (
      <Panel title="Investor Profile">
        <FormError message={error} />
        <button type="button" className="profile-card-retry" onClick={onRetry}>
          Try again
        </button>
      </Panel>
    )
  }

  if (!profile) {
    return (
      <Panel title="Investor Profile">
        <div className="profile-card-prompt">
          <p className="profile-card-text">
            Complete your investor profile to prepare for personalized portfolio optimization.
          </p>
          <Link className="profile-card-link" to="/investor-profile">
            Complete your profile
          </Link>
        </div>
      </Panel>
    )
  }

  const editLink = (
    <Link className="panel-link" to="/investor-profile">
      Edit profile
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  )

  return (
    <Panel title="Investor Profile" subtitle="Your saved investing preferences" action={editLink}>
      <dl className="profile-card-facts">
        <div>
          <dt>Investment goal</dt>
          <dd>{profile.investmentGoal}</dd>
        </div>
        <div>
          <dt>Risk tolerance</dt>
          <dd>{riskToleranceLabel(profile.riskTolerance)}</dd>
        </div>
        <div>
          <dt>Time horizon</dt>
          <dd>{yearsLabel(profile.investmentHorizonYears)}</dd>
        </div>
        <div>
          <dt>Liquidity needs</dt>
          <dd>{profile.liquidityNeeds}</dd>
        </div>
      </dl>
    </Panel>
  )
}

export default InvestorProfileCard
