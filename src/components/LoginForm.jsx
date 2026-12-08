import { useState } from 'react'
import { Mail, Lock, Eye, EyeOff, Check, CircleAlert, Info } from 'lucide-react'
import Logo from './Logo'
import './LoginForm.css'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function validate({ email, password }) {
  const errors = {}

  if (!email.trim()) {
    errors.email = 'Enter your email address.'
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address, for example name@company.com.'
  }

  if (!password) {
    errors.password = 'Enter your password.'
  }

  return errors
}

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p className="field-error" id={id} role="alert">
      <CircleAlert size={14} aria-hidden="true" />
      <span>{message}</span>
    </p>
  )
}

function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Kept in component state only. Nothing is written to any browser storage.
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [showDemoMessage, setShowDemoMessage] = useState(false)

  const handleFieldChange = (field, setter) => (event) => {
    setter(event.target.value)
    setErrors((current) => ({ ...current, [field]: undefined }))
    setShowDemoMessage(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    const nextErrors = validate({ email, password })
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      setShowDemoMessage(false)
      return
    }

    // Frontend demo only: no request is sent and nobody is signed in.
    setShowDemoMessage(true)
    setPassword('')
    setShowPassword(false)
  }

  const placeholderLink = (event) => event.preventDefault()

  return (
    <section className="login-section">
      <div className="login-card">
        <div className="login-logo">
          <Logo variant="dark" />
        </div>

        <h2 className="login-title">Login to Your Account</h2>
        <p className="login-subtitle">
          Access your portfolio, financial data and investment insights.
        </p>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="email">Email Address</label>
            <div className="input-wrap">
              <Mail className="input-icon" size={18} aria-hidden="true" />
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={handleFieldChange('email', setEmail)}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className={errors.email ? 'has-error' : ''}
              />
            </div>
            <FieldError id="email-error" message={errors.email} />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="input-wrap">
              <Lock className="input-icon" size={18} aria-hidden="true" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={handleFieldChange('password', setPassword)}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className={`has-toggle ${errors.password ? 'has-error' : ''}`}
              />
              <button
                type="button"
                className="visibility-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            <FieldError id="password-error" message={errors.password} />
          </div>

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

            <a className="text-link" href="#forgot-password" onClick={placeholderLink}>
              Forgot password?
            </a>
          </div>

          {showDemoMessage && (
            <div className="demo-message" role="status">
              <Info size={18} aria-hidden="true" />
              <p>
                Demo only. Your details are in a valid format, but no sign-in was attempted
                and nothing was sent or saved.
              </p>
            </div>
          )}

          <button type="submit" className="primary-button">
            Login
          </button>
        </form>

        <div className="divider" role="separator" aria-label="or">
          <span>OR</span>
        </div>

        <a className="secondary-button" href="#create-account" onClick={placeholderLink}>
          Create New Account
        </a>
      </div>

      <p className="login-footer">© 2026 FinPortfolio</p>
    </section>
  )
}

export default LoginForm
