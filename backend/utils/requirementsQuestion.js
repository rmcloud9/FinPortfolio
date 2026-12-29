// Checks and cleans the question typed on the "Based on Your Requirements" page, BEFORE any AI is involved.
// Plain functions, no network. A question that fails here costs nothing: no AI call is made.
//
// The text is treated as untrusted user input everywhere. This file only makes sure it is a sensible piece of
// text (right type, not empty, not huge, no control characters). Whether it is a FINANCIAL question is decided
// later by the relevance classifier (utils/requirementsClassifier.js), never by a keyword list.

export const MAX_QUESTION_CHARS = 1000

// The one message shown for any question outside finance. Fixed text, so no model output ever reaches the user here.
export const OUT_OF_SCOPE_MESSAGE =
  'This feature is limited to financial planning, investments and portfolio-related questions. Please enter a relevant financial question.'

// Control characters (except tab and line breaks, which become spaces below) have no place in a question
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g

// Returns { ok: true, question } with the cleaned text, or { ok: false, message } (a safe message for the user).
export function normalizeQuestion(value) {
  if (typeof value !== 'string') return { ok: false, message: 'Please enter your question as text.' }
  // Refuse absurd input early without scanning it all (the JSON body limit already caps the request itself)
  if (value.length > MAX_QUESTION_CHARS * 5) return tooLong()

  // Hidden characters removed; every run of spaces, tabs and line breaks becomes one space
  const question = value.replace(CONTROL_CHARACTERS, '').replace(/\s+/g, ' ').trim()
  if (question === '') return { ok: false, message: 'Please enter a question.' }
  if (question.length > MAX_QUESTION_CHARS) return tooLong()
  return { ok: true, question }
}

function tooLong() {
  return { ok: false, message: `Your question is too long. Please keep it under ${MAX_QUESTION_CHARS} characters.` }
}
