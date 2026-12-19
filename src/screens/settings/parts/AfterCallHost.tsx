import { useEffect } from 'react'

export function AfterCallHost() {
  useEffect(() => {
    try {
      require('../../../ai/after-call').mount()
    } catch (err) {
      console.error('after-call:', err)
    }
  }, [])
  return null
}
