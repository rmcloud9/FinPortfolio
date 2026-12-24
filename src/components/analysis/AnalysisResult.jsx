import { Link } from 'react-router-dom'
import { Briefcase } from 'lucide-react'
import Panel from '../dashboard/Panel'
import AnalysisAssessment from './AnalysisAssessment'
import AnalysisOverview from './AnalysisOverview'
import AnalysisAllocation from './AnalysisAllocation'
import AnalysisProfile from './AnalysisProfile'
import AnalysisObservations from './AnalysisObservations'
import AnalysisRecommendations from './AnalysisRecommendations'
import AnalysisMonthlyPlan from './AnalysisMonthlyPlan'
import AnalysisMissingInfo from './AnalysisMissingInfo'
import './AiAnalysis.css'

// A finished analysis, laid out section by section. `result` is the backend response as it is:
//   { generatedAt, disclaimer, facts: { profile, portfolio }, analysis, definitions, meta }
// `facts` are the backend's calculations. `analysis` is the validated assessment. They are kept apart.
// The page ends with the Missing information section: no footer, disclaimer or generation details are shown here.
// (The "Last generated" time is shown by the page itself, next to the Regenerate button.)
function AnalysisResult({ result }) {
  const { facts, analysis, definitions } = result
  const portfolio = facts?.portfolio
  const profile = facts?.profile
  const hasInvestments = Boolean(portfolio?.hasInvestments)

  return (
    <>
      <AnalysisAssessment analysis={analysis} />

      {hasInvestments ? (
        <>
          <AnalysisOverview portfolio={portfolio} />
          <div className="ai-row">
            <AnalysisAllocation portfolio={portfolio} />
            <AnalysisProfile profile={profile} />
          </div>
        </>
      ) : (
        <div className="ai-row">
          <Panel title="No investments yet" subtitle="There is no existing portfolio to evaluate">
            <div className="ai-empty-portfolio">
              <span className="ai-empty-icon">
                <Briefcase size={24} aria-hidden="true" />
              </span>
              <p>
                This analysis is based on your Investor Profile only. Add the investments you hold and generate a new
                analysis to see how your portfolio fits your goals.
              </p>
              <Link className="ai-button ai-button--secondary" to="/portfolio">
                Go to My Portfolio
              </Link>
            </div>
          </Panel>
          <AnalysisProfile profile={profile} />
        </div>
      )}

      <AnalysisObservations observations={analysis?.observations} />
      <AnalysisRecommendations recommendations={analysis?.recommendations} definitions={definitions} />
      <AnalysisMonthlyPlan plan={analysis?.monthlyContributionPlan} capacity={profile?.monthlyInvestmentCapacity} definitions={definitions} />
      <AnalysisMissingInfo items={analysis?.missingInformation} />
    </>
  )
}

export default AnalysisResult
