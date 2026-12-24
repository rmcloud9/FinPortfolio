// Tests for the feature labels at the bottom of the login / register brand panel. Components are rendered to HTML
// inside Node; the CSS file is read as text to check the responsive grid. Layout itself is checked in a browser.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createSsrLoader } from '../test/viteSsr.js'

let ssr
let html = ''
let page = {}
const css = readFileSync(new URL('./BrandPanel.css', import.meta.url), 'utf8')
const render = (element, path) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))

before(async () => {
  ssr = await createSsrLoader()
  const BrandPanel = (await ssr.load('/src/components/BrandPanel.jsx')).default
  html = render(createElement(BrandPanel), '/login')
  const App = (await ssr.load('/src/App.jsx')).default
  const AuthContext = (await ssr.load('/src/context/AuthContext.js')).AuthContext
  const auth = { user: null, isLoading: false, logout: async () => {} }
  for (const path of ['/login', '/register']) page[path] = render(createElement(AuthContext.Provider, { value: auth }, createElement(App)), path)
})
after(async () => ssr?.close())

// [label, icon class] of every feature item, in order
const items = () => [...html.matchAll(/<li class="feature-item"[^>]*>([^]*?)<\/li>/g)].map((m) => [
  m[1].match(/class="feature-label">([^<]+)</)[1],
  m[1].match(/lucide-([a-z-]+)/)?.[1],
])

describe('brand panel features', () => {
  it('shows exactly four features, in the requested order', () => {
    assert.deepEqual(items().map(([label]) => label), ['Portfolio Management', 'Investor Profiling', 'Portfolio Analysis', 'Document Management'])
  })

  it('each label appears exactly once in the panel', () => {
    // The heading is "Financial Portfolio Management", which contains one label as a substring, so count whole labels
    const labels = [...html.matchAll(/class="feature-label">([^<]+)</g)].map((match) => match[1])
    for (const label of ['Portfolio Management', 'Investor Profiling', 'Portfolio Analysis', 'Document Management']) {
      assert.equal(labels.filter((found) => found === label).length, 1, label)
    }
  })

  it('uses the right icons: briefcase, target, pie chart, files', () => {
    assert.deepEqual(items().map(([, icon]) => icon), ['briefcase', 'target', 'chart-pie', 'files'])
  })

  it('the old Financial Planning label and the discontinued features are absent', () => {
    assert.ok(!/Financial Planning/i.test(html))
    assert.ok(!/optimi[sz]|performance tracking/i.test(html.replace(/<[^>]*>/g, ' ')))
    assert.ok(!html.includes('lucide-trending-up') && !html.includes('lucide-sliders'))
  })

  it('icons are decorative (hidden from screen readers) and the heading and description are unchanged', () => {
    assert.equal((html.match(/<svg[^>]*aria-hidden="true"/g) ?? []).length >= 4, true)
    assert.match(html, /<h1 class="brand-heading">Financial Portfolio Management<\/h1>/)
    assert.match(html, /Plan, manage and analyze your portfolio with intelligent financial insights\./)
  })

  it('Document Management is only a label: no link or button is added for it', () => {
    const item = html.match(/<li class="feature-item"[^>]*>(?:(?!<\/li>)[^])*Document Management[^]*?<\/li>/)[0]
    assert.ok(!/<(a|button)\b/.test(item))
  })

  it('appears on both the login and the register pages', () => {
    for (const path of ['/login', '/register']) {
      for (const label of ['Portfolio Management', 'Investor Profiling', 'Portfolio Analysis', 'Document Management']) {
        assert.ok(page[path].includes(`>${label}<`), `${path}: ${label}`)
      }
      assert.ok(!page[path].includes('Financial Planning'), path)
    }
  })

  it('the login and register forms are still rendered next to it', () => {
    assert.match(page['/login'], /<form/)
    assert.match(page['/login'], /type="password"/)
    assert.match(page['/register'], /<form/)
    assert.match(page['/register'], /type="password"/)
  })
})

describe('brand panel grid', () => {
  const base = css.slice(css.indexOf('.feature-list {'), css.indexOf('.feature-item {'))
  it('is four equal columns on a wide panel', () => {
    assert.match(base, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('becomes a 2 x 2 grid on narrower screens', () => {
    const narrow = css.match(/@media \(max-width: 1100px\) \{[^]*?\n\}/)[0]
    assert.match(narrow, /\.feature-list \{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('lets labels wrap instead of overflowing', () => {
    assert.match(css, /\.feature-item \{[^}]*min-width:\s*0/)
    assert.match(css, /\.feature-label \{[^}]*overflow-wrap:\s*break-word/)
  })
})
