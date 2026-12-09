// Number formatting helpers for the Indian numbering system (₹5,42,500).

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

// 542500 -> "₹5,42,500"
export function formatCurrency(value) {
  return currencyFormatter.format(value)
}

// 520000 -> "₹5.2L" (short form for chart axes; 1 lakh = 1,00,000)
export function formatLakhs(value) {
  return `₹${Number((value / 100000).toFixed(1))}L`
}
