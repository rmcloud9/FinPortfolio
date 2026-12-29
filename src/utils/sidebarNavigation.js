// What the left sidebar contains. Plain data plus two tiny helpers (no React), so the menu can be extended
// by editing this file and can be tested on its own.
//
// An item is one of three kinds:
//   { label, icon, to }         a real page: a link
//   { label, icon }             a planned module with no page yet: a disabled "Soon" button
//   { label, icon, children }   a group: a button that expands or collapses a submenu of children
//
// A child is { label, to } (a real page) or { label, comingSoon: true } (visible, but it goes nowhere). Both
// options of Portfolio Analysis are real pages now; `comingSoon` stays supported for planned options.
import { matchPath } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  ChartPie,
  FileText,
  UserRound,
  Settings,
} from 'lucide-react'

// The address of the Portfolio Analysis page that is based on the saved Investor Profile.
// (The address keeps its original spelling on purpose: bookmarks keep working and nothing else has to change.)
export const CURRENT_PROFILE_ANALYSIS_PATH = '/ai-portfolio-analysis'

// The Portfolio Analysis page where the user asks their own financial question
export const REQUIREMENTS_ANALYSIS_PATH = '/portfolio-analysis/requirements'

export const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard' },
  { label: 'My Portfolio', icon: Briefcase, to: '/portfolio' },
  {
    label: 'Portfolio Analysis',
    icon: ChartPie,
    children: [
      { label: 'Based on Current Investor Profile', to: CURRENT_PROFILE_ANALYSIS_PATH },
      { label: 'Based on Your Requirements', to: REQUIREMENTS_ANALYSIS_PATH },
    ],
  },
  { label: 'Documents', icon: FileText },
  { label: 'Investor Profile', icon: UserRound, to: '/investor-profile' },
]

export const SETTINGS_ITEM = { label: 'Settings', icon: Settings }

export const isGroup = (item) => Array.isArray(item.children) && item.children.length > 0

// Is the user on this child's page right now? Only a real page (a child with `to`) can be active, and the
// address must match exactly (React Router's own matching, so a trailing slash does not matter).
export const isChildActive = (child, pathname) => Boolean(child.to) && matchPath({ path: child.to, end: true }, pathname) !== null

// Is the user on any page of this group? (Used to open the group automatically and to tint its heading.)
export const hasActiveChild = (item, pathname) => isGroup(item) && item.children.some((child) => isChildActive(child, pathname))
