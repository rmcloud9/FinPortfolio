import { CircleAlert } from 'lucide-react'

// A red message box for problems that belong to the whole form
// (wrong password, server unreachable...), not to one field.
function FormError({ message }) {
  if (!message) return null

  return (
    <div className="form-error" role="alert">
      <CircleAlert size={18} aria-hidden="true" />
      <p>{message}</p>
    </div>
  )
}

export default FormError
