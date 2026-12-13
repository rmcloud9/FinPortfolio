import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Lock, Check } from 'lucide-react'
import FormField from './FormField'
import FormError from './FormError'
import { useAuth } from '../hooks/useAuth'
import { validateEmail, collectErrors } from '../utils/validation'

function LoginForm() {
  const navigate = useNavigate()
  const { login, sessionExpired } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Sent to the backend: ticked = stay logged in after closing the browser
  const [rememberMe, setRememberMe] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('') // problems that belong to the whole form
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleFieldChange = (field, setter) => (event) => {
    setter(event.target.value)
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isSubmitting) return // ignore double clicks while a request is running

    // 1. Quick checks in the browser
    const nextErrors = collectErrors({
      email: validateEmail(email),
      password: password ? '' : 'Enter your password.',
    })
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    // 2. Ask the backend to log us in
    setIsSubmitting(true)
    try {
      await login({ email: email.trim(), password, rememberMe })
      navigate('/dashboard', { replace: true })
    } catch (error) {
      // Field-level messages from the server go under the matching field,
      // everything else (wrong password, server down...) goes in the red box.
      setErrors(error.fieldErrors ?? {})
      setFormError(Object.keys(error.fieldErrors ?? {}).length > 0 ? '' : error.message)
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <h2 className="login-title">Login to Your Account</h2>
      <p className="login-subtitle">
        Access your portfolio, financial data and investment insights.
      </p>

      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <FormField
          id="email"
          label="Email Address"
          type="email"
          icon={Mail}
          placeholder="name@company.com"
          autoComplete="email"
          value={email}
          onChange={handleFieldChange('email', setEmail)}
          error={errors.email}
        />

        <FormField
          id="password"
          label="Password"
          type="password"
          icon={Lock}
          placeholder="Enter your password"
          autoComplete="current-password"
          value={password}
          onChange={handleFieldChange('password', setPassword)}
          error={errors.password}
        />

        <div className="form-options">
          <label className="checkbox">
            <input
              type="checkbox"
              className="checkbox-input"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <span className="checkbox-box" aria-hidden="true">
              <Check size={14} strokeWidth={3} />
            </span>
            <span>Remember me</span>
          </label>

          <Link className="text-link" to="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <FormError message={formError || (sessionExpired ? 'Your session has expired. Please log in again.' : '')} />

        <button type="submit" className="primary-button" disabled={isSubmitting} aria-busy={isSubmitting}>
          {isSubmitting ? 'Logging in…' : 'Login'}
        </button>
      </form>

      <div className="divider" role="separator" aria-label="or">
        <span>OR</span>
      </div>

      <Link className="secondary-button" to="/register">
        Create New Account
      </Link>
    </>
  )
}

export default LoginForm
