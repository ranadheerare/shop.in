import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { ToastTone } from '../lib/toast'
import { ToastContext } from '../lib/toast'

type Toast = { id: number; message: string; tone: ToastTone }

const LIFETIME_MS = 2600

/** Short, screen-reader-announced confirmations. Errors stay a little longer. */
export function ToastHost({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const show = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((current) => {
      // A quick run of "added" messages replaces itself instead of stacking.
      const last = current[current.length - 1]
      if (tone === 'success' && last?.tone === 'success') {
        return [...current.slice(0, -1), { id, message, tone }]
      }
      return [...current.slice(-2), { id, message, tone }]
    })
    window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.id !== id)),
      tone === 'error' ? LIFETIME_MS * 2 : LIFETIME_MS,
    )
  }, [])

  const value = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Top of the screen: out of the way of the buttons at the bottom of a
          page (the cart bar, Place order, the bottom nav). */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-none max-w-sm rounded-xl px-4 py-2 text-sm font-semibold shadow-lg ${
              toast.tone === 'error' ? 'bg-red-600 text-white' : 'bg-stone-900 text-white'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
