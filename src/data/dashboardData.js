// Sample (demo) data for the dashboard. All figures are fictional.
//
// Later, this file can be replaced by data fetched from the backend API.
// The dashboard components only receive this data through props, so they
// will not need to change when that happens.

export const investor = {
  name: 'Investor',
}

export const portfolioSummary = {
  portfolioValue: 542500,
  investedAmount: 500000,
  riskProfile: 'Moderate',
  investmentHorizon: '5–7 years',
}

// "percent" values add up to 100
export const assetAllocation = [
  { name: 'Stocks', percent: 30 },
  { name: 'Bonds', percent: 20 },
  { name: 'Mutual Funds', percent: 25 },
  { name: 'Fixed Deposits', percent: 15 },
  { name: 'Real Estate', percent: 10 },
]

export const performanceHistory = [
  { month: 'Jul', fullMonth: 'July', value: 500000 },
  { month: 'Aug', fullMonth: 'August', value: 508000 },
  { month: 'Sep', fullMonth: 'September', value: 503000 },
  { month: 'Oct', fullMonth: 'October', value: 518500 },
  { month: 'Nov', fullMonth: 'November', value: 527000 },
  { month: 'Dec', fullMonth: 'December', value: 542500 },
]

// "amount: null" means the activity has no cash amount (for example a valuation update)
export const recentActivity = [
  { id: 1, description: 'Added investment to Stocks', category: 'Stocks', date: '5 Dec 2026', amount: 25000 },
  { id: 2, description: 'Mutual Fund investment updated', category: 'Mutual Funds', date: '28 Nov 2026', amount: 10000 },
  { id: 3, description: 'Fixed Deposit renewed', category: 'Fixed Deposits', date: '18 Nov 2026', amount: 50000 },
  { id: 4, description: 'Bond interest recorded', category: 'Bonds', date: '20 Oct 2026', amount: 1800 },
  { id: 5, description: 'Real Estate valuation updated', category: 'Real Estate', date: '2 Oct 2026', amount: null },
]
