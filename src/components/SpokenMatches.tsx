import { useEffect, useEffectEvent, useState } from 'react'
import { recognize } from '../engine/recognition'
import { say, stopSpeech } from '../engine/speech'

type Match = { name: string; id: string }
const numbers = ['one first 1st', 'two second 2nd', 'three third 3rd', 'four fourth 4th', 'five fifth 5th']
const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

export function SpokenMatches({ places, onSelect, onCancel }: {
  places: Match[]
  onSelect: (place: Match) => void
  onCancel: () => void
}) {
  const [status, setStatus] = useState('')
  const select = useEffectEvent(onSelect)
  const cancel = useEffectEvent(onCancel)
  useEffect(() => {
    let timer: number
    let stop = () => {}
    let retries = 0
    const list = places.map((p, i) => (i + 1) + '. ' + p.name).join('. ')
    function read(text: string) {
      setStatus('Reading matches…')
      say({ channel: 'destination', text, ended: () => {
        timer = window.setTimeout(() => {
          stop = recognize(() => setStatus('Listening… Say a number, name, repeat or cancel.'), answer,
            message => {
              setStatus(message)
              say({ channel: 'destination', text: message })
            })
        }, 300)
      } })
    }
    function answer(text: string) {
      const word = clean(text).replace(/^(?:number|option|the) /, '').replace(/ (?:one|please)$/, '')
      if (word === 'cancel' || word === 'stop') return cancel()
      if (word === 'repeat') return read(list)
      const index = /^\d+$/.test(word) ? Number(word) - 1 : numbers.findIndex(n => n.split(' ').includes(word))
      if (places[index]) return select(places[index])
      const matches = places.filter(p => word.length >= 3 && (' ' + clean(p.name) + ' ').includes(' ' + word + ' '))
      if (matches.length === 1) return select(matches[0])
      if (++retries <= 2) return read('Please say a number from one to ' + places.length + ', or repeat.')
      cancel()
    }
    // Defer until the mounted search is still active, including in Strict Mode.
    timer = window.setTimeout(() => {
      if (places.length === 1) select(places[0])
      else read(list + '. Say a number or name.')
    }, 0)
    return () => { window.clearTimeout(timer); stop(); stopSpeech('destination') }
  }, [places])
  return <span role="status" className="visually-hidden">{status}</span>
}
