import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { LatLng, PlaceAccessibility } from '../types/accesspath'

type Suggestion = { id: string; name: string }

export function PlacesSearch({ label, selectedName, onClear, onSelect }: {
  label: string
  selectedName?: string
  onClear: () => void
  onSelect: (id: string, name: string, coords: LatLng, accessibility?: PlaceAccessibility) => void
}) {
  const inputId = useId()
  const suggestionsId = `${inputId}-suggestions`
  const [draft, setDraft] = useState('')
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [session, setSession] = useState('')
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

  async function choose(place: Suggestion) {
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
      onSelect(place.id, place.name, data.coords, data.accessibility)
    } catch {
      if (!controller.signal.aborted) setSelectionError('Could not locate that address. Choose another result.')
    } finally {
      if (!controller.signal.aborted) setSelecting(false)
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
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
    <input id={inputId} className="form-control form-control-sm gm-endpoint-select"
      role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? suggestionsId : undefined}
      aria-activedescendant={expanded && suggestions[activeIndex] ? `${suggestionsId}-${activeIndex}` : undefined}
      autoComplete="off" placeholder={label} maxLength={200}
      value={selectedName ?? draft} readOnly={selecting}
      onFocus={(event) => { setFocused(true); if (selectedName) event.target.select() }}
      onBlur={() => setFocused(false)}
      onChange={(event) => {
        if (selectedName) onClear()
        if (!session) setSession(crypto.randomUUID())
        setDraft(event.target.value)
        setFocused(true)
        setActiveIndex(-1)
        setSelectionError('')
      }}
      onKeyDown={handleKeys}
    />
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
