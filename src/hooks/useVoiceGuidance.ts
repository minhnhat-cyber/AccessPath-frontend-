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
    window.speechSynthesis.cancel()
    setSpeaking(false)
  }, [supported])

  const speak = useCallback(
    (text: string, force = false) => {
      if (!supported || (!enabled && !force) || !text.trim()) return
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'en-US'
      utterance.rate = 0.96
      utterance.onstart = () => setSpeaking(true)
      utterance.onend = () => setSpeaking(false)
      utterance.onerror = () => setSpeaking(false)
      setLastSpoken(text)
      window.speechSynthesis.speak(utterance)
    },
    [enabled, supported]
  )

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      if (prev && supported) {
        window.speechSynthesis.cancel()
        setSpeaking(false)
      }
      return !prev
    })
  }, [supported])

  useEffect(() => {
    return () => {
      if (supported) window.speechSynthesis.cancel()
    }
  }, [supported])

  return { supported, enabled, speaking, lastSpoken, speak, stop, toggle }
}
