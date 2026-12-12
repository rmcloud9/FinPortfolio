import { useCallback, useEffect, useState } from 'react'
import {
  fetchInvestments,
  createInvestment,
  updateInvestmentById,
  deleteInvestmentById,
} from '../services/investmentService'

// Same order the backend uses: newest investment date first
const sortInvestments = (list) =>
  [...list].sort(
    (a, b) =>
      b.investmentDate.localeCompare(a.investmentDate) || b.createdAt.localeCompare(a.createdAt)
  )

// Loads the logged-in user's investments and offers add / update / remove.
// The add/update/remove functions throw an ApiError on failure so the form can show the message.
export function useInvestments() {
  const [investments, setInvestments] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    setIsLoading(true)
    setLoadError('')
    try {
      const data = await fetchInvestments()
      setInvestments(sortInvestments(data.investments))
    } catch (error) {
      setLoadError(error.message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const addInvestment = async (payload) => {
    const data = await createInvestment(payload)
    setInvestments((current) => sortInvestments([data.investment, ...current]))
  }

  const updateInvestment = async (id, payload) => {
    const data = await updateInvestmentById(id, payload)
    setInvestments((current) =>
      sortInvestments(current.map((item) => (item.id === id ? data.investment : item)))
    )
  }

  const removeInvestment = async (id) => {
    await deleteInvestmentById(id)
    setInvestments((current) => current.filter((item) => item.id !== id))
  }

  return { investments, isLoading, loadError, reload: load, addInvestment, updateInvestment, removeInvestment }
}
