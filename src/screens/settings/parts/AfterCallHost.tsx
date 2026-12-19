// Mounted once over every screen when an identity is here: it wires what
// this phone prepares by itself after a call (src/ai/after-call.ts: your minutes, the suggestions,
// the chapters), which follows the call you're in and the rooms' calls. It draws nothing.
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
