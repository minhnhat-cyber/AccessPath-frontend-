import type { Place, PlaceAccessibility } from '../types/accesspath'

const features: [keyof PlaceAccessibility, string][] = [
  ['wheelchairAccessibleEntrance', 'Wheelchair accessible entrance'],
  ['wheelchairAccessibleParking', 'Wheelchair accessible parking'],
  ['wheelchairAccessibleRestroom', 'Wheelchair accessible restroom'],
  ['wheelchairAccessibleSeating', 'Wheelchair accessible seating'],
]

export function PlaceAccessibilityCard({ place }: { place: Place }) {
  const known = features.flatMap(([key, label]) => {
    const available = place.accessibility?.[key]
    return typeof available === 'boolean' ? [{ label, available }] : []
  })
  if (!known.length) return null

  return <details className="ap-destination border-top">
    <summary>Destination accessibility</summary>
    <div className="px-3 pb-3 small">
      <p className="fw-semibold mb-2 text-break">{place.name}</p>
      <dl className="mb-2">
        {known.map(({ label, available }) => (
          <div key={label} className="d-flex justify-content-between align-items-baseline gap-2 mb-1">
            <dt className="fw-normal">{label}</dt>
            <dd className="mb-0 fw-semibold">{available ? 'Yes' : 'No'}</dd>
          </div>
        ))}
      </dl>
      <p className="gm-muted mb-0">
        {place.id.startsWith('google-') && 'Source: Google Maps. '}
        Missing details are unknown. The information applies to the destination.
      </p>
    </div>
  </details>
}
