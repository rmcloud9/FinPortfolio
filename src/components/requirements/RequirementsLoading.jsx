import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import Panel from '../dashboard/Panel'
import '../analysis/AiAnalysis.css'

// Shown while the question is being checked and answered. There is a spinner, a plain explanation and grey
// placeholder blocks, so a slow answer never looks like a frozen page.
function RequirementsLoading() {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 10000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <>
      <Panel title="Preparing your analysis">
        <div className="ai-loading" role="status" aria-live="polite">
          <RefreshCw className="ai-spin" size={22} aria-hidden="true" />
          <div>
            <p className="ai-loading-title">Working on your question…</p>
            <p className="ai-loading-text">
              We are checking your question and preparing an answer that takes your profile and portfolio into account.
              This can take a little while, so please keep this page open.
            </p>
            {isSlow && <p className="ai-loading-text">Still working. A detailed answer can take longer than usual.</p>}
          </div>
        </div>
      </Panel>
      <div className="ai-skeleton ai-skeleton--block" aria-hidden="true" />
    </>
  )
}

export default RequirementsLoading
