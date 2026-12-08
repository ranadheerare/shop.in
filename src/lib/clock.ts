import { useSyncExternalStore } from 'react'

// "4 min ago" needs to re-render as time passes without reading a clock during
// render (a React purity violation). One shared 30s tick feeds every subscriber.
const TICK_MS = 30_000
let current = Date.now()
const listeners = new Set<() => void>()
let timer: number | undefined

function tick() {
  current = Date.now()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    current = Date.now()
    timer = window.setInterval(tick, TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer)
      timer = undefined
    }
  }
}

const getSnapshot = () => current

export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
