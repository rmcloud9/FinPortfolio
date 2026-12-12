import { useState } from 'react'
import FormField from '../FormField'
import FormError from '../FormError'
import { ASSET_TYPES } from '../../utils/assetTypes'
import {
  EMPTY_INVESTMENT_FORM,
  investmentToForm,
  validateInvestmentForm,
  formToPayload,
  todayString,
} from '../../utils/investmentValidation'
import './InvestmentForm.css'

// Used for both adding and editing.
//   investment: the investment being edited, or null when adding a new one
//   onSubmit(payload): saves it (returns a promise and throws an ApiError when the server says no)
//   onCancel(): closes the dialog
function InvestmentForm({ investment, onSubmit, onCancel }) {
  const isEditing = Boolean(investment)

  // All field values are kept as text, exactly as typed. They are converted to numbers on submit.
  const [form, setForm] = useState(() => (investment ? investmentToForm(investment) : EMPTY_INVESTMENT_FORM))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleChange = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isSubmitting) return

    // 1. Quick checks in the browser
    const nextErrors = validateInvestmentForm(form)
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    // 2. Send to the backend. On success the page closes this dialog.
    setIsSubmitting(true)
    try {
      await onSubmit(formToPayload(form))
    } catch (error) {
      const serverErrors = error.fieldErrors ?? {}
      setErrors(serverErrors)
      setFormError(Object.keys(serverErrors).length > 0 ? '' : error.message)
      setIsSubmitting(false)
    }
  }

  return (
    <form className="investment-form" onSubmit={handleSubmit} noValidate>
      <FormField
        id="assetName"
        label="Investment Name"
        placeholder="e.g. HDFC Bank, SBI Bluechip Fund"
        autoComplete="off"
        maxLength={100}
        value={form.assetName}
        onChange={handleChange('assetName')}
        error={errors.assetName}
      />

      <FormField
        id="assetType"
        label="Asset Type"
        as="select"
        options={ASSET_TYPES}
        placeholder="Select an asset type"
        value={form.assetType}
        onChange={handleChange('assetType')}
        error={errors.assetType}
      />

      <div className="investment-form-grid">
        <FormField
          id="investedAmount"
          label="Invested Amount (₹)"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={form.investedAmount}
          onChange={handleChange('investedAmount')}
          error={errors.investedAmount}
        />
        <FormField
          id="currentValue"
          label="Current Value (₹)"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={form.currentValue}
          onChange={handleChange('currentValue')}
          error={errors.currentValue}
        />
      </div>
      <p className="investment-form-note">
        You enter and update the current value yourself. Live market prices are not connected yet.
      </p>

      <div className="investment-form-grid">
        <FormField
          id="investmentDate"
          label="Investment Date"
          type="date"
          max={todayString()}
          value={form.investmentDate}
          onChange={handleChange('investmentDate')}
          error={errors.investmentDate}
        />
        <FormField
          id="quantity"
          label="Quantity"
          optional
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder="e.g. 50 shares or units"
          value={form.quantity}
          onChange={handleChange('quantity')}
          error={errors.quantity}
        />
      </div>

      <FormField
        id="notes"
        label="Notes"
        optional
        as="textarea"
        rows={3}
        maxLength={500}
        placeholder="Anything you want to remember about this investment"
        value={form.notes}
        onChange={handleChange('notes')}
        error={errors.notes}
      />

      <FormError message={formError} />

      <div className="dialog-actions">
        <button type="button" className="dialog-button dialog-button--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="dialog-button dialog-button--primary"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Investment'}
        </button>
      </div>
    </form>
  )
}

export default InvestmentForm
