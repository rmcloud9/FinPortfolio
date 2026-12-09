import { useState } from 'react'
import { Eye, EyeOff, CircleAlert } from 'lucide-react'

// One labelled input with a left icon, an error message and an optional hint.
// When type="password" it also gets its own show/hide button.
function FormField({
  id,
  label,
  type = 'text',
  icon: Icon,
  value,
  onChange,
  error,
  hint,
  placeholder,
  autoComplete,
}) {
  const [showPassword, setShowPassword] = useState(false)

  const isPassword = type === 'password'
  const inputType = isPassword && showPassword ? 'text' : type
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const showHint = Boolean(hint) && !error

  const classNames = [isPassword ? 'has-toggle' : '', error ? 'has-error' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <Icon className="input-icon" size={18} aria-hidden="true" />
        <input
          id={id}
          name={id}
          type={inputType}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : showHint ? hintId : undefined}
          className={classNames}
        />
        {isPassword && (
          <button
            type="button"
            className="visibility-toggle"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
          >
            {showPassword ? (
              <EyeOff size={18} aria-hidden="true" />
            ) : (
              <Eye size={18} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {error && (
        <p className="field-error" id={errorId} role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {showHint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  )
}

export default FormField
