import { useState } from 'react'
import { Link } from 'react-router-dom'
import { User, Mail, Lock, Check } from 'lucide-react'
import FormField from './FormField'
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
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [isCreated, setIsCreated] = useState(false)

  const handleChange = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    const nextErrors = validate(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    // Frontend demo only: no account is created and nothing is stored.
    setForm(EMPTY_FORM)
    setIsCreated(true)
  }

  if (isCreated) {
    return (
      <div className="success-panel" role="status">
        <span className="success-icon">
          <Check size={22} strokeWidth={2.5} aria-hidden="true" />
        </span>
        <h2 className="login-title">Account created (demo)</h2>
        <p className="login-subtitle">
          This is a frontend demo, so no account was actually created and no details were
          saved. Real account creation will be added once backend authentication is built.
        </p>
        <Link className="primary-button" to="/login">
          Back to Login
        </Link>
      </div>
    )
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

        <button type="submit" className="primary-button">
          Create Account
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
