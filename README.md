# AccessPath

AccessPath is a campus walking-route accessibility project. It evaluates walking-route candidates against community-reported obstacles for wheelchair users, blind or low-vision users, and people with limited mobility.

## Contributors

- Cancan

## Current application flow

1. Select an origin, destination, and accessibility profile.
2. Request walking-route candidates from configured routing providers.
3. Match active obstacle reports to candidate paths.
4. Rank candidates deterministically: confirmed impassable reports, unverified impassable reports, difficult sections, then distance.
5. Review ordered warnings and submit or confirm obstacle reports.

A route score reflects reports available to the application. It does not certify that a route is safe or accessible. Unverified reports remain visible in the results.

## Local development

Start the backend in `../accesspath-backend` and the frontend in this directory. The frontend uses `/api/*`; Vite forwards those requests to the backend and attaches the server-side `AI_ANALYZE_TOKEN`. The browser never receives that token.

Set the required provider keys and `MONGODB_URI` in the backend environment. The Google Maps JavaScript API key is returned by the backend configuration endpoint and delivered to the browser; restrict it to the project's allowed web origins and required APIs. Keep the backend token and database credentials server-side. For deployment, route frontend `/api/*` requests to this backend; the Vite proxy is for local development only.

Register or sign in from the app menu before submitting or confirming an obstacle report. Nearby same-category reports are suggestions; verify that they describe the same physical obstacle before merging them.

## Scope for evaluation

The defense focuses on the deterministic route-evaluation workflow and transparent obstacle warnings. The evaluation uses obstacle reports submitted through the app. For controlled evaluation without field deployment, use a labelled set of synthetic user reports and derive challenge/trust values from those reports. Clearly identify synthetic records as simulated, not field-collected. AI-generated report text, GPS/voice navigation, and additional campus coverage should be described as supporting prototype work unless they are separately validated with the advisor and field data.

## OpenStreetMap accessibility layer

Use the **OSM accessibility** map control to load mapped steps, wheelchair access, wheelchair ramps, kerbs, incline and tactile paving near the current campus. Click a purple O marker/line or use the feature selector to inspect tags and open the original OSM feature. Missing information stays Unknown. The layer is separate from AccessPath obstacle reports and does not affect challenge/trust or route ranking.

The backend endpoint `/api/osm?campus=huamak|suvarnabhumi` needs the existing backend authorization token, but no additional provider key. It queries a fixed campus area on demand, caps display at 300 features, caches per campus for 30 minutes and backs off for 60 seconds after errors. An unavailable feed and an empty result are distinct states. Public Overpass availability and campus data coverage are not guaranteed. Display attribution links to OpenStreetMap contributors and the ODbL license.

Choose **Paths, crossings and sidewalks** for the separate /api/osm?campus=huamak&layer=paths dataset (also supports suvarnabhumi). The default layer is access. Each campus and layer has a separate cache and 300-feature cap. Export GeoJSON saves the current result with attribution, extraction time and a truncation flag. Positions use longitude then latitude. Lines show mapped geometry, including road centerlines for sidewalk tags. A representative_point marks a way or relation without usable line geometry. Treat this as a survey reference, not a complete routing graph or verified passability record.

With a route selected, both OSM feeds load automatically by campus. Route preview shows up to three numbered, profile-specific hints near the route. Navigation advances these using local GPS progress. The manual full layer overrides the preview markers for inspection. Hints use sampled vertices within 8 m and can miss features or include parallel paths. The 5% slope and 0.9 m width display filters are experimental. No hint affects scoring or proves a route passable.
