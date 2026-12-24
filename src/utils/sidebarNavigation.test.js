// Tests the sidebar's contents (utils/sidebarNavigation.js): which items exist, where they lead, and which one
// is "active". No React, no browser and no network are involved.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENT_PROFILE_ANALYSIS_PATH,
  NAV_ITEMS,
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

  it('sits where the old link was: between My Portfolio and Portfolio Optimization', () => {
    const labels = NAV_ITEMS.map((item) => item.label)
    assert.deepEqual(labels, ['Dashboard', 'My Portfolio', 'Portfolio Analysis', 'Portfolio Optimization', 'Performance Tracking', 'Documents', 'Investor Profile'])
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

  it('"Based on Your Requirements" is marked Coming Soon and has no address, so it cannot lead anywhere', () => {
    const [, requirements] = group.children
    assert.equal(requirements.comingSoon, true)
    assert.equal(requirements.to, undefined)
    assert.equal(requirements.children, undefined)
  })

  it('no option other than the current-profile page has an address', () => {
    assert.deepEqual(group.children.filter((child) => child.to).map((child) => child.to), ['/ai-portfolio-analysis'])
  })
})

describe('the rest of the menu is unchanged', () => {
  it('Portfolio Optimization is still its own planned item: not merged into Portfolio Analysis, and not a link', () => {
    const optimization = NAV_ITEMS.find((item) => item.label === 'Portfolio Optimization')
    assert.ok(optimization)
    assert.equal(optimization.to, undefined)
    assert.equal(optimization.children, undefined)
    assert.ok(!group.children.some((child) => /optimi[sz]ation/i.test(child.label)))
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

  it('a Coming Soon option is never active, whatever the address', () => {
    for (const path of ['/ai-portfolio-analysis', '/', '/portfolio-analysis/requirements']) assert.ok(!isChildActive(requirements, path), path)
  })

  it('the group is "active" (and opens itself) only on a page of its own', () => {
    assert.ok(hasActiveChild(group, '/ai-portfolio-analysis'))
    for (const path of ['/dashboard', '/portfolio', '/investor-profile']) assert.ok(!hasActiveChild(group, path), path)
    assert.ok(!hasActiveChild(NAV_ITEMS[0], '/dashboard'), 'a plain link is not a group')
  })
})
