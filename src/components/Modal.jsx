import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import './Modal.css'

// A pop-up window built on the browser's native <dialog> element, which gives us for free:
// keyboard focus kept inside, the Escape key to close, and a dimmed backdrop.
// Its children are only rendered while it is open, so a form inside always starts fresh.
function Modal({ isOpen, onClose, title, children }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  // Keep the real <dialog> in step with the isOpen prop
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isOpen && !dialog.open) dialog.showModal()
    if (!isOpen && dialog.open) dialog.close()
  }, [isOpen])

  return (
    <dialog ref={dialogRef} className="modal" aria-labelledby={titleId} onClose={onClose}>
      {isOpen && (
        <div className="modal-content">
          <header className="modal-header">
            <h2 className="modal-title" id={titleId}>
              {title}
            </h2>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  )
}

export default Modal
