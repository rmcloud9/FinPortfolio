// Regression tests for the clean-up of the discontinued features (Portfolio Optimization and Performance
// Tracking). Renders the real components to HTML (server-side, inside Node) and also scans the source files, so a
// promise of either feature cannot creep back in. No browser, no backend and no extra test library are needed.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createSsrLoader } from '../test/viteSsr.js'

const SRC = fileURLToPath(new URL('..', import.meta.url))
let ssr
let mod = {}
const render = (element, path = '/') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))
// What a person can read or hear: text between tags plus tooltips and labels
const visibleText = (html) => {
  const attributes = [...html.matchAll(/\s(?:title|aria-label|alt|placeholder)="([^"]*)"/g)].map((match) => match[1])
  return [html.replace(/<svg[^]*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' '), ...attributes].join(' ')
}
const OBSOLETE = /optimi[sz]/i
const TRACKING = /performance tracking|track(ing)? (your )?performance/i

before(async () => {
  ssr = await createSsrLoader()
  mod = {
    BrandPanel: (await ssr.load('/src/components/BrandPanel.jsx')).default,
    QuickActions: (await ssr.load('/src/components/dashboard/QuickActions.jsx')).default,
    ProfileCard: (await ssr.load('/src/components/dashboard/InvestorProfileCard.jsx')).default,
    ProfileSummary: (await ssr.load('/src/components/profile/InvestorProfileSummary.jsx')).default,
    App: (await ssr.load('/src/App.jsx')).default,
    AuthContext: (await ssr.load('/src/context/AuthContext.js')).AuthContext,
  }
})
after(async () => ssr?.close())

// Every .js, .jsx and .css file of the app, except the tests themselves and the test helper
function sourceFiles(dir = SRC, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'test') sourceFiles(path, found)
    } else if (/\.(jsx?|css)$/.test(name) && !/\.test\.js$/.test(name)) {
      found.push(path)
    }
  }
  return found
}

describe('no promise of the discontinued features is left in the source', () => {
  const files = sourceFiles().map((path) => [relative(SRC, path), readFileSync(path, 'utf8')])

  it('scans the whole frontend (a sanity check on the scan itself)', () => {
    assert.ok(files.length > 60)
    assert.ok(files.some(([name]) => name.endsWith('BrandPanel.jsx')))
    assert.ok(files.some(([name]) => name.endsWith('QuickActions.jsx')))
  })

  it('"optimization" / "optimise" / "Optimize Portfolio" appears nowhere', () => {
    const hits = files.filter(([, text]) => OBSOLETE.test(text)).map(([name]) => name)
    assert.deepEqual(hits, [])
  })

  it('"Performance Tracking" / "Track Performance" appears nowhere', () => {
    const hits = files.filter(([, text]) => TRACKING.test(text)).map(([name]) => name)
    assert.deepEqual(hits, [])
  })

  it('the legitimate statistics are still there (total returns, invested amount, current value)', () => {
    const summary = files.find(([name]) => name.endsWith('PortfolioSummaryCards.jsx'))[1]
    for (const label of ['Total Returns', 'Total Invested Amount']) assert.ok(summary.includes(label), label)
    const overview = files.find(([name]) => name.endsWith('AnalysisOverview.jsx'))[1]
    for (const label of ['Total Invested Amount', 'Current Value', 'Total Returns']) assert.ok(overview.includes(label), label)
  })
})

describe('the login brand panel', () => {
  let html = ''
  before(() => { html = render(createElement(mod.BrandPanel)) })

  it('lists the four features in order (the brand-panel tests have their own file)', () => {
    const labels = [...html.matchAll(/<span class="feature-label">([^<]+)<\/span>/g)].map((match) => match[1])
    assert.deepEqual(labels, ['Portfolio Management', 'Investor Profiling', 'Portfolio Analysis', 'Document Management'])
  })

  it('names Portfolio Analysis once, and has no optimization or performance-tracking wording or icon left over', () => {
    assert.equal((visibleText(html).match(/Portfolio Analysis/g) ?? []).length, 1)
    assert.ok(!OBSOLETE.test(visibleText(html)) && !TRACKING.test(visibleText(html)))
    assert.ok(!html.includes('lucide-trending-up'), 'the Performance Tracking icon is gone')
  })

  it('the description no longer promises optimization', () => {
    assert.match(html, /<p class="brand-description">Plan, manage and analyze your portfolio with intelligent financial insights\.<\/p>/)
  })
})

describe('dashboard quick actions', () => {
  let html = ''
  before(() => { html = render(createElement(mod.QuickActions)) })

  it('has Add Investment, Portfolio Analysis and Upload Document, in that order', () => {
    const titles = [...html.matchAll(/<span class="quick-action-title">([^<]+)<\/span>/g)].map((match) => match[1])
    assert.deepEqual(titles, ['Add Investment', 'Portfolio Analysis', 'Upload Document'])
  })

  it('"Optimize Portfolio" is gone', () => {
    assert.ok(!OBSOLETE.test(visibleText(html)))
  })

  it('Portfolio Analysis is a working link to the current-profile analysis page, with no Coming soon tag', () => {
    const card = html.match(/<a [^>]*quick-action--link[^>]*>(?:(?!<\/a>)[^])*Portfolio Analysis(?:(?!<\/a>)[^])*<\/a>/)?.[0] ?? ''
    assert.ok(card, 'it is rendered as a link')
    assert.match(card, /href="\/ai-portfolio-analysis"/)
    assert.ok(!card.includes('Coming soon'))
    assert.match(card, /See how your portfolio fits your investor profile\./)
  })

  it('Add Investment still goes to My Portfolio, and Upload Document is still the only Coming soon card', () => {
    assert.match(html, /href="\/portfolio"/)
    assert.equal((html.match(/Coming soon/g) ?? []).length, 1)
    assert.match(html, /<button type="button" class="quick-action" disabled=""[^]*?Upload Document[^]*?<\/button>/)
  })

  it('Portfolio Analysis is mentioned once: there is no duplicate card', () => {
    assert.equal((visibleText(html).match(/Portfolio Analysis/g) ?? []).length, 1)
  })
})

describe('investor profile wording describes what exists today', () => {
  it('the dashboard card (no profile yet) points to the personalized portfolio analysis', () => {
    const html = render(createElement(mod.ProfileCard, { profile: null, isLoading: false, error: '', onRetry: () => {} }))
    assert.match(html, /Complete your investor profile to receive a personalized portfolio analysis\./)
    assert.ok(!OBSOLETE.test(visibleText(html)))
    assert.match(html, /href="\/investor-profile"[^>]*>Complete your profile</)
  })

  it('the Investor Profile page description says Portfolio Analysis uses the profile', () => {
    const auth = { user: { name: 'Asha Verma', email: 'asha@example.com' }, isLoading: false, logout: async () => {} }
    const html = render(createElement(mod.AuthContext.Provider, { value: auth }, createElement(mod.App)), '/investor-profile')
    assert.match(html, /Your goals and comfort with risk\. Portfolio Analysis uses this profile to assess your investments\./)
    assert.ok(!OBSOLETE.test(visibleText(html)) && !TRACKING.test(visibleText(html)))
  })

  it('the saved-profile summary says how the profile is used, with no "not available yet" promise', () => {
    const profile = {
      investmentGoal: 'Wealth Creation', riskTolerance: 'Moderate', riskScore: 4, investmentHorizonYears: 15,
      liquidityNeeds: 'Medium', investmentExperience: 'Beginner', dateOfBirth: null, retirementAge: null, monthlyInvestmentCapacity: null,
      riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '10_to_20' },
      updatedAt: '2026-12-01T10:00:00.000Z',
    }
    const html = render(createElement(mod.ProfileSummary, { profile, onEdit: () => {}, onRetake: () => {} }))
    assert.match(html, /<p class="profile-footnote">\s*These are your general preferences\. Portfolio Analysis uses them, together with your investments, to\s+assess how well your portfolio fits you\.\s*<\/p>/)
    assert.ok(!OBSOLETE.test(visibleText(html)) && !/not available yet/i.test(visibleText(html)))
    assert.equal((visibleText(html).match(/Portfolio Analysis/g) ?? []).length, 1)
  })
})
