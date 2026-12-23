import { useEffect, useRef, useState } from 'react'
import Panel from '../dashboard/Panel'
import FormField from '../FormField'
import FormError from '../FormError'
import OptionCards from './OptionCards'
import {
  INVESTMENT_GOALS,
  RISK_QUESTIONS,
  LIQUIDITY_OPTIONS,
  EXPERIENCE_OPTIONS,
  HORIZON_MIN_YEARS,
  HORIZON_MAX_YEARS,
  RETIREMENT_AGE_MIN,
  RETIREMENT_AGE_MAX,
  RISK_DISCLAIMER,
} from '../../utils/investorProfileOptions'
import { EARLIEST_BIRTH_DATE, latestBirthDate } from '../../utils/age'
import {
  EMPTY_PROFILE_FORM,
  profileToForm,
  validateProfileForm,
  formToPayload,
} from '../../utils/investorProfileValidation'
import './InvestorProfileForm.css'

// Used to create the profile and to edit it later.
//   profile    : the saved profile, or null when creating one for the first time
//   retakeRisk : true starts the three risk questions empty and scrolls to them
//   onSubmit(payload) : saves it (returns a promise; throws an ApiError when the server says no)
//   onCancel   : leaves the form (only shown when a profile already exists)
function InvestorProfileForm({ profile, retakeRisk = false, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => (profile ? profileToForm(profile, { retakeRisk }) : EMPTY_PROFILE_FORM))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const riskSectionRef = useRef(null)

  // "Retake risk assessment" lands on the questions straight away
  useEffect(() => {
    if (retakeRisk) riskSectionRef.current?.scrollIntoView({ block: 'start' })
  }, [retakeRisk])

  // After a failed submit, bring the first problem into view (the form is long)
  useEffect(() => {
    if (Object.keys(errors).length === 0) return
    document.querySelector('.profile-form .field-error')?.scrollIntoView({ block: 'center' })
  }, [errors])

  // Returns a function that stores a new value for one field and clears that field's error
  const setField = (field) => (valueOrEvent) => {
    const value = typeof valueOrEvent === 'string' ? valueOrEvent : valueOrEvent.target.value
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isSubmitting) return

    // 1. Quick checks in the browser
    const nextErrors = validateProfileForm(form)
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    // 2. Save through the backend, which also works out the risk score and category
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
    <form className="profile-form" onSubmit={handleSubmit} noValidate>
      <Panel title="1. Investment goal" subtitle="What is your main reason for investing? Choose the one that matters most right now.">
        <OptionCards
          name="investmentGoal"
          legend="Main investment goal"
          hideLegend
          options={INVESTMENT_GOALS}
          value={form.investmentGoal}
          onChange={setField('investmentGoal')}
          error={errors.investmentGoal}
        />
      </Panel>

      <div ref={riskSectionRef} className="profile-risk-anchor">
        <Panel
          title="2. Risk tolerance"
          subtitle="Answer three short questions about how you feel when investments go up and down. There are no right or wrong answers."
        >
          <p className="profile-disclaimer">{RISK_DISCLAIMER}</p>

          <div className="profile-questions">
            {RISK_QUESTIONS.map((question, index) => (
              <OptionCards
                key={question.id}
                name={question.id}
                legend={`${index + 1}. ${question.question}`}
                options={question.options}
                value={form[question.id]}
                onChange={setField(question.id)}
                error={errors[question.id]}
                variant="list"
              />
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="3. Investment time horizon" subtitle="How long do you generally plan to keep your money invested?">
        <div className="profile-horizon">
          <FormField
            id="investmentHorizonYears"
            label="Number of years"
            type="number"
            inputMode="numeric"
            min={HORIZON_MIN_YEARS}
            max={HORIZON_MAX_YEARS}
            step="1"
            placeholder="e.g. 5"
            hint={`Enter a whole number from ${HORIZON_MIN_YEARS} to ${HORIZON_MAX_YEARS}.`}
            value={form.investmentHorizonYears}
            onChange={setField('investmentHorizonYears')}
            error={errors.investmentHorizonYears}
          />
        </div>
      </Panel>

      <Panel title="4. Liquidity needs" subtitle="How easily might you need to get your money back out?">
        <OptionCards
          name="liquidityNeeds"
          legend="Liquidity needs"
          hideLegend
          options={LIQUIDITY_OPTIONS}
          value={form.liquidityNeeds}
          onChange={setField('liquidityNeeds')}
          error={errors.liquidityNeeds}
        />
      </Panel>

      <Panel title="5. Investment experience" subtitle="This helps us understand you better. It does not change your risk score.">
        <OptionCards
          name="investmentExperience"
          legend="Investment experience"
          hideLegend
          options={EXPERIENCE_OPTIONS}
          value={form.investmentExperience}
          onChange={setField('investmentExperience')}
          error={errors.investmentExperience}
        />
      </Panel>

      <Panel
        title="6. About you and your savings (optional)"
        subtitle="These help with retirement planning later. You can leave any of them blank and add them whenever you like."
      >
        <div className="profile-about-grid">
          <FormField
            id="dateOfBirth"
            label="Date of birth"
            optional
            type="date"
            min={EARLIEST_BIRTH_DATE}
            max={latestBirthDate()}
            value={form.dateOfBirth}
            onChange={setField('dateOfBirth')}
            error={errors.dateOfBirth}
          />
          <FormField
            id="retirementAge"
            label="Desired retirement age"
            optional
            type="number"
            inputMode="numeric"
            min={RETIREMENT_AGE_MIN}
            max={RETIREMENT_AGE_MAX}
            step="1"
            placeholder="e.g. 60"
            hint={`A whole number up to ${RETIREMENT_AGE_MAX}. It must be greater than your current age.`}
            value={form.retirementAge}
            onChange={setField('retirementAge')}
            error={errors.retirementAge}
          />
          <FormField
            id="monthlyInvestmentCapacity"
            label="Monthly investment capacity (₹)"
            optional
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="e.g. 25000"
            hint="What you can comfortably invest every month."
            value={form.monthlyInvestmentCapacity}
            onChange={setField('monthlyInvestmentCapacity')}
            error={errors.monthlyInvestmentCapacity}
          />
        </div>
      </Panel>

      <FormError message={formError} />

      <div className="profile-form-actions">
        {onCancel && (
          <button type="button" className="profile-button profile-button--secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="profile-button profile-button--primary"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? 'Saving…' : profile ? 'Save Changes' : 'Save Profile'}
        </button>
      </div>
    </form>
  )
}

export default InvestorProfileForm
