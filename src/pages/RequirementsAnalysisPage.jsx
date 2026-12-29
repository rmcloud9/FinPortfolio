import { useEffect, useRef, useState } from 'react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import RequirementsForm from '../components/requirements/RequirementsForm'
import RequirementsMessage from '../components/requirements/RequirementsMessage'
import RequirementsLoading from '../components/requirements/RequirementsLoading'
import RequirementsResult from '../components/requirements/RequirementsResult'
import { useRequirementsAnalysis } from '../hooks/useRequirementsAnalysis'
import '../components/analysis/AiAnalysis.css'
import '../components/requirements/Requirements.css'

// Portfolio Analysis > Based on Your Requirements: the user types their own financial question and gets one answer.
//
//   * Nothing is requested when the page opens. The question is sent when the user presses Generate Analysis.
//   * The backend first checks that the question is about finance. If it is not, the user sees a short message
//     under the question box and no answer. Otherwise the answer appears below, on this same page.
//   * While a request runs, the button and the examples are locked, so the same question cannot be sent twice.
//   * The user can change the text and ask again at any time. Nothing here changes the user's investments or profile.
function RequirementsAnalysisPage() {
  const [question, setQuestion] = useState('')
  const { status, data, error, submit } = useRequirementsAnalysis()
  const outputRef = useRef(null)

  const isLoading = status === 'loading'

  // When a question is sent, bring the result area into view (on a small screen it starts below the fold)
  useEffect(() => {
    if (status === 'loading' && typeof outputRef.current?.scrollIntoView === 'function') {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      outputRef.current.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    }
  }, [status])

  return (
    <DashboardLayout
      title="Based on Your Requirements"
      description="Ask your own financial or investment question and get an answer that takes your profile and portfolio into account."
    >
      <RequirementsForm value={question} onChange={setQuestion} onSubmit={() => submit(question)} isLoading={isLoading}>
        {status === 'error' && <RequirementsMessage error={error} />}
      </RequirementsForm>

      <div ref={outputRef} className="req-output">
        {isLoading && <RequirementsLoading />}
        {status === 'success' && data && <RequirementsResult result={data} />}
      </div>
    </DashboardLayout>
  )
}

export default RequirementsAnalysisPage
