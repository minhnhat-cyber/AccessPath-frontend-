import type { Place, PlaceAccessibility } from '../types/accesspath'

const features: [keyof PlaceAccessibility, string][] = [
  ['wheelchairAccessibleEntrance', 'Wheelchair accessible entrance'],
  ['wheelchairAccessibleParking', 'Wheelchair accessible parking'],
  ['wheelchairAccessibleRestroom', 'Wheelchair accessible restroom'],
  ['wheelchairAccessibleSeating', 'Wheelchair accessible seating'],
]

export function PlaceAccessibilityCard({ place }: { place: Place }) {
  return <section className="px-3 py-2 border-bottom small" aria-label="Destination accessibility">
    <h3 className="fs-6 mb-1">Destination accessibility</h3>
    <p className="mb-2 text-break">{place.name}</p>
    <dl className="mb-2">
      {features.map(([key, label]) => {
        const value = place.accessibility?.[key]
        return <div key={key} className="d-flex justify-content-between gap-2 mb-1">
          <dt className="fw-normal">{label}</dt>
          <dd className="mb-0 text-end flex-shrink-0">
            {value === true ? 'Yes' : value === false ? 'No' : 'Unknown'}
          </dd>
        </div>
      })}
    </dl>
    <p className="gm-muted mb-0">
      {place.id.startsWith('google-') ? 'Source: Google Maps. ' : ''}
      Unknown means no information is available. These details describe the destination;
      they do not confirm accessibility along the route.
    </p>
  </section>
}
