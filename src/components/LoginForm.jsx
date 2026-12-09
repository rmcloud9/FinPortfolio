import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Lock, Check } from 'lucide-react'
import FormField from './FormField'
import { validateEmail, collectErrors } from '../utils/validation'

function LoginForm() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Kept in component state only. Nothing is written to any browser storage.
  const [rememberMe, setRememberMe] = useState(false)
  const [errors, setErrors] = useState({})

  const handleFieldChange = (field, setter) => (event) => {
    setter(event.target.value)
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    const nextErrors = collectErrors({
      email: validateEmail(email),
      password: password ? '' : 'Enter your password.',
    })
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) return

    // Frontend demo only: nothing is sent or stored, we simply move to the dashboard.
    navigate('/dashboard')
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

        <button type="submit" className="primary-button">
          Login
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
