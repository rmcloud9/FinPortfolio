// Everything the "Based on Your Requirements" page needs to check, label and word things.
// Plain functions, no React: easy to test. The page never decides whether a question is financial (the backend
// does): it only checks that the text is usable before sending it, and turns failures into plain words.
import { describeAnalysisError } from './analysisPresentation.js'

// The same limit as the backend (utils/requirementsQuestion.js). The backend checks it again.
export const MAX_QUESTION_CHARS = 1000

// The same sentence the backend sends for a question outside finance. Fixed text: nothing from the model is shown.
export const OUT_OF_SCOPE_MESSAGE =
  'This feature is limited to financial planning, investments and portfolio-related questions. Please enter a relevant financial question.'

export const QUESTION_PLACEHOLDER = 'Describe your financial question or what you would like to understand about your investments...'

// Suggestions only: clicking one fills the text box, where it can be edited or replaced by anything else.
export const EXAMPLE_QUESTIONS = [
  'Is my current portfolio too risky?',
  'How can I reduce the risk of my investments?',
  'Can I achieve my retirement goal with my current investments?',
  'What should I consider before investing an additional ₹50,000?',
  'What happens to my portfolio if the stock market crashes?',
  'What are the differences between fixed deposits and mutual funds?',
]

// Every run of spaces and line breaks becomes one space (the backend does the same before counting)
export const cleanQuestion = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

// Returns { ok: true, question } or { ok: false, message }
export function checkQuestion(text) {
  const question = cleanQuestion(text)
  if (question === '') return { ok: false, message: 'Please enter a question.' }
  if (question.length > MAX_QUESTION_CHARS) {
    return { ok: false, message: `Your question is too long. Please keep it under ${MAX_QUESTION_CHARS} characters.` }
  }
  return { ok: true, question }
}

// The problem as the page shows it: { kind, tone, message }.
//   tone 'guidance': the user can fix it by changing the question (blue box)    tone 'error': something went wrong (red box)
// `error` is an ApiError (services/api.js) or the small object the request controller makes for a bad question.
export function describeRequirementsError(error) {
  const status = error?.status ?? 0
  const code = error?.code ?? ''

  if (status === 422 && code === 'OUT_OF_SCOPE') return { kind: 'out_of_scope', tone: 'guidance', message: OUT_OF_SCOPE_MESSAGE }
  if (status === 400 && code === 'INVALID_QUESTION') {
    return { kind: 'invalid', tone: 'guidance', message: error?.message || 'Please check your question and try again.' }
  }
  if (status === 401) return { kind: 'unauthorized', tone: 'error', message: 'Your session has ended. Please log in again.' }
  if (status === 429) {
    return { kind: 'rate_limited', tone: 'error', message: 'You have reached the limit for now. Please wait a few minutes before asking another question.' }
  }
  // Everything else (service problems, unusable answers, timeouts, no connection) is worded like the other analysis page
  const info = describeAnalysisError(error)
  return { kind: info.kind, tone: 'error', message: info.message }
}

// A long answer text is split into paragraphs at blank lines. The text is shown as plain text, never as HTML.
export function splitParagraphs(text) {
  return String(text ?? '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
}
