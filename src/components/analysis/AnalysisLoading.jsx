import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import Panel from '../dashboard/Panel'
import './AiAnalysis.css'

// Shown while the backend prepares the analysis. A slow answer must never look like a frozen page, so there is
// a spinner, a plain explanation, grey placeholder blocks, and an extra message if it takes a while.
function AnalysisLoading() {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 10000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <>
      <Panel title="Generating your analysis">
        <div className="ai-loading" role="status" aria-live="polite">
          <RefreshCw className="ai-spin" size={22} aria-hidden="true" />
          <div>
            <p className="ai-loading-title">Analysing your portfolio…</p>
            <p className="ai-loading-text">
              We are comparing your investments with your Investor Profile. This can take a little while, so please
              keep this page open.
            </p>
            {isSlow && (
              <p className="ai-loading-text">Still working. A detailed analysis can take longer than usual.</p>
            )}
          </div>
        </div>
      </Panel>

      <div className="ai-skeleton-grid" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <div className="ai-skeleton ai-skeleton--card" key={index} />
        ))}
      </div>
      <div className="ai-skeleton ai-skeleton--block" aria-hidden="true" />
      <div className="ai-skeleton ai-skeleton--block" aria-hidden="true" />
    </>
  )
}

export default AnalysisLoading
