// Tests the sidebar's contents (utils/sidebarNavigation.js): which items exist, where they lead, and which one
// is "active". No React, no browser and no network are involved.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENT_PROFILE_ANALYSIS_PATH,
  NAV_ITEMS,
  REQUIREMENTS_ANALYSIS_PATH,
  SETTINGS_ITEM,
  hasActiveChild,
  isChildActive,
  isGroup,
} from './sidebarNavigation.js'

const group = NAV_ITEMS.find((item) => item.label === 'Portfolio Analysis')
const everyLabel = () => [...NAV_ITEMS, SETTINGS_ITEM].flatMap((item) => [item.label, ...(item.children ?? []).map((child) => child.label)])

describe('the Portfolio Analysis group', () => {
  it('replaces the old "AI Portfolio Analysis" link with one expandable parent item', () => {
    assert.ok(group, 'the group exists')
    assert.ok(isGroup(group))
    assert.equal(group.to, undefined, 'the parent itself leads nowhere: it only expands and collapses')
    assert.ok(!NAV_ITEMS.some((item) => item.label === 'AI Portfolio Analysis'))
    assert.equal(NAV_ITEMS.filter((item) => item.label === 'Portfolio Analysis').length, 1)
  })

  it('the whole menu is exactly: Dashboard, My Portfolio, Portfolio Analysis, Documents, Investor Profile', () => {
    const labels = NAV_ITEMS.map((item) => item.label)
    assert.deepEqual(labels, ['Dashboard', 'My Portfolio', 'Portfolio Analysis', 'Documents', 'Investor Profile'])
  })

  it('has exactly two options, in this order, with these names', () => {
    assert.deepEqual(group.children.map((child) => child.label), ['Based on Current Investor Profile', 'Based on Your Requirements'])
  })

  it('"Based on Current Investor Profile" opens the existing page', () => {
    const [current] = group.children
    assert.equal(current.to, '/ai-portfolio-analysis')
    assert.equal(current.to, CURRENT_PROFILE_ANALYSIS_PATH)
    assert.ok(!current.comingSoon)
  })

  it('"Based on Your Requirements" is now a real page: it has an address and is no longer Coming Soon', () => {
    const [, requirements] = group.children
    assert.equal(requirements.to, '/portfolio-analysis/requirements')
    assert.equal(requirements.to, REQUIREMENTS_ANALYSIS_PATH)
    assert.ok(!requirements.comingSoon)
    assert.equal(requirements.children, undefined)
  })

  it('both options have their own address, and they are different', () => {
    assert.deepEqual(group.children.filter((child) => child.to).map((child) => child.to), ['/ai-portfolio-analysis', '/portfolio-analysis/requirements'])
  })
})

describe('the rest of the menu is unchanged', () => {
  it('Portfolio Optimization and Performance Tracking are gone, from the menu and from the Portfolio Analysis options', () => {
    for (const label of ['Portfolio Optimization', 'Performance Tracking']) {
      assert.ok(!everyLabel().includes(label), `${label} must not be in the sidebar configuration`)
    }
    assert.ok(!everyLabel().some((label) => /optimi[sz]ation|performance/i.test(label)))
  })

  it('Documents is still a planned item (no address), and Settings still sits in the bottom area', () => {
    const documents = NAV_ITEMS.find((item) => item.label === 'Documents')
    assert.ok(documents)
    assert.equal(documents.to, undefined)
    assert.equal(documents.children, undefined)
    assert.equal(SETTINGS_ITEM.label, 'Settings')
    assert.equal(SETTINGS_ITEM.to, undefined)
  })

  it('the real pages still lead to their addresses', () => {
    const to = Object.fromEntries(NAV_ITEMS.filter((item) => item.to).map((item) => [item.label, item.to]))
    assert.deepEqual(to, { Dashboard: '/dashboard', 'My Portfolio': '/portfolio', 'Investor Profile': '/investor-profile' })
  })

  it('every item has an icon, and no label says "AI"', () => {
    for (const item of [...NAV_ITEMS, SETTINGS_ITEM]) assert.ok(item.icon, `${item.label} has an icon`)
    for (const label of everyLabel()) assert.ok(!/\bAI\b/i.test(label), label)
  })

  it('only a group has children', () => {
    for (const item of NAV_ITEMS) assert.equal(isGroup(item), item.label === 'Portfolio Analysis')
  })
})

describe('which option is active', () => {
  const [current, requirements] = group.children

  it('the current-profile option is active on its page, with or without a trailing slash', () => {
    assert.ok(isChildActive(current, '/ai-portfolio-analysis'))
    assert.ok(isChildActive(current, '/ai-portfolio-analysis/'))
  })

  it('it is not active on other pages, or on a longer address that merely starts the same way', () => {
    for (const path of ['/dashboard', '/portfolio', '/investor-profile', '/', '/ai-portfolio-analysis/extra', '/ai-portfolio-analysis-old']) {
      assert.ok(!isChildActive(current, path), path)
    }
  })

  it('"Based on Your Requirements" is active on its own page (with or without a trailing slash) and nowhere else', () => {
    assert.ok(isChildActive(requirements, '/portfolio-analysis/requirements'))
    assert.ok(isChildActive(requirements, '/portfolio-analysis/requirements/'))
    for (const path of ['/ai-portfolio-analysis', '/dashboard', '/', '/portfolio-analysis', '/portfolio-analysis/requirements/extra']) {
      assert.ok(!isChildActive(requirements, path), path)
    }
  })

  it('the two options are never active at the same time', () => {
    for (const path of ['/ai-portfolio-analysis', '/portfolio-analysis/requirements']) {
      assert.equal([current, requirements].filter((child) => isChildActive(child, path)).length, 1, path)
    }
  })

  it('a planned option (Coming Soon, no address) is still never active, whatever the address', () => {
    const planned = { label: 'Planned option', comingSoon: true }
    for (const path of ['/ai-portfolio-analysis', '/', '/portfolio-analysis/requirements']) assert.ok(!isChildActive(planned, path), path)
  })

  it('the group is "active" (and opens itself) only on a page of its own', () => {
    assert.ok(hasActiveChild(group, '/ai-portfolio-analysis'))
    assert.ok(hasActiveChild(group, '/portfolio-analysis/requirements'))
    for (const path of ['/dashboard', '/portfolio', '/investor-profile']) assert.ok(!hasActiveChild(group, path), path)
    assert.ok(!hasActiveChild(NAV_ITEMS[0], '/dashboard'), 'a plain link is not a group')
  })
})
