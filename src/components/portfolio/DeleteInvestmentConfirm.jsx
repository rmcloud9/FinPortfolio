import { useState } from 'react'
import FormError from '../FormError'
import { formatCurrency } from '../../utils/formatters'

// The "Are you sure?" step shown inside a Modal before an investment is deleted.
//   investment: what will be deleted   onConfirm(): deletes it (returns a promise)   onCancel(): closes
function DeleteInvestmentConfirm({ investment, onConfirm, onCancel }) {
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState('')

  const handleConfirm = async () => {
    if (isDeleting) return
    setIsDeleting(true)
    setError('')
    try {
      await onConfirm()
    } catch (err) {
      setError(err.message)
      setIsDeleting(false)
    }
  }

  return (
    <>
      <p className="confirm-text">
        Delete <strong>{investment.assetName}</strong> (current value {formatCurrency(investment.currentValue)})?
        This cannot be undone.
      </p>

      <FormError message={error} />

      <div className="dialog-actions">
        <button
          type="button"
          className="dialog-button dialog-button--secondary"
          onClick={onCancel}
          disabled={isDeleting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="dialog-button dialog-button--danger"
          onClick={handleConfirm}
          disabled={isDeleting}
          aria-busy={isDeleting}
        >
          {isDeleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </>
  )
}

export default DeleteInvestmentConfirm
