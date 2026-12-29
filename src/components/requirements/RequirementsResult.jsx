import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import Panel from '../dashboard/Panel'
import RequirementsNotes from './RequirementsNotes'
import { asArray } from '../../utils/analysisPresentation'
import { splitParagraphs } from '../../utils/requirementsPresentation'
import '../analysis/AiAnalysis.css'
import './Requirements.css'

// The answer to one question, laid out as the backend sent it:
//   { generatedAt, question, answeredQuestion, partiallyAnswered, context, analysis: { title, summary, sections, assumptions, missingInformation } }
// The sections are whatever the question needed (a simple question may have one or none), so nothing is forced into a template.
// Every piece of text is drawn as plain text by React (escaped): nothing the model writes is ever treated as HTML.
function RequirementsResult({ result }) {
  const { analysis, question, answeredQuestion, partiallyAnswered, context } = result
  const sections = asArray(analysis?.sections)

  return (
    <>
      <Panel title={analysis?.title || 'Your analysis'} subtitle="Based on your question">
        <p className="req-question">
          <span className="req-question-label">Your question</span>
          {question}
        </p>
        {partiallyAnswered && answeredQuestion && (
          <p className="ai-note ai-note--inline" role="note">
            <Info size={16} aria-hidden="true" />
            <span>Only the financial part of your question was answered: “{answeredQuestion}”</span>
          </p>
        )}
        {context && context.profileAvailable === false && (
          <p className="ai-note ai-note--inline" role="note">
            <Info size={16} aria-hidden="true" />
            <span>
              This answer does not use an Investor Profile because none is saved yet.{' '}
              <Link className="ai-inline-link" to="/investor-profile">Complete your Investor Profile</Link> for answers that fit you.
            </span>
          </p>
        )}
        <p className="ai-summary">{analysis?.summary}</p>
      </Panel>

      {sections.map((section, index) => (
        <Panel title={section.heading} key={`${section.heading}-${index}`}>
          {splitParagraphs(section.body).map((paragraph, paragraphIndex) => (
            <p className="ai-body req-paragraph" key={paragraphIndex}>{paragraph}</p>
          ))}
          {asArray(section.points).length > 0 && (
            <ul className="req-points">
              {asArray(section.points).map((point, pointIndex) => (
                <li key={pointIndex}>{point}</li>
              ))}
            </ul>
          )}
        </Panel>
      ))}

      <RequirementsNotes title="Assumptions" subtitle="What this answer takes for granted" items={analysis?.assumptions} />
      <RequirementsNotes title="Missing information" subtitle="Details that would make this answer more accurate" items={analysis?.missingInformation} />
    </>
  )
}

export default RequirementsResult
