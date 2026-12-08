import { useEffect, useState } from 'react'

export type WakeLockState = 'pending' | 'active' | 'unavailable' | 'denied'

/**
 * Stops the phone sleeping while the owner console is open, so the new-order
 * chime keeps working on a phone left on the counter. Browsers drop the lock
 * whenever the page is hidden; it is re-acquired as soon as it comes back.
 */
export function useWakeLock(): WakeLockState {
  const [state, setState] = useState<WakeLockState>('pending')

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      setState('unavailable')
      return
    }

    let sentinel: WakeLockSentinel | null = null
    let disposed = false

    const acquire = async () => {
      if (document.visibilityState !== 'visible' || sentinel) return
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (disposed) {
          void lock.release()
          return
        }
        sentinel = lock
        setState('active')
        lock.addEventListener('release', () => {
          sentinel = null
          if (!disposed) setState('pending')
        })
      } catch {
        if (!disposed) setState('denied')
      }
    }

    void acquire()

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void acquire()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      void sentinel?.release().catch(() => {})
      sentinel = null
    }
  }, [])

  return state
}
