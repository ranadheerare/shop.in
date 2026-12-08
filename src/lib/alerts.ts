// Sound, vibration and tab-title helpers for incoming orders.
// The chime is generated with WebAudio so there is no audio file to load and
// it works offline; a tap anywhere unlocks it on iOS.

let audio: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audio) {
    const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    audio = new Ctor()
  }
  return audio
}

/** Browsers only allow sound after a gesture — call this on the first tap. */
export function unlockAudio() {
  const context = audioContext()
  if (context && context.state === 'suspended') void context.resume()
}

/** Two short rising notes: pleasant, loud enough across a shop counter. */
export function playNewOrderChime() {
  const context = audioContext()
  if (!context) return
  if (context.state === 'suspended') void context.resume()

  const start = context.currentTime
  const notes = [880, 1174.66]

  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const at = start + index * 0.2

    oscillator.type = 'sine'
    oscillator.frequency.value = frequency

    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.2)
  })
}

export function vibrateNewOrder() {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate([120, 60, 120])
  }
}

/** Shows "(2) New orders · Shop name" in the browser tab. */
export function setOrderTitle(newCount: number, shopName: string) {
  if (typeof document === 'undefined') return
  if (newCount > 0) {
    document.title = `(${newCount}) New order${newCount === 1 ? '' : 's'} · ${shopName}`
  } else {
    document.title = shopName
  }
}
