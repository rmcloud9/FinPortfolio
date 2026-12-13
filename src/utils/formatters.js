// Number and date formatting helpers for the Indian numbering system (₹5,42,500).

const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const withPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// 542500 -> "₹5,42,500"   1234.5 -> "₹1,234.50"   (paise are shown only when there are any)
export function formatCurrency(value) {
  const amount = value === 0 ? 0 : value // turns -0 into 0
  return (Number.isInteger(amount) ? wholeRupees : withPaise).format(amount)
}

// 42500 -> "+₹42,500"   -1000 -> "-₹1,000"
export function formatSignedCurrency(value) {
  return `${value > 0 ? '+' : ''}${formatCurrency(value)}`
}

// 4.857 -> "+4.86%"   -5 -> "-5.00%"   0 -> "0.00%"
export function formatPercent(value) {
  const percent = value === 0 ? 0 : value
  return `${percent > 0 ? '+' : ''}${percent.toFixed(2)}%`
}

// 520000 -> "₹5.2L" (short form for chart axes; 1 lakh = 1,00,000)
export function formatLakhs(value) {
  return `₹${Number((value / 100000).toFixed(1))}L`
}

// "2026-12-05T00:00:00.000Z" -> "5 Dec 2026" (read in UTC so the day never shifts)
export function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// A moment in time (createdAt / updatedAt) shown as a date in the user's own time zone: "12 Dec 2026"
export function formatLocalDate(isoString) {
  return new Date(isoString).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
