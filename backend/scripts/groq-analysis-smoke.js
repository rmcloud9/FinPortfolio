// OPTIONAL local check of the FULL profile-based analysis against the REAL Groq API.
//
//   npm run smoke:groq-analysis
//
// Unlike `npm run smoke:groq` (one generic sentence), this runs the real pipeline: the real prompt, the real strict
// JSON schema and the real validation. It uses a MADE-UP investor (an Aggressive profile with a 15-year horizon and
// five made-up holdings). No database is used and no real user's data is ever sent.
//
// It makes ONE request (no retries). Run it again by hand to see how consistent the answers are. It prints, for
// every recommendation, whether "timeHorizon" is present and what it says. It never prints your API key, and it
// does not print the AI's explanations (only the short fields needed to check the structure).
import { config } from '../config/env.js'
import { generateProfileAnalysis } from '../services/profileAnalysisService.js'
import { groqService } from '../services/groqService.js'

if (config.aiProvider !== 'groq') {
  console.error(`AI_PROVIDER is "${config.aiProvider}". Set AI_PROVIDER=groq in backend/.env to test Groq, then run this again.`)
  process.exit(1)
}
const info = groqService.describe()
console.log('Groq analysis smoke test (made-up investor, no database, no real user data)')
console.log(`  GROQ_API_KEY : ${info.hasApiKey ? 'set' : 'MISSING'}`)
console.log(`  GROQ_MODEL   : ${info.model ?? 'MISSING'}`)
console.log(`  Output limit : ${config.groq.maxOutputTokens} tokens, reasoning effort ${config.groq.reasoningEffort}`)
if (!info.configured) {
  console.error(`\nFAILED [NOT_CONFIGURED]: add ${info.missing.join(' and ')} to backend/.env, then run this again.`)
  process.exit(1)
}

const profile = {
  riskTolerance: 'Aggressive',
  riskScore: 8,
  investmentGoal: 'Wealth Creation',
  investmentHorizonYears: 15, // the mandatory profile input (the AI's per-recommendation "timeHorizon" is separate)
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
  dateOfBirth: new Date('1999-03-17'),
  retirementAge: 60,
  monthlyInvestmentCapacity: 20000,
}
const holding = (assetType, investedAmount, currentValue) => ({ assetType, investedAmount, currentValue, investmentDate: new Date('2025-06-01') })
const investments = [
  holding('Stocks', 100000, 150000),
  holding('Stocks', 40000, 52000),
  holding('Bonds', 50000, 55000),
  holding('Fixed Deposits', 50000, 52500),
  holding('Mutual Funds', 30000, 33000),
]

try {
  console.log('\nCalling Groq (one request) ...')
  const result = await generateProfileAnalysis({ profile, investments })
  const { recommendations, monthlyContributionPlan, observations } = result.analysis
  console.log(`\nSUCCESS: Groq answered and the answer passed validation (${result.meta.latencyMs} ms, model ${result.meta.model}).`)
  console.log(`  profile horizon sent : ${result.facts.profile.investmentHorizonYears} years`)
  console.log(`  alignment            : ${result.analysis.profileAlignment.status}`)
  console.log(`  observations         : ${observations.length}`)
  console.log(`  recommendations      : ${recommendations.length}`)
  recommendations.forEach((item, index) => {
    const present = Object.prototype.hasOwnProperty.call(item, 'timeHorizon')
    console.log(`    #${index + 1} ${item.assetClass.padEnd(14)} ${item.action.padEnd(9)} timeHorizon ${present ? 'present' : 'MISSING'}: ${item.timeHorizon === null ? 'null' : JSON.stringify(item.timeHorizon)}`)
  })
  console.log(`  monthly allocations  : ${monthlyContributionPlan.allocations.length}`)
  console.log('\nNote: this proves ONE real call worked. Run it a few more times by hand to judge reliability.')
} catch (error) {
  console.error(`\nFAILED [${error.code ?? 'UNEXPECTED'}]: ${error.message}`)
  if (error.hint) console.error(`  Hint  : ${error.hint}`)
  if (error.detail) console.error(`  Detail: ${error.detail}`)
  if (!error.code) console.error(`  ${error?.stack ?? error}`)
  process.exit(1)
}
