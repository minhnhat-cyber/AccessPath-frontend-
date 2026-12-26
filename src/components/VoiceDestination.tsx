import { chooseVoice, englishVoices, selectedVoice, say, stopSpeech } from '../engine/speech'
import { useEffect, useRef, useState } from 'react'
import MicIcon from '@mui/icons-material/Mic'

import { Engine, recognize } from '../engine/recognition'

export function VoiceDestination({ onVoiceDestination }: { onVoiceDestination: (query: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<() => void>(() => {})
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const [voices, setVoices] = useState(englishVoices)
  useEffect(() => {
    const refresh = () => setVoices(englishVoices())
    window.speechSynthesis?.addEventListener('voiceschanged', refresh)
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', refresh)
  }, [])

  function stop() {
    cancel.current()
    stopSpeech('destination')
  }

  useEffect(() => () => stop(), [])

  function announce(text: string) {
    setStatus(text)
    say({ channel: 'destination', text })
  }

  function submit(value: string) {
    const name = value.trim().replace(/^(?:take me to\b|i want to go to\b|navigate to\b)\s*/i, '').replace(/[.!?]+$/, '').trim()
    setBusy(false)
    if (name.length < 3) return announce('Please give a longer place name.')
    onVoiceDestination(name)
  }

  function listen() {
    if (!Engine) return
    stop()
    setBusy(true)
    setStatus('Starting microphone… Allow access if prompted.')
    cancel.current = recognize(
      () => setStatus('Listening… Say your destination in English.'),
      submit,
      message => { setBusy(false); announce(message) },
    )
  }

  return <>
    <button type="button" className="gm-icon-btn" aria-label="Voice destination"
      onClick={() => { setVoices(englishVoices()); dialog.current?.showModal() }}><MicIcon /></button>
    <dialog ref={dialog} className="ap-voice" aria-labelledby="voice-heading"
      onClose={() => { stop(); setBusy(false); setStatus('') }}>
      <h2 id="voice-heading" className="h5">{'Voice destination'}</h2>
      <p>Say “Take me to the library”. One match fills the destination. For several matches, listen and say a number or name.
        Your browser may process audio online.</p>
      {window.speechSynthesis && <div className="d-flex gap-2 mb-3">
        <select aria-label="Navigation voice" className="form-select" style={{ minWidth: 0 }}
          value={selectedVoice(voices)?.voiceURI ?? ''} disabled={busy}
          onChange={e => {
            stopSpeech('destination')
            chooseVoice(e.target.value)
            setVoices(englishVoices())
          }}>
          {!selectedVoice(voices) && <option value="">Browser default</option>}
          {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>
            {v.name} · {v.lang}{v.localService ? '' : ' (online)'}
          </option>)}
        </select>
        <button type="button" className="btn btn-outline-secondary text-nowrap" disabled={busy}
          onClick={() => announce('This is a voice test. Walk straight for thirty meters, then turn left.')}>
          Test voice
        </button>
      </div>}
      {Engine ? <button type="button" className="btn btn-primary w-100" disabled={busy} onClick={listen}>
        {'Speak destination'}</button> :
        <p>{'Voice input unavailable. Use Directions to type.'}</p>}
      <p role="status" className="mt-2">{status}</p>
      <button type="button" className="btn btn-secondary" onClick={() => { stop(); dialog.current?.close() }}>
        {'Cancel'}</button>
    </dialog>
  </>
}
