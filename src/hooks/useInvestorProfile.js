import { useCallback, useEffect, useState } from 'react'
import { fetchInvestorProfile, saveInvestorProfileRequest } from '../services/investorProfileService'

// Loads the logged-in user's investor profile and offers a save function.
// `profile` is null while loading and also when the user has not created a profile yet:
// use `isLoading` to tell the two situations apart.
export function useInvestorProfile() {
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    setIsLoading(true)
    setLoadError('')
    try {
      const data = await fetchInvestorProfile()
      setProfile(data.profile)
    } catch (error) {
      setLoadError(error.message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Throws an ApiError on failure so the form can show the message
  const saveProfile = async (payload) => {
    const data = await saveInvestorProfileRequest(payload)
    setProfile(data.profile)
    return data.profile
  }

  return { profile, isLoading, loadError, reload: load, saveProfile }
}
