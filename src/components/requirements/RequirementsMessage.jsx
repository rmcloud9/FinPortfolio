import { CircleAlert } from 'lucide-react'
import { describeRequirementsError } from '../../utils/requirementsPresentation'
import '../analysis/AiAnalysis.css'

// A problem with the question or the request, in plain words, right under the question box so the user can
// fix the text and press Generate Analysis again (the text stays in the box). Nothing technical is ever shown.
//   guidance (blue): the question needs changing (empty, too long, not about finance)
//   error (red):     something went wrong (service problem, too many requests, no connection)
function RequirementsMessage({ error }) {
  const info = describeRequirementsError(error)
  return (
    <div className={`ai-error req-message${info.tone === 'guidance' ? ' ai-error--guidance' : ''}`} role="alert" data-kind={info.kind}>
      <CircleAlert size={20} aria-hidden="true" />
      <p>{info.message}</p>
    </div>
  )
}

export default RequirementsMessage
