// Renders the "Based on Your Requirements" page and its parts to HTML (server-side, inside Node) and checks what the
// user would see. No browser, no backend, no extra test library. Clicking and typing are checked in a real browser
// (see the delivery notes); the rules for WHEN a request is sent are tested in requirementsRequestController.test.js.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createSsrLoader } from '../../test/viteSsr.js'

let ssr
let mod = {}
const render = (element, path = '/') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))
const textOf = (html) => html.replace(/<svg[^]*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ')

before(async () => {
  ssr = await createSsrLoader()
  mod = {
    App: (await ssr.load('/src/App.jsx')).default,
    AuthContext: (await ssr.load('/src/context/AuthContext.js')).AuthContext,
    Form: (await ssr.load('/src/components/requirements/RequirementsForm.jsx')).default,
    Message: (await ssr.load('/src/components/requirements/RequirementsMessage.jsx')).default,
    Loading: (await ssr.load('/src/components/requirements/RequirementsLoading.jsx')).default,
    Result: (await ssr.load('/src/components/requirements/RequirementsResult.jsx')).default,
  }
})
after(async () => ssr?.close())

const auth = { user: { name: 'Asha Verma', email: 'asha@example.com' }, isLoading: false, logout: async () => {} }
const page = (path) => render(createElement(mod.AuthContext.Provider, { value: auth }, createElement(mod.App)), path)

const answer = (overrides = {}) => ({
  generatedAt: '2026-12-24T08:00:00.000Z',
  question: 'Is my current portfolio too risky?',
  answeredQuestion: null,
  partiallyAnswered: false,
  context: { profileAvailable: true, investmentCount: 3 },
  analysis: {
    title: 'Is your portfolio too risky?',
    summary: 'Your portfolio is leaning towards stocks, which is higher risk than a moderate profile usually suggests.',
    sections: [
      { heading: 'How this relates to your portfolio', body: 'First paragraph about your holdings.\n\nSecond paragraph about risk.', points: ['Stocks are 58% of the recorded value.', 'Bonds are 22%.'] },
      { heading: 'Things to consider', body: '', points: ['Review your allocation once a year.'] },
    ],
    assumptions: ['Your recorded values are up to date.'],
    missingInformation: ['Your retirement age is not recorded.'],
  },
  ...overrides,
})

describe('the page opens ready for a question', () => {
  let html = ''
  before(() => { html = page('/portfolio-analysis/requirements') })

  it('has the heading and a short explanation of what it does', () => {
    assert.match(html, /<h1[^>]*>Based on Your Requirements<\/h1>/)
    assert.match(textOf(html), /Ask your own financial or investment question/)
  })

  it('has a large text area with the suggested placeholder and a label', () => {
    assert.match(html, /<textarea[^>]*id="requirements-question"/)
    assert.match(html, /placeholder="Describe your financial question or what you would like to understand about your investments\.\.\."/)
    assert.match(html, /<label[^>]*for="requirements-question"/)
    assert.match(html, /rows="6"/)
  })

  it('has a Generate Analysis button that is enabled, and no result, loading or message yet', () => {
    assert.match(html, /<button type="submit"[^>]*class="ai-button ai-button--primary"(?![^>]*disabled)[^>]*>[^]*?Generate Analysis/)
    assert.ok(!html.includes('Preparing your analysis'))
    assert.ok(!html.includes('role="alert"'))
    assert.ok(!html.includes('req-question-label'), 'no answer is shown')
  })

  it('offers the example questions as buttons that do not submit the form', () => {
    const examples = [...html.matchAll(/<button type="button" class="req-example"[^>]*>([^<]+)<\/button>/g)].map((match) => match[1])
    assert.equal(examples.length, 6)
    assert.ok(examples.includes('What should I consider before investing an additional ₹50,000?'))
    assert.ok(examples.includes('Is my current portfolio too risky?'))
  })

  it('shows a character counter that starts at 0', () => {
    assert.match(html, /id="requirements-counter"[^>]*>0 \/ 1,000</)
  })

  it('sits in the dashboard layout: sidebar with the Portfolio Analysis group open and this option highlighted', () => {
    assert.match(html, /aria-expanded="true"/)
    assert.match(html, /<a class="sidebar-sublink is-active" aria-current="page" href="\/portfolio-analysis\/requirements"[^>]*><span class="sidebar-link-label">Based on Your Requirements/)
  })

  it('the other analysis page is untouched and still has its own toolbar', () => {
    const other = page('/ai-portfolio-analysis')
    assert.match(other, /<h1[^>]*>Portfolio Analysis<\/h1>/)
    assert.ok(!other.includes('requirements-question'))
  })
})

describe('the form', () => {
  const props = { value: '', onChange: () => {}, onSubmit: () => {} }

  it('fills the box with the text it is given and counts the cleaned characters', () => {
    const html = render(createElement(mod.Form, { ...props, value: 'What is   a bond?', isLoading: false }))
    assert.match(html, /<textarea[^>]*>What is   a bond\?<\/textarea>/)
    assert.match(html, />15 \/ 1,000</)
  })

  it('while a request runs: the button says Generating and is disabled, the box is read-only and the examples are disabled', () => {
    const html = render(createElement(mod.Form, { ...props, value: 'What is a bond?', isLoading: true }))
    assert.match(html, /<button type="submit"[^>]*disabled=""[^>]*>[^]*?Generating…/)
    assert.match(html, /<textarea[^>]*readOnly=""/)
    const examples = [...html.matchAll(/<button type="button" class="req-example"([^>]*)>/g)]
    assert.equal(examples.length, 6)
    assert.ok(examples.every((example) => example[1].includes('disabled')))
  })

  it('warns when the question is too long: red counter, invalid box', () => {
    const html = render(createElement(mod.Form, { ...props, value: 'a'.repeat(1001), isLoading: false }))
    assert.match(html, /req-counter req-counter--over[^>]*>1,001 \/ 1,000</)
    assert.match(html, /aria-invalid="true"/)
    assert.match(html, /req-textarea req-textarea--over/)
  })

  it('shows a message passed under the box, before the button', () => {
    const html = render(createElement(mod.Form, { ...props, isLoading: false }, createElement('p', { id: 'probe' }, 'A message')))
    assert.ok(html.indexOf('id="probe"') > html.indexOf('req-examples'))
    assert.ok(html.indexOf('id="probe"') < html.indexOf('type="submit"'))
  })
})

describe('messages', () => {
  const show = (error) => render(createElement(mod.Message, { error }))

  it('an out-of-domain question shows the fixed message in a blue guidance box, with nothing technical', () => {
    const html = show({ status: 422, code: 'OUT_OF_SCOPE', message: 'raw: decision=reject {"financialQuestion":null}' })
    assert.match(html, /class="ai-error req-message ai-error--guidance" role="alert" data-kind="out_of_scope"/)
    assert.match(textOf(html), /This feature is limited to financial planning, investments and portfolio-related questions\. Please enter a relevant financial question\./)
    assert.ok(!/raw:|decision|financialQuestion/.test(html))
  })
  it('empty input shows "Please enter a question."', () => {
    assert.match(textOf(show({ status: 400, code: 'INVALID_QUESTION', message: 'Please enter a question.' })), /Please enter a question\./)
  })
  it('real failures are red boxes in plain words', () => {
    for (const [error, pattern] of [
      [{ status: 429 }, /limit for now/],
      [{ status: 502, code: 'ANALYSIS_INVALID' }, /could not be used/],
      [{ status: 503, code: 'UNAVAILABLE' }, /busy or temporarily unavailable/],
      [{ status: 0, message: 'Cannot reach the server.' }, /Cannot reach the server/],
    ]) {
      const html = show(error)
      assert.ok(!html.includes('ai-error--guidance'))
      assert.match(textOf(html), pattern)
    }
  })
})

describe('loading', () => {
  it('shows a status message that is announced to screen readers, with placeholders', () => {
    const html = render(createElement(mod.Loading))
    assert.match(html, /role="status" aria-live="polite"/)
    assert.match(textOf(html), /Working on your question/)
    assert.match(html, /ai-skeleton/)
  })
})

describe('the answer', () => {
  let html = ''
  before(() => { html = render(createElement(mod.Result, { result: answer() })) })

  it('shows the title, the question that was asked and the summary', () => {
    const text = textOf(html)
    assert.match(text, /Is your portfolio too risky\?/)
    assert.match(text, /Your question Is my current portfolio too risky\?/)
    assert.match(html, /<p class="ai-summary">Your portfolio is leaning towards stocks/)
  })

  it('draws each section with its own heading, paragraphs and bullet points', () => {
    assert.match(html, /<h2 class="panel-title">How this relates to your portfolio<\/h2>/)
    assert.match(html, /<h2 class="panel-title">Things to consider<\/h2>/)
    assert.equal((html.match(/<p class="ai-body req-paragraph">/g) ?? []).length, 2, 'blank lines split paragraphs; an empty body draws none')
    assert.equal((html.match(/<ul class="req-points">/g) ?? []).length, 2)
    assert.match(html, /<li>Stocks are 58% of the recorded value\.<\/li>/)
  })

  it('shows Assumptions and Missing information when there are some', () => {
    assert.match(html, /<h2 class="panel-title">Assumptions<\/h2>/)
    assert.match(html, /Your recorded values are up to date\./)
    assert.match(html, /<h2 class="panel-title">Missing information<\/h2>/)
    assert.match(html, /Your retirement age is not recorded\./)
  })

  it('a simple educational answer has no sections, and empty Assumptions / Missing information are not drawn', () => {
    const simple = render(createElement(mod.Result, { result: answer({ analysis: { title: 'What is a fixed deposit?', summary: 'A fixed deposit is a savings product.', sections: [], assumptions: [], missingInformation: [] } }) }))
    assert.match(simple, /A fixed deposit is a savings product\./)
    assert.ok(!simple.includes('Assumptions') && !simple.includes('Missing information'))
    assert.equal((simple.match(/<section class="panel"/g) ?? []).length, 1, 'only the summary panel')
  })

  it('a partly answered question says which part was answered', () => {
    const partial = render(createElement(mod.Result, { result: answer({ partiallyAnswered: true, answeredQuestion: 'What is inflation?' }) }))
    assert.match(textOf(partial), /Only the financial part of your question was answered: “What is inflation\?”/)
    assert.ok(!textOf(html).includes('Only the financial part'), 'not shown for a fully answered question')
  })

  it('tells the user when no Investor Profile was used, with a link to complete it', () => {
    const none = render(createElement(mod.Result, { result: answer({ context: { profileAvailable: false, investmentCount: 0 } }) }))
    assert.match(textOf(none), /does not use an Investor Profile because none is saved yet/)
    assert.match(none, /href="\/investor-profile"/)
    assert.ok(!textOf(html).includes('none is saved yet'))
  })

  it('treats everything the model wrote as plain text: markup is escaped, never drawn', () => {
    const hostile = render(createElement(mod.Result, {
      result: answer({
        question: '<img src=x onerror=alert(1)>',
        analysis: {
          title: '<script>alert("title")</script>', summary: '<b>bold</b> & <iframe src="//evil"></iframe>',
          sections: [{ heading: '<h1>big</h1>', body: '<a href="javascript:alert(1)">click</a>', points: ['<svg onload=alert(1)>'] }],
          assumptions: ['<style>*{display:none}</style>'], missingInformation: [],
        },
      }),
    }))
    assert.ok(!/<script|<iframe|<img|<style|<svg onload|<h1>big|<a href="javascript/.test(hostile))
    assert.match(hostile, /&lt;script&gt;alert\(&quot;title&quot;\)&lt;\/script&gt;/)
    assert.match(hostile, /&lt;img src=x onerror=alert\(1\)&gt;/)
    assert.ok(!/dangerouslySetInnerHTML/.test(readFileSync(new URL('./RequirementsResult.jsx', import.meta.url), 'utf8')))
  })

  it('survives a thin or odd answer without crashing', () => {
    for (const result of [answer({ analysis: { title: 'T', summary: 'S' } }), answer({ analysis: { title: 'T', summary: 'S', sections: null, assumptions: 'x', missingInformation: undefined } }), answer({ context: undefined })]) {
      assert.doesNotThrow(() => render(createElement(mod.Result, { result })))
    }
  })
})

describe('wording of the whole feature', () => {
  it('has no "AI" label, model name, disclaimer, footer or generation details in anything the user reads', () => {
    const everything = [
      page('/portfolio-analysis/requirements'),
      render(createElement(mod.Loading)),
      render(createElement(mod.Result, { result: answer() })),
      render(createElement(mod.Message, { error: { status: 502, code: 'ANALYSIS_INVALID' } })),
    ].map(textOf).join(' ')
    assert.ok(!/\bAI\b|artificial|groq|gpt|llama|openai|disclaimer|latency|generated in|model/i.test(everything), everything.match(/.{20}(\bAI\b|groq|gpt|model|disclaimer).{20}/i)?.[0])
    assert.ok(!/optimi[sz]|performance tracking/i.test(everything))
  })
})
