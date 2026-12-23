// OPTIONAL local check that your Gemini key and model really work (a REAL network call to Google).
//
//   npm run smoke:gemini
//
// It sends one generic, harmless prompt. No investor data and nothing from your database is ever sent.
// The automated tests (npm test) do NOT call Google, so this is the only place a real call happens.
// It never prints your API key.
import { geminiService, GeminiError } from '../services/geminiService.js'

const PROMPT = 'Reply with one short sentence confirming that you received this message. Output nothing else.'

const info = geminiService.describe()
console.log('Gemini smoke test (generic prompt only, no investor data)')
console.log(`  GEMINI_API_KEY : ${info.hasApiKey ? 'set' : 'MISSING'}`)
console.log(`  GEMINI_MODEL   : ${info.model ?? 'MISSING'}`)
console.log(`  Time limit     : ${info.timeoutMs} ms`)

if (!info.configured) {
  console.error(`\nFAILED [NOT_CONFIGURED]: add ${info.missing.join(' and ')} to backend/.env (see backend/.env.example), then run this again.`)
  process.exit(1)
}

try {
  console.log('\nCalling Gemini ...')
  const result = await geminiService.generateText(PROMPT)
  console.log(`\nResponse    : ${result.text.trim()}`)
  console.log(`Model       : ${result.model}`)
  console.log(`Time taken  : ${result.latencyMs} ms`)
  if (result.usage) console.log(`Tokens      : ${result.usage.promptTokens} in, ${result.usage.outputTokens} out, ${result.usage.totalTokens} total`)
  console.log('\nSUCCESS: the real Gemini API call worked.')
} catch (error) {
  if (error instanceof GeminiError) {
    console.error(`\nFAILED [${error.code}]: ${error.message}`)
    console.error(`  Hint  : ${error.hint}`)
    if (error.detail) console.error(`  Detail: ${error.detail}`)
  } else {
    console.error('\nFAILED (unexpected):', error?.message ?? error)
  }
  process.exit(1)
}
