import { useState } from 'react'
import { Eye, EyeOff, CircleAlert } from 'lucide-react'
import './AuthForm.css' // shared form styles (also used outside the login pages, e.g. the investment form)

// One labelled form control with an optional left icon, an error message and a hint.
//   as="input" (default) | "select" | "textarea"
//   type="password" adds a show/hide button.
// Any extra props (min, max, step, rows, maxLength...) are passed straight to the control.
function FormField({
  id,
  label,
  optional = false,
  type = 'text',
  as = 'input',
  options = [],
  icon: Icon,
  value,
  onChange,
  error,
  hint,
  placeholder,
  autoComplete,
  ...controlProps
}) {
  const [showPassword, setShowPassword] = useState(false)

  const isPassword = type === 'password'
  const inputType = isPassword && showPassword ? 'text' : type
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const showHint = Boolean(hint) && !error

  const classNames = [isPassword ? 'has-toggle' : '', error ? 'has-error' : '', Icon ? '' : 'no-icon']
    .filter(Boolean)
    .join(' ')

  const sharedProps = {
    id,
    name: id,
    value,
    onChange,
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? errorId : showHint ? hintId : undefined,
    className: classNames,
    ...controlProps,
  }

  let control
  if (as === 'select') {
    control = (
      <select {...sharedProps}>
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  } else if (as === 'textarea') {
    control = <textarea {...sharedProps} placeholder={placeholder} />
  } else {
    control = <input {...sharedProps} type={inputType} autoComplete={autoComplete} placeholder={placeholder} />
  }

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="field-optional"> (optional)</span>}
      </label>
      <div className="input-wrap">
        {Icon && <Icon className="input-icon" size={18} aria-hidden="true" />}
        {control}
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
