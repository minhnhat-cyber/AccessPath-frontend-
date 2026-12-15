type Listener = {
  lang: string
  start(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onstart: () => void
  onerror: (event: { error: string }) => void
  onend: () => void
}
type Recognition = new () => Listener
const browser = window as Window & { SpeechRecognition?: Recognition; webkitSpeechRecognition?: Recognition }
export const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition

const messages: Record<string, string> = {
  'not-allowed': 'Microphone access blocked. Check site permissions and system microphone settings.',
  'service-not-allowed': 'Speech recognition is blocked by this browser. Try Chrome or use Directions.',
  'audio-capture': 'No microphone input available. Check your input device.',
  'network': 'Speech service unreachable. Check your connection or use Directions.',
  'no-speech': 'No speech detected. Try again.',
  'language-not-supported': 'English recognition is unavailable. Try another browser or use Directions.',
  'aborted': 'Listening stopped. Try again or use Directions.',
  'timeout': 'Listening timed out. Try again or use Directions.',
  'no-match': 'No words recognized. Try again or use Directions.',
}

export function recognize(started: () => void, result: (text: string) => void, error: (message: string) => void) {
  let active = true
  let mic: Listener | undefined
  let timer: number | undefined
  function finish() {
    if (!active) return false
    active = false
    window.clearTimeout(timer)
    return true
  }
  function fail(code: string) {
    if (!finish()) return
    if (code === 'timeout') mic?.abort()
    error(messages[code] ?? 'Voice input could not start. Try again or use Directions.')
  }
  try {
    if (!Engine) throw new Error()
    mic = new Engine()
    mic.lang = 'en-US'
    mic.onstart = () => { if (active) started() }
    mic.onresult = e => {
      const text = e.results[0]?.[0]?.transcript?.trim()
      if (!text) return fail('no-match')
      if (finish()) result(text)
    }
    mic.onerror = e => fail(e.error)
    mic.onend = () => fail('no-match')
    timer = window.setTimeout(() => fail('timeout'), 20000)
    mic.start()
  } catch (e) {
    fail(e instanceof DOMException && e.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed')
  }
  return () => { if (finish()) mic?.abort() }
}
