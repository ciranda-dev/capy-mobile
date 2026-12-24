import { useEffect } from 'react'

export function AfterCallHost() {
  useEffect(() => {
    try {
      require('../../../ai/after-call').mount()
    } catch (err) {
      console.error('after-call:', err)
    }
    try {
      require('../../../ai/pictures').wire()
    } catch (err) {
      console.error('pictures:', err)
    }
  }, [])
  return null
}
