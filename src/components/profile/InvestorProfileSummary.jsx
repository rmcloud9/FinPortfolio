import Panel from '../dashboard/Panel'
import {
  RISK_QUESTIONS,
  LIQUIDITY_OPTIONS,
  EXPERIENCE_OPTIONS,
  INVESTMENT_GOALS,
  MAX_RISK_SCORE,
  RISK_TOLERANCE_INFO,
  RISK_DISCLAIMER,
  answerTitle,
  optionDescription,
  yearsLabel,
} from '../../utils/investorProfileOptions'
import { formatLocalDate } from '../../utils/formatters'
import './InvestorProfileSummary.css'
import './InvestorProfileForm.css'

// Shows a saved profile in an organised summary, with buttons to edit it or retake the risk questions.
//   profile: the profile from the API    onEdit() / onRetake(): called by the buttons
function InvestorProfileSummary({ profile, onEdit, onRetake }) {
  const risk = RISK_TOLERANCE_INFO[profile.riskTolerance]

  const actions = (
    <div className="profile-summary-actions">
      <button type="button" className="profile-button profile-button--primary" onClick={onEdit}>
        Edit Profile
      </button>
      <button type="button" className="profile-button profile-button--secondary" onClick={onRetake}>
        Retake Risk Assessment
      </button>
    </div>
  )

  return (
    <>
      <Panel
        title="Your investor profile"
        subtitle={`Last updated ${formatLocalDate(profile.updatedAt)}`}
        action={actions}
      >
        <dl className="profile-facts">
          <div className="profile-fact">
            <dt>Investment goal</dt>
            <dd>{profile.investmentGoal}</dd>
            <p>{optionDescription(INVESTMENT_GOALS, profile.investmentGoal)}</p>
          </div>
          <div className="profile-fact">
            <dt>Time horizon</dt>
            <dd>{yearsLabel(profile.investmentHorizonYears)}</dd>
            <p>How long you plan to keep your money invested.</p>
          </div>
          <div className="profile-fact">
            <dt>Liquidity needs</dt>
            <dd>{profile.liquidityNeeds}</dd>
            <p>{optionDescription(LIQUIDITY_OPTIONS, profile.liquidityNeeds)}</p>
          </div>
          <div className="profile-fact">
            <dt>Investment experience</dt>
            <dd>{profile.investmentExperience}</dd>
            <p>{optionDescription(EXPERIENCE_OPTIONS, profile.investmentExperience)}</p>
          </div>
        </dl>
      </Panel>

      <Panel title="Risk tolerance" subtitle="Worked out from your three risk questions">
        <div className="risk-result">
          <span className={`risk-badge risk-badge--${profile.riskTolerance.toLowerCase()}`}>{risk?.label ?? profile.riskTolerance}</span>
          <p className="risk-score">
            Score: <strong>{profile.riskScore}</strong> out of {MAX_RISK_SCORE}
          </p>
        </div>
        {risk && <p className="risk-description">{risk.description}</p>}

        <h3 className="risk-answers-title">Your answers</h3>
        <ol className="risk-answers">
          {RISK_QUESTIONS.map((question) => (
            <li key={question.id}>
              <span className="risk-answer-question">{question.question}</span>
              <span className="risk-answer-value">{answerTitle(question.id, profile.riskAssessmentAnswers[question.id])}</span>
            </li>
          ))}
        </ol>

        <p className="profile-disclaimer">{RISK_DISCLAIMER}</p>
      </Panel>

      <p className="profile-footnote">
        These are your general preferences. Portfolio optimization is not available yet. When it is, you will be
        able to try different investment amounts and durations without changing this profile.
      </p>
    </>
  )
}

export default InvestorProfileSummary
