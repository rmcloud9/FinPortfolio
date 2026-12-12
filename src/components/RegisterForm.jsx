import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { User, Mail, Lock } from 'lucide-react'
import FormField from './FormField'
import FormError from './FormError'
import { useAuth } from '../hooks/useAuth'
import {
  validateEmail,
  validateNewPassword,
  collectErrors,
  MIN_PASSWORD_LENGTH,
} from '../utils/validation'

const EMPTY_FORM = { fullName: '', email: '', password: '', confirmPassword: '' }

function validate({ fullName, email, password, confirmPassword }) {
  return collectErrors({
    fullName: fullName.trim() ? '' : 'Enter your full name.',
    email: validateEmail(email),
    password: validateNewPassword(password),
    confirmPassword: !confirmPassword
      ? 'Confirm your password.'
      : confirmPassword !== password
        ? 'Passwords do not match.'
        : '',
  })
}

function RegisterForm() {
  const navigate = useNavigate()
  const { register } = useAuth()

  const [form, setForm] = useState(EMPTY_FORM)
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

    const nextErrors = validate(form)
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    setIsSubmitting(true)
    try {
      // The confirm-password field is only for the browser; the server never needs it
      await register({ name: form.fullName.trim(), email: form.email.trim(), password: form.password })
      navigate('/dashboard', { replace: true })
    } catch (error) {
      // The server calls the field "name"; in this form it is "fullName"
      const { name, ...otherErrors } = error.fieldErrors ?? {}
      const serverErrors = name ? { ...otherErrors, fullName: name } : otherErrors

      setErrors(serverErrors)
      setFormError(Object.keys(serverErrors).length > 0 ? '' : error.message)
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <h2 className="login-title">Create Your Account</h2>
      <p className="login-subtitle">
        Set up access to your portfolio, financial data and investment insights.
      </p>

      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <FormField
          id="fullName"
          label="Full Name"
          icon={User}
          placeholder="Your full name"
          autoComplete="name"
          value={form.fullName}
          onChange={handleChange('fullName')}
          error={errors.fullName}
        />

        <FormField
          id="email"
          label="Email Address"
          type="email"
          icon={Mail}
          placeholder="name@company.com"
          autoComplete="email"
          value={form.email}
          onChange={handleChange('email')}
          error={errors.email}
        />

        <FormField
          id="password"
          label="Password"
          type="password"
          icon={Lock}
          placeholder="Create a password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters, including a letter and a number.`}
          value={form.password}
          onChange={handleChange('password')}
          error={errors.password}
        />

        <FormField
          id="confirmPassword"
          label="Confirm Password"
          type="password"
          icon={Lock}
          placeholder="Re-enter your password"
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={handleChange('confirmPassword')}
          error={errors.confirmPassword}
        />

        <FormError message={formError} />

        <button type="submit" className="primary-button" disabled={isSubmitting} aria-busy={isSubmitting}>
          {isSubmitting ? 'Creating account…' : 'Create Account'}
        </button>
      </form>

      <p className="auth-switch">
        Already have an account?
        <Link className="text-link" to="/login">
          Login
        </Link>
      </p>
    </>
  )
}

export default RegisterForm
