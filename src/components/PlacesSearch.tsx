import { SpokenMatches } from './SpokenMatches'
import { say, stopSpeech } from '../engine/speech'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { LatLng, PlaceAccessibility } from '../types/accesspath'

type Suggestion = { id: string; name: string }

export function PlacesSearch({ initialQuery = '', label, selectedName, onClear, onSelect }: {
  initialQuery?: string
  label: string
  selectedName?: string
  onClear: () => void
  onSelect: (id: string, name: string, coords: LatLng, accessibility?: PlaceAccessibility) => void
}) {
  const [byVoice, setByVoice] = useState(Boolean(initialQuery && !selectedName))
  const [voiceSession] = useState(Boolean(initialQuery))
  useEffect(() => () => { if (voiceSession) stopSpeech('destination') }, [voiceSession])
  const inputId = useId()
  const suggestionsId = `${inputId}-suggestions`
  const [draft, setDraft] = useState(initialQuery)
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [session, setSession] = useState(() => initialQuery ? crypto.randomUUID() : '')
  const [result, setResult] = useState<{ query: string; session: string; places: Suggestion[]; error: string }>()
  const [selecting, setSelecting] = useState(false)
  const [selectionError, setSelectionError] = useState('')
  const selection = useRef<AbortController | null>(null)
  const query = draft.trim()
  const queryActive = focused && !selectedName && query.length >= 3 && Boolean(session) && !selecting
  const current = result?.query === query && result.session === session ? result : undefined
  const suggestions = queryActive ? current?.places ?? [] : []
  const expanded = suggestions.length > 0

  useEffect(() => {
    if (!queryActive) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/places', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'suggest', query, session }), signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        const { places } = await response.json() as { places: Suggestion[] }
        if (!controller.signal.aborted) setResult({ query, session, places, error: '' })
      } catch {
        if (!controller.signal.aborted) setResult({ query, session, places: [], error: 'Google address search is unavailable.' })
      }
    }, 300)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, queryActive, session])

  useEffect(() => () => selection.current?.abort(), [])

  useEffect(() => {
    if (byVoice && queryActive && current && !current.places.length)
      say({ channel: 'destination', text: current.error || 'No matching addresses in Thailand.' })
  }, [byVoice, queryActive, current])

  async function choose(place: Suggestion, spoken = false) {
    setByVoice(false)
    selection.current?.abort()
    const controller = new AbortController()
    selection.current = controller
    setSelecting(true)
    setSelectionError('')
    try {
      const response = await fetch('/api/places', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select', id: place.id, session }), signal: controller.signal,
      })
      const data = await response.json() as { coords?: LatLng; accessibility?: PlaceAccessibility }
      if (!response.ok || !data.coords) throw new Error()
      if (controller.signal.aborted) return
      setDraft('')
      setSession('')
      setFocused(false)
      if (spoken) say({ channel: 'destination', text: place.name })
      onSelect(place.id, place.name, data.coords, data.accessibility)
    } catch {
      if (!controller.signal.aborted) {
        const text = 'Could not locate that address. Choose another result.'
        setSelectionError(text)
        if (spoken) say({ channel: 'destination', text })
      }
    } finally {
      if (!controller.signal.aborted) setSelecting(false)
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (['Escape', 'ArrowUp', 'ArrowDown'].includes(event.key)) setByVoice(false)
    if (event.key === 'Escape') {
      setFocused(false)
      setActiveIndex(-1)
    } else if (expanded && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => index === -1 && direction < 0
        ? suggestions.length - 1
        : (index + direction + suggestions.length) % suggestions.length)
    } else if (expanded && event.key === 'Enter') {
      event.preventDefault()
      const selected = suggestions[activeIndex] ?? suggestions[0]
      if (selected) void choose(selected)
    }
  }

  return <div className="gm-place-field">
    <label className="visually-hidden" htmlFor={inputId}>{label}</label>
    <input autoFocus={Boolean(initialQuery && !selectedName)} id={inputId} className="form-control form-control-sm gm-endpoint-select"
      role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? suggestionsId : undefined}
      aria-activedescendant={expanded && suggestions[activeIndex] ? `${suggestionsId}-${activeIndex}` : undefined}
      autoComplete="off" placeholder={label} maxLength={200}
      value={selectedName ?? draft} readOnly={selecting}
      onFocus={(event) => { setFocused(true); if (selectedName) event.target.select() }}
      onBlur={() => { setByVoice(false); setFocused(false) }}
      onChange={(event) => {
        setByVoice(false)
        if (selectedName) onClear()
        if (!session) setSession(crypto.randomUUID())
        setDraft(event.target.value)
        setFocused(true)
        setActiveIndex(-1)
        setSelectionError('')
      }}
      onKeyDown={handleKeys}
    />
    {byVoice && expanded && <SpokenMatches places={suggestions} onSelect={p => void choose(p, true)}
      onCancel={() => { setByVoice(false); setFocused(false) }} />}
    {expanded && <ul className="list-group gm-place-results mt-1" id={suggestionsId} role="listbox" aria-label={label}>
      {suggestions.map((place, index) => <li className={`list-group-item list-group-item-action small ${index === activeIndex ? 'active' : ''}`}
        key={place.id} id={`${suggestionsId}-${index}`} role="option" aria-selected={index === activeIndex}
        onPointerDown={(event) => event.preventDefault()} onClick={() => void choose(place)}>
        {place.name}
      </li>)}
    </ul>}
    {(selectionError || (queryActive && current?.error)) && <p className="small mt-1 mb-0" role="status">{selectionError || current?.error}</p>}
    {queryActive && current && !current.error && !suggestions.length && <p className="small mt-1 mb-0" role="status">No matching addresses in Thailand.</p>}
  </div>
}
