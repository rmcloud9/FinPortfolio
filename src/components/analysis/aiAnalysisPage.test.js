// Renders the REAL Portfolio Analysis page and components to HTML (server-side, inside Node) and checks what the user
// would see in each state. Also checks that the route is protected and that the API request carries the login cookie.
// No browser, no backend, no Gemini and no extra test library are needed.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createSsrLoader } from '../../test/viteSsr.js'

let ssr
let mod = {}
const render = (element, path = '/') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))

before(async () => {
  ssr = await createSsrLoader()
  mod = {
    App: (await ssr.load('/src/App.jsx')).default,
    AuthContext: (await ssr.load('/src/context/AuthContext.js')).AuthContext,
    Result: (await ssr.load('/src/components/analysis/AnalysisResult.jsx')).default,
    Error: (await ssr.load('/src/components/analysis/AnalysisError.jsx')).default,
    Loading: (await ssr.load('/src/components/analysis/AnalysisLoading.jsx')).default,
    Recommendations: (await ssr.load('/src/components/analysis/AnalysisRecommendations.jsx')).default,
    MonthlyPlan: (await ssr.load('/src/components/analysis/AnalysisMonthlyPlan.jsx')).default,
    api: await ssr.load('/src/services/api.js'),
    service: await ssr.load('/src/services/portfolioAnalysisService.js'),
  }
})
after(async () => ssr?.close())

// ---------- a response shaped exactly like the backend's ----------
const rows = (entries) => entries.map(([assetClass, amount, percent]) => ({ assetClass, amount, percent }))
const FULL_ROWS_CURRENT = rows([['stocks', 150000, 58.25], ['mutual_funds', 0, 0], ['bonds', 55000, 21.36], ['fixed_deposits', 52500, 20.39], ['real_estate', 0, 0]])
const FULL_ROWS_INVESTED = rows([['stocks', 100000, 50], ['mutual_funds', 0, 0], ['bonds', 50000, 25], ['fixed_deposits', 50000, 25], ['real_estate', 0, 0]])

const baseResult = () => ({
  generatedAt: '2026-12-23T11:02:10.000Z',
  disclaimer: 'This analysis is AI-generated educational guidance. It is not financial advice.',
  facts: {
    profile: { riskTolerance: 'Moderate', riskScore: 4, maxRiskScore: 8, investmentGoal: 'Wealth Creation', investmentHorizonYears: 15, liquidityNeeds: 'Medium', investmentExperience: 'Beginner', age: 27, retirementAge: 60, yearsUntilRetirement: 33, monthlyInvestmentCapacity: 20000, currency: 'INR' },
    portfolio: {
      hasInvestments: true,
      count: 3,
      classesHeld: ['stocks', 'bonds', 'fixed_deposits'],
      classesNotHeld: ['mutual_funds', 'real_estate'],
      invested: { total: 200000 },
      currentValue: { total: 257500, recordedByUser: true },
      returns: { amount: 57500, percent: 28.75, basis: 'all_investments' },
      valuation: { investmentsWithCurrentValue: 3, investmentsTotal: 3, complete: true },
      allocation: { byInvestedAmount: { complete: true, rows: FULL_ROWS_INVESTED }, byCurrentValue: { complete: true, rows: FULL_ROWS_CURRENT } },
      concentration: { largestAssetClassByCurrentValue: { assetClass: 'stocks', percent: 58.25 } },
      unavailable: [],
      asOf: '2026-12-23',
    },
  },
  analysis: {
    summary: 'Your portfolio leans towards stocks for a moderate investor.',
    profileAlignment: { status: 'partially_aligned', explanation: 'Equity exposure is higher than a moderate profile usually holds.' },
    observations: [
      { category: 'concentration', title: 'Stocks dominate', explanation: 'More than half of the value is in stocks.' },
      { category: 'diversification', title: 'No mutual funds or real estate', explanation: 'Two asset classes are not held.' },
    ],
    recommendations: [
      { title: 'Add to bonds', assetClass: 'bonds', action: 'increase', suggestedAmount: 25000, suggestedPercentage: 30, reasoning: 'Lower volatility.', risks: 'Lower long-term growth.', timeHorizon: '3 to 5 years' },
      { title: 'Review equity exposure', assetClass: 'stocks', action: 'review', suggestedAmount: null, suggestedPercentage: null, reasoning: 'Check the share of stocks against your comfort.', risks: 'Selling can have tax consequences.', timeHorizon: null },
    ],
    monthlyContributionPlan: {
      allocations: [
        { assetClass: 'bonds', amount: 12000, percentage: 60, reasoning: 'Balance the equity-heavy portfolio.' },
        { assetClass: 'mutual_funds', amount: 8000, percentage: 40, reasoning: 'Add diversification.' },
      ],
      explanation: 'Most of the monthly amount goes to the under-represented classes.',
    },
    missingInformation: ['Fixed deposit interest rates are not recorded.'],
  },
  definitions: {
    currency: 'All amounts are in Indian rupees (INR).',
    'recommendations[].suggestedPercentage': 'TARGET allocation: the share of the WHOLE portfolio after the change.',
    'recommendations[].suggestedAmount': 'ONE-TIME amount to add or take out.',
    'monthlyContributionPlan.allocations[].amount': 'Amount to invest EVERY MONTH.',
    'monthlyContributionPlan.allocations[].percentage': 'Share of the MONTHLY contribution.',
  },
  meta: { model: 'gemini-3.8-flash', latencyMs: 4210 },
})
const renderResult = (result) => render(createElement(mod.Result, { result }))
const apiError = (status, code = '', message = 'backend text') => Object.assign(new Error(message), { status, code })

// Finds the <Route> elements in the App's route tree (App is a plain function, so it can be called)
function collectRoutes(element, parents = [], found = []) {
  const children = element?.props?.children
  for (const child of [children].flat().filter((node) => node && typeof node === 'object')) {
    if (child.props && 'path' in child.props) found.push({ path: child.props.path, parents: [...parents], element: child.props.element })
    collectRoutes(child, child.props && !('path' in child.props) ? [...parents, child] : parents, found)
    if (child.props && 'path' in child.props && child.props.children) collectRoutes(child, [...parents, child], found)
  }
  return found
}

describe('the route is protected', () => {
  const app = (auth) => render(createElement(mod.AuthContext.Provider, { value: auth }, createElement(mod.App)), '/ai-portfolio-analysis')

  it('the route sits inside ProtectedRoute, next to the other private pages, and outside the public ones', async () => {
    const protectedRoute = (await ssr.load('/src/components/ProtectedRoute.jsx')).default
    const publicOnly = (await ssr.load('/src/components/PublicOnlyRoute.jsx')).default
    const routes = collectRoutes(mod.App())
    const analysis = routes.find((route) => route.path === '/ai-portfolio-analysis')
    assert.ok(analysis, 'the route exists')
    assert.ok(analysis.parents.some((parent) => parent.props.element?.type === protectedRoute), 'wrapped in ProtectedRoute')
    assert.ok(!analysis.parents.some((parent) => parent.props.element?.type === publicOnly))
    for (const path of ['/dashboard', '/portfolio', '/investor-profile']) {
      const other = routes.find((route) => route.path === path)
      assert.ok(other.parents.some((parent) => parent.props.element?.type === protectedRoute), `${path} is still protected`)
    }
  })

  it('a logged-out visitor is redirected: none of the page, the layout or the sidebar is rendered', () => {
    // (a server-side render cannot follow the redirect itself, so it renders nothing. The browser test follows it to /login)
    const html = app({ user: null, isLoading: false })
    assert.equal(html, '')
  })
  it('while the session is being checked, neither the login page nor the analysis page flashes', () => {
    const html = app({ user: null, isLoading: true })
    assert.match(html, /Checking your session/)
    assert.ok(!html.includes('Login to Your Account') && !html.includes('Generating your analysis'))
  })
  it('a logged-in user gets the page, inside the normal dashboard layout, in its loading state first', () => {
    const html = app({ user: { name: 'Asha Verma', email: 'asha@example.com' }, isLoading: false, logout: async () => {} })
    assert.match(html, /<h1[^>]*>Portfolio Analysis<\/h1>/)
    assert.match(html, /Generating your analysis/)
    assert.match(html, /Analysing your portfolio/)
    assert.match(html, /Generating…/, 'the regenerate button is disabled and says it is working')
    assert.match(html, /<button[^>]*disabled=""[^>]*>[^]*?Generating…/)
  })
  it('the sidebar has the Portfolio Analysis group and still has every existing link', () => {
    const html = app({ user: { name: 'A', email: 'a@b.co' }, isLoading: false, logout: async () => {} })
    assert.match(html, /<button[^>]*aria-expanded="true"[^>]*>[^]*?Portfolio Analysis/, 'the group heading is a button, and it is open on this page')
    assert.match(html, /href="\/ai-portfolio-analysis"[^>]*>[^]*?Based on Current Investor Profile/)
    for (const [href, label] of [['/dashboard', 'Dashboard'], ['/portfolio', 'My Portfolio'], ['/investor-profile', 'Investor Profile']]) {
      assert.match(html, new RegExp(`href="${href}"[^>]*>[^]*?${label}`))
    }
    assert.match(html, /Documents[^]*?Soon/, 'the Documents placeholder is untouched')
    assert.ok(!html.includes('Portfolio Optimization') && !html.includes('Performance Tracking'), 'the two removed items are gone')
  })
})

describe('a successful analysis', () => {
  let html = ''
  before(() => {
    html = renderResult(baseResult())
  })

  it('shows the assessment prominently, with the alignment status', () => {
    assert.match(html, /Your portfolio leans towards stocks for a moderate investor\./)
    assert.match(html, /ai-chip--caution[^>]*>Partially aligned</)
    assert.match(html, /Equity exposure is higher than a moderate profile usually holds\./)
  })
  it('shows the backend figures in INR with Indian number formatting', () => {
    for (const text of ['₹2,00,000', '₹2,57,500', '₹57,500', '+28.75%']) assert.ok(html.includes(text), text)
    assert.match(html, /Across 3 of 5 asset classes/)
    assert.match(html, /As you recorded it, not a live price/)
  })
  it('shows the allocation chart with both bases to choose from', () => {
    assert.match(html, /Asset Allocation/)
    assert.match(html, /role="img"[^>]*aria-label="Asset allocation: Stocks 58\.3%/)
    assert.match(html, /aria-pressed="true"[^>]*>Current value</)
    assert.match(html, /aria-pressed="false"[^>]*>Invested amount</)
    assert.ok(!html.includes('Real Estate 0%'), 'empty asset classes are left out')
  })
  it('shows the profile the analysis used', () => {
    for (const text of ['Moderate (score 4 of 8)', 'Wealth Creation', '15 years', 'Beginner', '27 years', 'Age 60', '₹20,000 per month']) assert.ok(html.includes(text), text)
    assert.match(html, /href="\/investor-profile"[^>]*>Edit profile</)
  })
  it('shows each observation with its category', () => {
    assert.match(html, /Concentration<\/span><h3[^>]*>Stocks dominate/)
    assert.match(html, /Diversification<\/span><h3[^>]*>No mutual funds or real estate/)
  })
  it('shows recommendation cards with action, asset class, reasoning, risks and time horizon', () => {
    assert.match(html, /ai-chip--positive[^>]*>Increase</)
    assert.match(html, /ai-chip--info[^>]*>Review</)
    assert.match(html, /Add to bonds/)
    assert.match(html, /Lower volatility\./)
    assert.match(html, /Risks and trade-offs/)
    assert.match(html, /Selling can have tax consequences\./)
    assert.match(html, /Time horizon: 3 to 5 years/)
  })
  it('labels the monthly plan as monthly contributions, not the existing portfolio', () => {
    assert.match(html, /Monthly contribution plan/)
    assert.match(html, /new monthly contributions, not your existing portfolio/)
    assert.match(html, /<dd>₹12,000<\/dd><dt>per month<\/dt>/)
    assert.match(html, /<dd>60%<\/dd><dt>of monthly contribution<\/dt>/)
    assert.match(html, /Based on your recorded monthly investment capacity of <strong>₹20,000<\/strong>/)
  })
  it('explains the amounts and percentages using the backend definitions', () => {
    assert.match(html, /How to read the amounts and percentages/)
    assert.match(html, /TARGET allocation: the share of the WHOLE portfolio after the change\./)
    assert.match(html, /Amount to invest EVERY MONTH\./)
  })
  it('shows the missing information, and the page ends there: no disclaimer, model or timing', () => {
    assert.match(html, /Missing information[^]*Fixed deposit interest rates are not recorded\./)
    assert.ok(!/financial advice/i.test(html), 'no disclaimer text')
    assert.ok(!html.includes('<footer'), 'no footer element')
    for (const text of ['Model:', 'gemini', 'Took ', '4.2 s', 'ai-footer', 'ai-disclaimer', 'ai-meta']) assert.ok(!html.includes(text), `still shown: ${text}`)
    assert.match(html, /<h2 class="panel-title">Missing information<\/h2>[^]*<\/section>$/, 'the last thing on the page is the Missing information panel')
    assert.ok(!/<\/section>\s*<(div|p|footer)[^>]*>[^<]*$/.test(html), 'no empty container or extra block after the last section')
  })
})

describe('null recommendation numbers', () => {
  const recommendation = (overrides) => ({ title: 'T', assetClass: 'stocks', action: 'review', suggestedAmount: null, suggestedPercentage: null, reasoning: 'Because.', risks: 'Some.', timeHorizon: null, ...overrides })
  const render1 = (item) => render(createElement(mod.Recommendations, { recommendations: [item], definitions: null }))

  it('null amount and null percentage show NO figures, not 0%, not ₹0, and still show the reasoning', () => {
    const html = render1(recommendation({}))
    assert.ok(!html.includes('ai-figure'), 'no figures block')
    assert.ok(!html.includes('0%') && !html.includes('₹0'))
    assert.match(html, /Because\./)
    assert.match(html, /Some\./)
  })
  it('a missing percentage with a real amount shows only the amount', () => {
    const html = render1(recommendation({ action: 'increase', suggestedAmount: 5000 }))
    assert.match(html, /Suggested one-time addition<\/dt><dd>₹5,000<\/dd>/)
    assert.ok(!html.includes('Target share'))
    assert.ok(!html.includes('0%'))
  })
  it('a missing amount with a real percentage shows only the percentage', () => {
    const html = render1(recommendation({ action: 'increase', suggestedPercentage: 12.5 }))
    assert.match(html, /Target share of whole portfolio<\/dt><dd>12\.5%<\/dd>/)
    assert.ok(!html.includes('₹'))
  })
  it('a genuine zero from the backend is shown as a zero', () => {
    assert.match(render1(recommendation({ suggestedPercentage: 0 })), /<dd>0%<\/dd>/)
  })
  it('monthly allocation rows with null amounts show only the percentage', () => {
    const html = render(createElement(mod.MonthlyPlan, {
      plan: { allocations: [{ assetClass: 'bonds', amount: null, percentage: 40, reasoning: 'Balance.' }], explanation: 'No capacity.' },
      capacity: null,
      definitions: null,
    }))
    assert.match(html, /<dd>40%<\/dd><dt>of monthly contribution<\/dt>/)
    assert.ok(!html.includes('per month</dt>') && !html.includes('₹'))
    assert.match(html, /No monthly investment capacity is recorded, so no rupee amounts are suggested\./)
    assert.match(html, /href="\/investor-profile"/)
  })
  it('a whole analysis with only nulls renders without crashing or inventing numbers', () => {
    const result = baseResult()
    result.analysis.recommendations = [recommendation({}), recommendation({ assetClass: 'overall', action: 'consider' })]
    result.analysis.monthlyContributionPlan = { allocations: [{ assetClass: 'bonds', amount: null, percentage: null, reasoning: 'Reason only.' }], explanation: 'x' }
    const html = renderResult(result)
    assert.match(html, /Reason only\./)
    assert.match(html, /Overall portfolio/)
  })
})

describe('other response shapes', () => {
  it('an empty portfolio: says so, offers My Portfolio, shows no portfolio figures or chart', () => {
    const result = baseResult()
    result.facts.portfolio = { hasInvestments: false, count: 0, classesHeld: [], classesNotHeld: ['stocks', 'bonds'], invested: { total: 0 }, currentValue: null, returns: null, valuation: { investmentsWithCurrentValue: 0, investmentsTotal: 0, complete: false }, allocation: { byInvestedAmount: null, byCurrentValue: null }, concentration: {}, unavailable: ['There are no investments, so no portfolio metrics can be calculated.'], asOf: '2026-12-23' }
    result.analysis.profileAlignment.status = 'insufficient_data'
    result.analysis.recommendations = []
    const html = renderResult(result)
    assert.match(html, /No investments yet/)
    assert.match(html, /There is no existing portfolio to evaluate/)
    assert.match(html, /href="\/portfolio"[^>]*>Go to My Portfolio</)
    assert.match(html, /Not enough data</)
    assert.ok(!html.includes('Total Returns') && !html.includes('allocation-chart'))
    assert.match(html, /No specific changes were recommended\./)
    assert.match(html, /Wealth Creation/, 'the profile is still shown')
  })

  it('an incomplete valuation: unavailable figures say "Unavailable" (never 0) and the allocation is marked partial', () => {
    const result = baseResult()
    const portfolio = result.facts.portfolio
    portfolio.valuation = { investmentsWithCurrentValue: 2, investmentsTotal: 3, complete: false }
    portfolio.returns = { amount: 20000, percent: 20, basis: 'investments_with_a_current_value_only' }
    portfolio.allocation.byCurrentValue.complete = false
    portfolio.unavailable = ['1 investment(s) have no usable current value and are excluded from every current-value figure.']
    const html = renderResult(result)
    assert.match(html, /Only 2 of 3 investments have a current value/)
    assert.match(html, /Counts only investments with a current value/)
    assert.match(html, /1 investment\(s\) have no usable current value/)
    assert.match(html, /ai-chip--caution[^>]*>Partial</)
    assert.match(html, /not the whole portfolio/)

    portfolio.currentValue = null
    portfolio.returns = null
    portfolio.allocation.byCurrentValue = null
    const none = renderResult(result)
    assert.match(none, /Unavailable<\/p>|>Unavailable</)
    assert.match(none, /Needs at least one current value/)
    assert.match(none, /aria-label="Asset allocation: Stocks 50%/, 'falls back to the invested-amount allocation')
    assert.ok(!none.includes('aria-pressed'), 'no toggle when only one basis exists')
  })

  it('values this version does not know are shown in readable words', () => {
    const result = baseResult()
    result.analysis.profileAlignment.status = 'well_aligned'
    result.analysis.observations = [{ category: 'liquidity_risk', title: 'New kind', explanation: 'e' }]
    result.analysis.recommendations = [{ title: 'Rebalance', assetClass: 'gold', action: 'rebalance', suggestedAmount: null, suggestedPercentage: null, reasoning: 'r', risks: 'k', timeHorizon: null }]
    const html = renderResult(result)
    for (const text of ['Well aligned', 'Liquidity risk', 'Rebalance', 'Gold']) assert.ok(html.includes(text), text)
  })

  it('missing sections and optional fields do not crash the page', () => {
    const result = baseResult()
    result.analysis = { summary: 'Only a summary.' }
    delete result.definitions
    delete result.meta
    delete result.disclaimer
    result.facts.profile = { ...result.facts.profile, age: null, retirementAge: null, monthlyInvestmentCapacity: null }
    const html = renderResult(result)
    assert.match(html, /Only a summary\./)
    assert.match(html, /No specific observations were returned\./)
    assert.match(html, /No additional information is currently required\./)
    assert.ok(!html.includes('The AI did not flag'))
    assert.ok(!/financial advice/i.test(html), 'and no fallback disclaimer appears either')
    assert.match(html, /Not provided/)
    assert.ok(!html.includes('How to read the amounts'))
  })

  it('text from the AI is escaped, never run as HTML', () => {
    const result = baseResult()
    result.analysis.summary = '<script>alert(1)</script><img src=x onerror=alert(2)>'
    const html = renderResult(result)
    assert.ok(!html.includes('<script>') && !html.includes('<img src=x'))
    assert.match(html, /&lt;script&gt;/)
  })
})

describe('error states', () => {
  const renderError = (error, props = {}) => render(createElement(mod.Error, { error, onRetry: () => {}, ...props }))

  it('401: asks the user to log in again, no retry button', () => {
    const html = renderError(apiError(401))
    assert.match(html, /Please log in again/)
    assert.ok(!html.includes('Try again'))
  })
  it('409 PROFILE_REQUIRED: explains and links to the existing profile page', () => {
    const html = renderError(apiError(409, 'PROFILE_REQUIRED'))
    assert.match(html, /Complete your Investor Profile first/)
    assert.match(html, /href="\/investor-profile"[^>]*>Go to Investor Profile</)
    assert.ok(!html.includes('Try again'))
  })
  it('429: rate limit message with a way to try again later', () => {
    const html = renderError(apiError(429, 'RATE_LIMITED'))
    assert.match(html, /Too many analyses requested/)
    assert.match(html, /wait a few minutes/)
    assert.match(html, /Try again/)
  })
  it('502: the answer could not be processed', () => {
    const html = renderError(apiError(502, 'ANALYSIS_INVALID'))
    assert.match(html, /The analysis could not be processed/)
    assert.match(html, /Try again/)
  })
  it('503: not configured has no retry; unavailable has', () => {
    const notSet = renderError(apiError(503, 'NOT_CONFIGURED'))
    assert.match(notSet, /Portfolio analysis is not set up yet/)
    assert.ok(!notSet.includes('Try again'))
    const busy = renderError(apiError(503, 'UNAVAILABLE'))
    assert.match(busy, /The analysis service is unavailable/)
    assert.match(busy, /Try again/)
  })
  it('504: timeout', () => {
    const html = renderError(apiError(504, 'TIMEOUT'))
    assert.match(html, /The analysis took too long/)
    assert.match(html, /Try again/)
  })
  it('network failure and unknown errors are readable', () => {
    assert.match(renderError(apiError(0, '', 'Cannot reach the server.')), /Cannot reach the server/)
    assert.match(renderError(apiError(500, '', 'Odd failure')), /Odd failure/)
  })
  it('every error has an alert role, a way back to the dashboard, and no technical text', () => {
    const html = renderError(apiError(502, 'ANALYSIS_INVALID', 'TypeError: x is not a function at line 4'))
    assert.match(html, /role="alert"/)
    assert.match(html, /href="\/dashboard"[^>]*>Back to dashboard</)
    assert.ok(!html.includes('TypeError'))
  })
  it('after a failed regeneration it says the previous analysis is still shown', () => {
    assert.match(renderError(apiError(504, 'TIMEOUT'), { hasPrevious: true }), /Your previous analysis is still shown below\./)
    assert.ok(!renderError(apiError(504, 'TIMEOUT')).includes('previous analysis'))
  })
})

describe('the loading state', () => {
  it('explains what is happening and exposes it to screen readers', () => {
    const html = render(createElement(mod.Loading))
    assert.match(html, /role="status"/)
    assert.match(html, /Analysing your portfolio/)
    assert.match(html, /keep this page open/)
    assert.match(html, /ai-skeleton/)
    assert.ok(!html.includes('Still working'), 'the "taking long" message only appears after a delay')
  })
})

describe('the API request', () => {
  const realFetch = globalThis.fetch
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const withFetch = async (response, fn) => {
    const calls = []
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options })
      if (typeof response === 'function') return response()
      return response
    }
    try { return await fn(calls) } finally { globalThis.fetch = realFetch }
  }

  it('is a POST to the profile-based endpoint with the login cookie (credentials: include) and no body', async () => {
    await withFetch(answer(200, { ok: true }), async (calls) => {
      const controller = new AbortController()
      const data = await mod.service.requestProfileAnalysis({ signal: controller.signal })
      assert.deepEqual(data, { ok: true })
      assert.equal(calls.length, 1)
      assert.match(calls[0].url, /\/api\/portfolio-analysis\/profile-based$/)
      assert.equal(calls[0].options.method, 'POST')
      assert.equal(calls[0].options.credentials, 'include')
      assert.equal(calls[0].options.body, undefined)
      assert.equal(calls[0].options.signal, controller.signal)
    })
  })

  it('regenerate: false (or no option) sends no body, so the backend may answer from its saved analysis', async () => {
    for (const args of [undefined, {}, { regenerate: false }]) {
      await withFetch(answer(200, { ok: true }), async (calls) => {
        await mod.service.requestProfileAnalysis(args)
        assert.equal(calls[0].options.body, undefined)
        assert.equal(calls[0].options.method, 'POST')
      })
    }
  })

  it('regenerate: true sends { "regenerate": true } as JSON, still with the login cookie and no user id', async () => {
    await withFetch(answer(200, { ok: true }), async (calls) => {
      const controller = new AbortController()
      await mod.service.requestProfileAnalysis({ signal: controller.signal, regenerate: true })
      assert.match(calls[0].url, /\/api\/portfolio-analysis\/profile-based$/)
      assert.equal(calls[0].options.method, 'POST')
      assert.equal(calls[0].options.credentials, 'include')
      assert.equal(calls[0].options.body, '{"regenerate":true}')
      assert.equal(calls[0].options.headers['Content-Type'], 'application/json')
      assert.equal(calls[0].options.signal, controller.signal)
    })
  })

  it('keeps the backend error code and retryable flag on the error', async () => {
    await withFetch(answer(409, { code: 'PROFILE_REQUIRED', message: 'Complete your profile.', retryable: false }), async () => {
      const error = await mod.service.requestProfileAnalysis().then(() => assert.fail('should fail'), (e) => e)
      assert.equal(error.name, 'ApiError')
      assert.deepEqual([error.status, error.code, error.retryable, error.message], [409, 'PROFILE_REQUIRED', false, 'Complete your profile.'])
    })
  })

  it('errors without a code still work exactly as before (existing calls are unaffected)', async () => {
    await withFetch(answer(400, { message: 'Bad', errors: { name: 'Required' } }), async () => {
      const error = await mod.api.apiRequest('/investments', { method: 'POST', body: { a: 1 } }).then(() => assert.fail('x'), (e) => e)
      assert.deepEqual([error.status, error.code, error.retryable, error.fieldErrors], [400, '', null, { name: 'Required' }])
    })
  })

  it('a 401 on this endpoint ends the session, like every other protected call', async () => {
    let loggedOut = 0
    mod.api.setUnauthorizedHandler(() => { loggedOut += 1 })
    try {
      await withFetch(answer(401, { message: 'Not logged in' }), async () => {
        const error = await mod.service.requestProfileAnalysis().then(() => assert.fail('x'), (e) => e)
        assert.equal(error.status, 401)
      })
    } finally { mod.api.setUnauthorizedHandler(null) }
    assert.equal(loggedOut, 1)
  })

  it('a cancelled request surfaces as an AbortError, not as "cannot reach the server"', async () => {
    await withFetch(() => { throw new DOMException('aborted', 'AbortError') }, async () => {
      const error = await mod.service.requestProfileAnalysis().then(() => assert.fail('x'), (e) => e)
      assert.equal(error.name, 'AbortError')
    })
  })

  it('a server that cannot be reached still gives the friendly message (status 0)', async () => {
    await withFetch(() => { throw new TypeError('fetch failed') }, async () => {
      const error = await mod.service.requestProfileAnalysis().then(() => assert.fail('x'), (e) => e)
      assert.equal(error.status, 0)
      assert.match(error.message, /Cannot reach the server/)
    })
  })
})

// ---------- wording: the feature never says "AI" to the user ----------
describe('user-facing wording', () => {
  // What a person can read or hear: the text between tags, plus the text attributes (tooltips, labels, alt text)
  const visibleText = (html) => {
    const attributes = [...html.matchAll(/\s(?:title|aria-label|alt|placeholder)="([^"]*)"/g)].map((match) => match[1])
    const text = html.replace(/<svg[^]*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' ')
    return [text, ...attributes].join(' ').replace(/&#x27;|&quot;|&amp;/g, ' ')
  }
  const FORBIDDEN = [/\bAI\b/i, /artificial intelligence/i, /gemini/i, /groq/i, /\bmodel:/i, /\bLLM\b/i]
  const assertNoAiWording = (html, where) => {
    const text = visibleText(html)
    for (const pattern of FORBIDDEN) assert.ok(!pattern.test(text), `${where}: found ${pattern} in "${text.match(new RegExp(`.{0,40}${pattern.source}.{0,40}`, pattern.flags))?.[0]}"`)
  }
  const signedIn = { user: { name: 'Asha Verma', email: 'asha@example.com' }, isLoading: false, logout: async () => {} }
  const page = (path = '/ai-portfolio-analysis') => render(createElement(mod.AuthContext.Provider, { value: signedIn }, createElement(mod.App)), path)

  it('a finished analysis (with a backend disclaimer and model details in the response) shows none of it', () => {
    const result = baseResult()
    result.meta = { model: 'openai/gpt-oss-20b', latencyMs: 4210 }
    assertNoAiWording(renderResult(result), 'finished analysis')
  })

  it('an analysis with no missing information, no recommendations and no observations', () => {
    const result = baseResult()
    result.analysis = { ...result.analysis, missingInformation: [], recommendations: [], observations: [] }
    const html = renderResult(result)
    assertNoAiWording(html, 'empty sections')
    assert.match(html, /No additional information is currently required\./)
  })

  it('an analysis for a user with no investments yet', () => {
    const result = baseResult()
    result.facts.portfolio = { ...result.facts.portfolio, hasInvestments: false, count: 0 }
    assertNoAiWording(renderResult(result), 'no investments')
  })

  it('the loading state, including the "still working" message', () => {
    assertNoAiWording(render(createElement(mod.Loading)), 'loading')
  })

  it('the whole page while it loads (heading, subtitle, toolbar, sidebar)', () => {
    const html = page()
    assertNoAiWording(html, 'page')
    assert.match(html, /<h1[^>]*>Portfolio Analysis<\/h1>/)
  })

  it('every error message the page can show', () => {
    const errors = [
      apiError(0, '', 'Cannot reach the server. Check your connection and make sure the backend is running.'),
      apiError(401), apiError(409, 'PROFILE_REQUIRED'), apiError(429, 'RATE_LIMITED'),
      apiError(502, 'ANALYSIS_INVALID'), apiError(502, 'EMPTY_RESPONSE'), apiError(502, 'AUTH_FAILED'), apiError(502, 'MODEL_NOT_FOUND'),
      apiError(503, 'NOT_CONFIGURED'), apiError(503, 'UNAVAILABLE'), apiError(504, 'TIMEOUT'), apiError(422, 'BLOCKED'),
      apiError(500, '', 'The analysis could not be generated. Please try again.'),
    ]
    for (const error of errors) {
      assertNoAiWording(render(createElement(mod.Error, { error, onRetry: () => {}, hasPrevious: true })), `error ${error.status} ${error.code}`)
    }
  })

  it('the Recommendations section is titled "Recommendations"', () => {
    const html = renderResult(baseResult())
    assert.match(html, /<h2 class="panel-title">Recommendations<\/h2>/)
    assert.ok(!html.includes('AI recommendations'))
  })

  it('real missing information is listed exactly as before, with the section kept', () => {
    const html = renderResult(baseResult())
    assert.match(html, /<h2 class="panel-title">Missing information<\/h2>/)
    assert.match(html, /<ul class="ai-missing">[^]*Fixed deposit interest rates are not recorded\./)
    assert.ok(!html.includes('No additional information is currently required.'), 'the "nothing missing" message is only for an empty list')
  })

  it('the empty Missing information section keeps its heading and subtitle, with the new message', () => {
    const result = baseResult()
    result.analysis.missingInformation = []
    const html = renderResult(result)
    assert.match(html, /<h2 class="panel-title">Missing information<\/h2>/)
    assert.match(html, /Details that would make this analysis more reliable/)
    assert.match(html, /<p class="ai-empty">No additional information is currently required\.<\/p>/)
    assert.ok(!html.includes('ai-missing'))
  })

  it('"Last generated" stays near the top of the page, next to the Regenerate button, once the analysis is shown', async () => {
    const page = (await ssr.load('/src/pages/AiPortfolioAnalysisPage.jsx')).default
    assert.ok(page, 'the page still exists')
    const source = (await import('node:fs')).readFileSync(new URL('../../pages/AiPortfolioAnalysisPage.jsx', import.meta.url), 'utf8')
    assert.match(source, /`Last generated \$\{generatedAt\}`/)
    assert.match(source, /Regenerate Analysis/)
  })
})
