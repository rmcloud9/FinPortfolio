import { RefreshCw } from 'lucide-react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import AnalysisLoading from '../components/analysis/AnalysisLoading'
import AnalysisError from '../components/analysis/AnalysisError'
import AnalysisResult from '../components/analysis/AnalysisResult'
import { useProfileAnalysis } from '../hooks/useProfileAnalysis'
import { formatGeneratedAt } from '../utils/analysisPresentation'
import '../components/analysis/AiAnalysis.css'

// Portfolio Analysis (based on the current Investor Profile): asks the backend for the analysis when the page opens (once). The backend answers at
// once with its saved analysis when the profile and investments have not changed, and otherwise generates a new
// one (that takes a moment, so a loading state is shown). Then the result or a clear error is shown, with the
// time it was generated. "Regenerate Analysis" always asks for a brand-new one.
// Nothing is retried automatically, and nothing here changes the user's investments.
function AiPortfolioAnalysisPage() {
  const { status, data, error, regenerate } = useProfileAnalysis()

  // 'idle' is the instant before the first request starts: it looks the same as loading
  const isLoading = status === 'idle' || status === 'loading'
  const generatedAt = !isLoading && data ? formatGeneratedAt(data.generatedAt) : null

  return (
    <DashboardLayout
      title="Portfolio Analysis"
      description="How well your investments fit your investor profile, with suggestions to consider."
    >
      <div className="ai-toolbar">
        <p className="ai-toolbar-text">
          {isLoading
            ? 'Generating a new analysis…'
            : generatedAt
              ? `Last generated ${generatedAt}`
              : 'No analysis is available yet.'}
        </p>
        <button type="button" className="ai-button ai-button--primary" onClick={regenerate} disabled={isLoading}>
          <RefreshCw className={isLoading ? 'ai-spin' : undefined} size={16} aria-hidden="true" />
          {isLoading ? 'Generating…' : 'Regenerate Analysis'}
        </button>
      </div>

      {isLoading && <AnalysisLoading />}
      {!isLoading && status === 'error' && <AnalysisError error={error} onRetry={regenerate} hasPrevious={Boolean(data)} />}
      {!isLoading && data && <AnalysisResult result={data} />}
    </DashboardLayout>
  )
}

export default AiPortfolioAnalysisPage
