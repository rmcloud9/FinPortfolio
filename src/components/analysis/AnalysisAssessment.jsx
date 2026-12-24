import Panel from '../dashboard/Panel'
import { alignmentInfo } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

// The headline: Gemini's overall assessment and how well the portfolio fits the investor profile.
//   analysis: the validated `analysis` object from the backend
function AnalysisAssessment({ analysis }) {
  const alignment = alignmentInfo(analysis?.profileAlignment?.status)

  return (
    <Panel
      title="Portfolio assessment"
      subtitle="How your current portfolio fits your investor profile"
      action={<span className={`ai-chip ai-chip--${alignment.tone} ai-chip--large`}>{alignment.label}</span>}
    >
      <p className="ai-summary">{analysis?.summary || 'No overall assessment was returned.'}</p>
      <div className="ai-divider" />
      <h3 className="ai-subheading">Alignment with your profile</h3>
      <p className="ai-body">{analysis?.profileAlignment?.explanation || 'No explanation was returned.'}</p>
    </Panel>
  )
}

export default AnalysisAssessment
