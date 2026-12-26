import { say, stopSpeech } from '../engine/speech'
import { useCallback, useEffect, useState } from 'react'

export function useVoiceGuidance() {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window

  const [enabled, setEnabled] = useState(supported)
  const [speaking, setSpeaking] = useState(false)
  const [lastSpoken, setLastSpoken] = useState('')

  const stop = useCallback(() => {
    if (!supported) return
    stopSpeech('navigation')
    setSpeaking(false)
  }, [supported])

  const speak = useCallback(
    (text: string, force = false, queue = false) => {
      if (!supported || (!enabled && !force) || !text.trim()) return
      setLastSpoken(text)
      say({ channel: 'navigation', text, speaking: setSpeaking }, queue)
    },
    [enabled, supported]
  )

  const toggle = useCallback(() => {
    if (enabled) stop()
    setEnabled(!enabled)
  }, [enabled, stop])

  useEffect(() => {
    return () => {
      if (supported) stopSpeech('navigation')
    }
  }, [supported])

  return { supported, enabled, speaking, lastSpoken, speak, stop, toggle }
}
