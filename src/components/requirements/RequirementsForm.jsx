import { useRef } from 'react'
import { Send } from 'lucide-react'
import Panel from '../dashboard/Panel'
import { EXAMPLE_QUESTIONS, MAX_QUESTION_CHARS, QUESTION_PLACEHOLDER, cleanQuestion } from '../../utils/requirementsPresentation'
import '../analysis/AiAnalysis.css'
import './Requirements.css'

// The question box, the example questions and the Generate Analysis button.
//   value / onChange(text)   the text in the box (kept by the page)
//   onSubmit()               the user pressed Generate Analysis (or Ctrl/Cmd + Enter)
//   isLoading                a request is running: the box and the examples are locked and the button is disabled
//   children                 a message to show under the box (see RequirementsMessage)
// The examples only fill the box. The user can edit them or write anything else.
function RequirementsForm({ value, onChange, onSubmit, isLoading, children }) {
  const textareaRef = useRef(null)
  const length = cleanQuestion(value).length
  const isTooLong = length > MAX_QUESTION_CHARS

  const handleSubmit = (event) => {
    event.preventDefault()
    onSubmit()
  }

  const pickExample = (example) => {
    onChange(example)
    textareaRef.current?.focus()
  }

  return (
    <Panel title="Your question" subtitle="Ask about your portfolio, your goals or any investing topic">
      <form className="req-form" onSubmit={handleSubmit} noValidate>
        <label className="req-label" htmlFor="requirements-question">
          Describe your financial question or requirement
        </label>
        <textarea
          id="requirements-question"
          ref={textareaRef}
          className={`req-textarea${isTooLong ? ' req-textarea--over' : ''}`}
          rows={6}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              onSubmit()
            }
          }}
          placeholder={QUESTION_PLACEHOLDER}
          readOnly={isLoading}
          aria-describedby="requirements-counter"
          aria-invalid={isTooLong}
        />
        <div className="req-meta">
          <span id="requirements-counter" className={`req-counter${isTooLong ? ' req-counter--over' : ''}`}>
            {length.toLocaleString('en-IN')} / {MAX_QUESTION_CHARS.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="req-examples">
          <p className="req-examples-title">Not sure what to ask? Try one of these</p>
          <ul className="req-example-list">
            {EXAMPLE_QUESTIONS.map((example) => (
              <li key={example}>
                <button type="button" className="req-example" onClick={() => pickExample(example)} disabled={isLoading}>
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {children}

        <div className="req-actions">
          <button type="submit" className="ai-button ai-button--primary" disabled={isLoading}>
            <Send size={16} aria-hidden="true" />
            {isLoading ? 'Generating…' : 'Generate Analysis'}
          </button>
        </div>
      </form>
    </Panel>
  )
}

export default RequirementsForm
