// Renders the REAL sidebar to HTML (server-side, inside Node) at different addresses and checks what the user
// would see: whether the Portfolio Analysis group starts open, which option is highlighted, and that both
// options are real links. Clicking is checked in a real browser (see the delivery notes).
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createSsrLoader } from '../../test/viteSsr.js'

let ssr
let mod = {}
const auth = { user: { name: 'Asha Verma', email: 'asha@example.com' }, isLoading: false, logout: async () => {} }

before(async () => {
  ssr = await createSsrLoader()
  mod = {
    Sidebar: (await ssr.load('/src/components/dashboard/DashboardSidebar.jsx')).default,
    AuthContext: (await ssr.load('/src/context/AuthContext.js')).AuthContext,
  }
})
after(async () => ssr?.close())

const renderSidebar = (path, props = {}) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(mod.AuthContext.Provider, { value: auth }, createElement(mod.Sidebar, { isOpen: false, onClose: () => {}, ...props }))
    )
  )

// The pieces of the group, cut out of the HTML
const toggleOf = (html) => html.match(/<button[^>]*sidebar-group-toggle[^>]*>/)?.[0] ?? ''
const submenuOf = (html) => html.match(/<ul[^>]*class="sidebar-submenu"[^>]*>[^]*?<\/ul>/)?.[0] ?? ''

describe('Portfolio Analysis is a button that controls a submenu', () => {
  let html = ''
  before(() => { html = renderSidebar('/dashboard') })

  it('the heading is a real <button> named "Portfolio Analysis", with a chevron', () => {
    assert.ok(toggleOf(html), 'a toggle button exists')
    assert.match(html, /<button[^>]*sidebar-group-toggle[^>]*>[^]*?<span class="sidebar-link-label">Portfolio Analysis<\/span>[^]*?sidebar-chevron/)
    assert.ok(toggleOf(html).startsWith('<button'), 'the heading is a button')
    assert.ok(!/Portfolio Analysis<\/span><\/a>/.test(html), 'the heading is not a link')
  })

  it('it points at the submenu it controls (aria-controls matches the submenu id)', () => {
    const controls = toggleOf(html).match(/aria-controls="([^"]+)"/)?.[1]
    assert.ok(controls)
    assert.match(submenuOf(html), new RegExp(`id="${controls}"`))
  })

  it('the old "AI Portfolio Analysis" link is gone', () => {
    assert.ok(!html.includes('AI Portfolio Analysis'))
    assert.ok(!/\bAI\b/.test(html.replace(/<[^>]*>/g, ' ')), 'no "AI" anywhere in the sidebar text')
  })

  it('the submenu holds exactly the two options', () => {
    const submenu = submenuOf(html)
    assert.match(submenu, /Based on Current Investor Profile/)
    assert.match(submenu, /Based on Your Requirements/)
    assert.equal((submenu.match(/<li>/g) ?? []).length, 2)
  })
})

describe('on another page the group starts collapsed', () => {
  for (const path of ['/dashboard', '/portfolio', '/investor-profile']) {
    it(`${path}: aria-expanded is false, the submenu is hidden, nothing is highlighted`, () => {
      const html = renderSidebar(path)
      assert.match(toggleOf(html), /aria-expanded="false"/)
      assert.match(submenuOf(html), /hidden=""/)
      assert.ok(!toggleOf(html).includes('has-active-child'))
      assert.ok(!html.includes('sidebar-chevron is-open'), 'the chevron points the collapsed way')
      assert.ok(!html.includes('sidebar-sublink is-active'))
    })
  }
})

describe('on the current-profile analysis page the group opens itself', () => {
  for (const path of ['/ai-portfolio-analysis', '/ai-portfolio-analysis/']) {
    it(`${path}: expanded, option 1 highlighted and marked as the current page`, () => {
      const html = renderSidebar(path)
      assert.match(toggleOf(html), /aria-expanded="true"/)
      assert.ok(!/hidden=""/.test(submenuOf(html)), 'the submenu is visible')
      assert.match(toggleOf(html), /has-active-child/, 'the heading is tinted too')
      assert.match(html, /sidebar-chevron is-open/, 'the chevron points the expanded way')
      assert.match(html, /<a class="sidebar-sublink is-active" aria-current="page" href="\/ai-portfolio-analysis"[^>]*><span class="sidebar-link-label">Based on Current Investor Profile<\/span><\/a>/)
    })
  }

  it('option 2 is never highlighted, even here', () => {
    const html = renderSidebar('/ai-portfolio-analysis')
    assert.equal((html.match(/sidebar-sublink is-active/g) ?? []).length, 1)
  })
})

describe('"Based on Your Requirements" is a working option', () => {
  let html = ''
  let option = ''
  before(() => {
    html = renderSidebar('/ai-portfolio-analysis')
    option = html.match(/<a [^>]*href="\/portfolio-analysis\/requirements"[^>]*>[^]*?<\/a>/)?.[0] ?? ''
  })

  it('is a link to its own page (no longer a disabled button) with no Coming Soon tag', () => {
    assert.ok(option, 'it is rendered as a link')
    assert.match(option, /href="\/portfolio-analysis\/requirements"/)
    assert.ok(!option.includes('Coming Soon') && !option.includes('disabled'))
    assert.ok(!/<button[^>]*sidebar-sublink/.test(html), 'no disabled option button is left in the submenu')
    assert.ok(!html.includes('Based on Your Requirements is coming soon'), 'no "coming soon" tooltip is left')
  })

  it('no "Coming Soon" tag is left anywhere in the sidebar', () => {
    for (const path of ['/dashboard', '/ai-portfolio-analysis', '/portfolio-analysis/requirements']) assert.ok(!renderSidebar(path).includes('Coming Soon'), path)
  })

  it('on its own page the group is open and this option (only) is highlighted', () => {
    const page = renderSidebar('/portfolio-analysis/requirements')
    assert.match(page, /aria-expanded="true"/)
    assert.equal((page.match(/sidebar-sublink is-active/g) ?? []).length, 1)
    assert.match(page, /sidebar-sublink is-active[^>]*aria-current="page"[^>]*>[^]*?Based on Your Requirements/)
  })

  it('on the other analysis page it is shown but not highlighted, and the current-profile option is', () => {
    assert.match(option, /^<a class="sidebar-sublink" href=/, 'no is-active class and no aria-current')
    assert.ok(!option.includes('aria-current'))
    assert.match(html, /<a class="sidebar-sublink is-active" aria-current="page" href="\/ai-portfolio-analysis"[^>]*><span class="sidebar-link-label">Based on Current Investor Profile/)
  })

  it('both options are links to different addresses', () => {
    assert.equal((html.match(/href="\/ai-portfolio-analysis"/g) ?? []).length, 1)
    assert.equal((html.match(/href="\/portfolio-analysis\/requirements"/g) ?? []).length, 1)
  })
})

describe('the other menu items are unchanged', () => {
  let html = ''
  before(() => { html = renderSidebar('/dashboard') })
  it('links, planned modules, Settings and Logout are all still there', () => {
    for (const [href, label] of [['/dashboard', 'Dashboard'], ['/portfolio', 'My Portfolio'], ['/investor-profile', 'Investor Profile']]) {
      assert.match(html, new RegExp(`href="${href}"[^>]*>[^]*?${label}`))
    }
    for (const label of ['Documents', 'Settings']) assert.match(html, new RegExp(`${label}<\\/span><span class="sidebar-soon">Soon`))
    assert.match(html, /Logout/)
  })

  it('Portfolio Optimization and Performance Tracking are gone: no label, no tooltip, no "Soon" tag left over', () => {
    for (const path of ['/dashboard', '/ai-portfolio-analysis']) {
      const page = renderSidebar(path)
      assert.ok(!/Portfolio Optimization|Performance Tracking|optimi[sz]ation|performance/i.test(page), path)
      assert.equal((page.match(/sidebar-soon">Soon</g) ?? []).length, 2, 'only Documents and Settings keep a "Soon" tag')
    }
  })

  it('the items appear in this order: Dashboard, My Portfolio, Portfolio Analysis, Documents, Investor Profile, then Settings and Logout', () => {
    const labels = [...html.matchAll(/<span class="sidebar-link-label">([^<]+)<\/span>/g)].map((match) => match[1])
    assert.deepEqual(labels, ['Dashboard', 'My Portfolio', 'Portfolio Analysis', 'Based on Current Investor Profile', 'Based on Your Requirements', 'Documents', 'Investor Profile', 'Settings', 'Logout'])
  })
})

describe('mobile drawer and styling', () => {
  const css = readFileSync(new URL('./DashboardSidebar.css', import.meta.url), 'utf8')

  it('the drawer still opens and closes with the isOpen prop (and the group lives inside it)', () => {
    assert.match(renderSidebar('/dashboard', { isOpen: true }), /<aside class="sidebar is-open"/)
    assert.match(renderSidebar('/dashboard', { isOpen: false }), /<aside class="sidebar"/)
  })

  it('the mobile drawer rules are still in the stylesheet', () => {
    assert.match(css, /@media \(max-width: 960px\)[^]*?\.sidebar\.is-open/)
  })

  it('a collapsed submenu really is hidden (a class with "display" must not override the hidden attribute)', () => {
    assert.match(css, /\.sidebar-submenu\[hidden\]\s*\{\s*display:\s*none;/)
  })

  it('long option names may wrap instead of being cut off', () => {
    assert.match(css, /\.sidebar-sublink \.sidebar-link-label\s*\{\s*white-space:\s*normal;/)
  })

  it('keyboard focus is visible on the new options, and the chevron animation respects reduced motion', () => {
    assert.match(css, /\.sidebar-sublink:focus-visible\s*\{\s*outline:/)
    assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.sidebar-chevron\s*\{\s*transition:\s*none;/)
  })
})
