import Panel from './Panel'
import FormError from '../FormError'
import './DataState.css'

// Wraps any part of a page that needs data from the backend (the user's investments, their profile...):
//   while loading -> a loading message,  when the request failed -> the error and a retry button,
//   otherwise     -> the real content (children).
// Because the Dashboard and My Portfolio both use it, they behave the same way in every state.
function DataState({ isLoading, error, onRetry, title = 'Your portfolio', loadingText = 'Loading your portfolio…', children }) {
  if (isLoading) {
    return (
      <Panel title={title}>
        <p className="data-state-status" role="status">
          {loadingText}
        </p>
      </Panel>
    )
  }

  if (error) {
    return (
      <Panel title={title}>
        <FormError message={error} />
        <button type="button" className="data-state-retry" onClick={onRetry}>
          Try again
        </button>
      </Panel>
    )
  }

  return children
}

export default DataState
