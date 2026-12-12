// Browser-side checks for the investment form (the backend re-checks everything).
import { ASSET_TYPES } from './assetTypes.js'

const MAX_AMOUNT = 1_000_000_000_000
const DAY_MS = 24 * 60 * 60 * 1000

export const EMPTY_INVESTMENT_FORM = {
  assetName: '',
  assetType: '',
  investedAmount: '',
  currentValue: '',
  investmentDate: '',
  quantity: '',
  notes: '',
}

// Date in the browser's own time zone as YYYY-MM-DD (what <input type="date"> uses)
const toDateString = (date) => date.toLocaleDateString('en-CA')
export const todayString = () => toDateString(new Date())

// Turns a saved investment into the text values the form fields need
export function investmentToForm(investment) {
  return {
    assetName: investment.assetName,
    assetType: investment.assetType,
    investedAmount: String(investment.investedAmount),
    currentValue: String(investment.currentValue),
    investmentDate: investment.investmentDate.slice(0, 10), // "2026-01-15T00:00:00.000Z" -> "2026-01-15"
    quantity: investment.quantity == null ? '' : String(investment.quantity),
    notes: investment.notes ?? '',
  }
}

const hasAtMostDecimals = (value, places) => {
  const factor = 10 ** places
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6
}

function checkAmount(text, { label, allowZero }) {
  if (text.trim() === '') return `Enter the ${label}.`
  const amount = Number(text)
  if (!Number.isFinite(amount)) return `The ${label} must be a number.`
  if (allowZero ? amount < 0 : amount <= 0) return allowZero ? `The ${label} cannot be negative.` : `The ${label} must be greater than 0.`
  if (amount > MAX_AMOUNT) return `The ${label} is too large.`
  if (!hasAtMostDecimals(amount, 2)) return 'Use at most 2 decimal places.'
  return ''
}

// Returns an object like { assetName: 'Enter the investment name.' } (empty when everything is valid)
export function validateInvestmentForm(form) {
  const errors = {}

  const name = form.assetName.trim()
  if (!name) errors.assetName = 'Enter the investment name.'
  else if (name.length > 100) errors.assetName = 'Name must be 100 characters or fewer.'

  if (!ASSET_TYPES.includes(form.assetType)) errors.assetType = 'Choose an asset type.'

  const investedError = checkAmount(form.investedAmount, { label: 'invested amount', allowZero: false })
  if (investedError) errors.investedAmount = investedError

  const currentError = checkAmount(form.currentValue, { label: 'current value', allowZero: true })
  if (currentError) errors.currentValue = currentError

  if (!form.investmentDate) errors.investmentDate = 'Choose the investment date.'
  else if (form.investmentDate > toDateString(new Date(Date.now() + DAY_MS))) {
    errors.investmentDate = 'The investment date cannot be in the future.'
  }

  if (form.quantity.trim() !== '') {
    const quantity = Number(form.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) errors.quantity = 'Quantity must be a number greater than 0.'
    else if (!hasAtMostDecimals(quantity, 4)) errors.quantity = 'Use at most 4 decimal places.'
  }

  if (form.notes.trim().length > 500) errors.notes = 'Notes must be 500 characters or fewer.'

  return errors
}

// Converts the form's text values into the JSON the API expects.
// Empty optional fields are sent as null, which means "no value".
export function formToPayload(form) {
  return {
    assetName: form.assetName.trim(),
    assetType: form.assetType,
    investedAmount: Number(form.investedAmount),
    currentValue: Number(form.currentValue),
    investmentDate: form.investmentDate,
    quantity: form.quantity.trim() === '' ? null : Number(form.quantity),
    notes: form.notes.trim() === '' ? null : form.notes.trim(),
  }
}
