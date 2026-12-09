import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, Info, ArrowLeft } from 'lucide-react'
import FormField from './FormField'
import { validateEmail } from '../utils/validation'

function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [showDemoMessage, setShowDemoMessage] = useState(false)

  const handleChange = (event) => {
    setEmail(event.target.value)
    setError('')
    setShowDemoMessage(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    const message = validateEmail(email)
    setError(message)
    setShowDemoMessage(!message)
  }

  return (
    <>
      <h2 className="login-title">Reset Your Password</h2>
      <p className="login-subtitle">
        Enter the email address linked to your account and we will help you reset your password.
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
          onChange={handleChange}
          error={error}
        />

        {showDemoMessage && (
          <div className="demo-message" role="status">
            <Info size={18} aria-hidden="true" />
            <p>
              Demo only. Password reset will be available once backend authentication is
              implemented. No email was sent.
            </p>
          </div>
        )}

        <button type="submit" className="primary-button">
          Send Reset Link
        </button>
      </form>

      <p className="auth-switch">
        <Link className="text-link back-link" to="/login">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Login
        </Link>
      </p>
    </>
  )
}

export default ForgotPasswordForm
