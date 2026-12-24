// OPTIONAL local check that your Groq key and model really work (a REAL network call to Groq).
//
//   npm run smoke:groq
//
// It sends one generic, harmless prompt. No investor data and nothing from your database is ever sent.
// The automated tests (npm test) do NOT call Groq, so this is the only place a real call happens.
// It makes ONE request (no retries) and never prints your API key.
import { groqService, GroqError } from '../services/groqService.js'

const PROMPT = 'Reply with one short sentence confirming that you received this message. Output nothing else.'

const info = groqService.describe()
console.log('Groq smoke test (generic prompt only, no investor data)')
console.log(`  GROQ_API_KEY : ${info.hasApiKey ? 'set' : 'MISSING'}`)
console.log(`  GROQ_MODEL   : ${info.model ?? 'MISSING'}`)
console.log(`  Time limit   : ${info.timeoutMs} ms`)

if (!info.configured) {
  console.error(`\nFAILED [NOT_CONFIGURED]: add ${info.missing.join(' and ')} to backend/.env (see backend/.env.example), then run this again.`)
  process.exit(1)
}

try {
  console.log('\nCalling Groq ...')
  const result = await groqService.generateText(PROMPT)
  console.log(`\nResponse    : ${result.text.trim()}`)
  console.log(`Model       : ${result.model}`)
  console.log(`Time taken  : ${result.latencyMs} ms`)
  if (result.usage) console.log(`Tokens      : ${result.usage.promptTokens} in, ${result.usage.outputTokens} out, ${result.usage.totalTokens} total`)
  console.log('\nSUCCESS: the real Groq API call worked.')
} catch (error) {
  if (error instanceof GroqError) {
    console.error(`\nFAILED [${error.code}]: ${error.message}`)
    console.error(`  Hint  : ${error.hint}`)
    if (error.detail) console.error(`  Detail: ${error.detail}`)
  } else {
    console.error('\nFAILED (unexpected):', error?.message ?? error)
  }
  process.exit(1)
}
