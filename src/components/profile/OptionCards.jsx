import { CircleAlert } from 'lucide-react'
import '../AuthForm.css' // shared form styles (the .field-error message)
import './OptionCards.css'

// A group of radio buttons drawn as selectable cards: the user picks exactly one.
//   name      : the radio group's name        value / onChange(value) : the selected option
//   legend    : the question or heading for screen readers (and for the page when hideLegend is false)
//   options   : [{ value, title, description? }]
//   variant   : 'cards' (a responsive grid) or 'list' (one option per line)
function OptionCards({ name, legend, hideLegend = false, options, value, onChange, error, variant = 'cards' }) {
  return (
    <fieldset className="option-group">
      <legend className={hideLegend ? 'sr-only' : 'option-legend'}>{legend}</legend>

      <div className={`option-grid option-grid--${variant}`}>
        {options.map((option) => (
          <label className="option" key={option.value}>
            {/* The real radio button is visually hidden but still works with the keyboard */}
            <input
              type="radio"
              className="option-input"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span className="option-body">
              <span className="option-mark" aria-hidden="true" />
              <span className="option-text">
                <span className="option-title">{option.title}</span>
                {option.description && <span className="option-description">{option.description}</span>}
              </span>
            </span>
          </label>
        ))}
      </div>

      {error && (
        <p className="field-error" role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  )
}

export default OptionCards
