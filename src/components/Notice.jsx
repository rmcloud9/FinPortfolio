import { useEffect, useRef } from 'react'
import { CircleCheck, X } from 'lucide-react'
import './Notice.css'

// A green "it worked" message ("Investment added.") that closes itself after a few seconds.
// Pass message='' to hide it.
function Notice({ message, onDismiss, autoDismissMs = 6000 }) {
  // Keep the latest onDismiss in a ref so the timer is not restarted every time the page re-renders
  const dismissRef = useRef(onDismiss)
  useEffect(() => {
    dismissRef.current = onDismiss
  })

  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(() => dismissRef.current(), autoDismissMs)
    return () => clearTimeout(timer)
  }, [message, autoDismissMs])

  if (!message) return null

  return (
    <div className="notice" role="status">
      <CircleCheck size={18} aria-hidden="true" />
      <p>{message}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss message">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

export default Notice
