type Channel = 'destination' | 'navigation'
type Message = { channel: Channel; text: string; speaking?: (active: boolean) => void; ended?: () => void }

const voiceKey = 'accesspath-english-voice'
let preferred = ''
try { preferred = localStorage.getItem(voiceKey) ?? '' } catch { /* Private session */ }

export function englishVoices() {
  const names = ['Daniel', 'Samantha', 'Karen', 'Moira', 'Alex', 'Ava', 'Allison', 'Serena', 'Tessa', 'Microsoft', 'Google']
  const rank = (v: SpeechSynthesisVoice) => names.findIndex(name => v.name.startsWith(name))
  return (window.speechSynthesis?.getVoices() ?? [])
    .filter(v => /^en[-_]/i.test(v.lang) && rank(v) >= 0)
    .sort((a, b) => rank(a) - rank(b))
}

export function selectedVoice(voices = englishVoices()) {
  return voices.find(v => v.voiceURI === preferred) ?? voices.find(v => v.localService)
}

export function chooseVoice(uri: string) {
  preferred = uri
  try { localStorage.setItem(voiceKey, uri) } catch { /* Keep selection for this session */ }
}

let active: Message | undefined
let pending: Message[] = []
let timer: number | undefined

function schedule() {
  if (timer !== undefined) return
  timer = window.setTimeout(() => {
    timer = undefined
    playNext()
  }, 160)
}

function playNext() {
  if (active || timer !== undefined || !pending.length) return
  const synth = window.speechSynthesis
  if (synth.speaking || synth.pending) return schedule()
  const item = pending.shift()!
  active = item
  const line = new SpeechSynthesisUtterance(item.text)
  const voice = selectedVoice()
  if (voice) line.voice = voice
  line.lang = voice?.lang ?? 'en-US'
  line.rate = 1
  line.pitch = 1
  line.onstart = () => { if (active === item) item.speaking?.(true) }
  const finish = (event: SpeechSynthesisEvent) => {
    if (active !== item) return
    active = undefined
    item.speaking?.(false)
    if (event.type === 'end') item.ended?.()
    schedule()
  }
  line.onend = finish
  line.onerror = finish
  synth.speak(line)
}

export function stopSpeech(channel?: Channel) {
  pending = pending.filter(m => channel && m.channel !== channel)
  if (!active || (channel && active.channel !== channel)) return
  const previous = active
  active = undefined
  window.speechSynthesis.cancel()
  previous.speaking?.(false)
  schedule()
}

export function say(item: Message, queue = false) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return
  if (!queue) stopSpeech()
  pending.push(item)
  playNext()
}
