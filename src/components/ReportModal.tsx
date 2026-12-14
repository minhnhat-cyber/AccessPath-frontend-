import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded'
import AddLocationAltRoundedIcon from '@mui/icons-material/AddLocationAltRounded'
import AddAPhotoRoundedIcon from '@mui/icons-material/AddAPhotoRounded'
import MergeTypeRoundedIcon from '@mui/icons-material/MergeTypeRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import { CAMPUSES, NEEDS_PROFILES, OBSTACLE_CATEGORIES, OBSTACLE_TAGS, PATH_CONTEXTS } from '../data/campuses'
import { requestAiDraft } from '../engine/aiDraft'
import {
  findDuplicateObstacle,
  generateAiDraftDescription,
  IMPACT_LABELS,
  PATH_CONTEXT_LABELS,
  TAG_LABELS,
} from '../engine/routeEvaluator'
import type {
  CampusId,
  ImpactLevel,
  LatLng,
  NeedsGroupId,
  NewObstacleSubmission,
  Obstacle,
  ObstacleCategory,
  ObstacleDuration,
  ObstacleTag,
  PathContext,
} from '../types/accesspath'
import { ProfileIcon } from './SearchOverlay'

interface ReportModalProps {
  open: boolean
  campus: CampusId
  needsGroup: NeedsGroupId
  initialCoords: LatLng
  initialLocationName: string
  existingObstacles: Obstacle[]
  onStartPickOnMap: () => void
  onClose: () => void
  onSubmitNew: (submission: NewObstacleSubmission) => void
  onMergeDuplicate: (target: Obstacle, submission: NewObstacleSubmission) => void
}

const DEFAULT_IMPACTS_BY_TYPE: Record<ObstacleCategory, Record<NeedsGroupId, ImpactLevel>> = {
  'Stairs without ramp': { wheelchair: 'impassable', vision: 'difficult', mobility: 'impassable' },
  'Missing curb ramp': { wheelchair: 'impassable', vision: 'passable', mobility: 'difficult' },
  'Blocked tactile paving': { wheelchair: 'difficult', vision: 'impassable', mobility: 'passable' },
  'Crossing without audible signal': { wheelchair: 'passable', vision: 'difficult', mobility: 'passable' },
  'Uneven or broken sidewalk': { wheelchair: 'difficult', vision: 'difficult', mobility: 'difficult' },
  'Sidewalk obstruction / vendor': { wheelchair: 'impassable', vision: 'difficult', mobility: 'difficult' },
  'Construction / roadwork': { wheelchair: 'impassable', vision: 'impassable', mobility: 'difficult' },
  Other: { wheelchair: 'difficult', vision: 'difficult', mobility: 'difficult' },
}

const REPORTING_GUIDANCE_BY_TYPE: Record<ObstacleCategory, string> = {
  'Stairs without ramp': 'Note the number or approximate height of the steps and whether a usable step-free entrance or ramp is nearby.',
  'Missing curb ramp': 'Identify the crossing corner and whether a wheelchair user can get from the sidewalk to the road without a curb ramp.',
  'Blocked tactile paving': 'Say whether the tactile paving is missing, damaged, or blocked, and what is blocking it if known.',
  'Crossing without audible signal': 'Name the crossing and report whether its audible signal is absent or not working.',
  'Uneven or broken sidewalk': 'Describe the broken or uneven surface and whether enough clear space remains to pass.',
  'Sidewalk obstruction / vendor': 'Describe what blocks the sidewalk and the remaining clear width if you can estimate it.',
  'Construction / roadwork': 'Describe the closure or barrier and whether a usable pedestrian detour is available.',
  Other: 'Describe the barrier and its exact position so another person can identify it.',
}

export function ReportModal({
  open,
  campus,
  needsGroup,
  initialCoords,
  initialLocationName,
  existingObstacles,
  onStartPickOnMap,
  onClose,
  onSubmitNew,
  onMergeDuplicate,
}: ReportModalProps) {
  const [title, setTitle] = useState('')
  const [locationName, setLocationName] = useState(initialLocationName)
  const [type, setType] = useState<ObstacleCategory>('Stairs without ramp')
  const [duration, setDuration] = useState<ObstacleDuration>('temporary')
  const [pathContext, setPathContext] = useState<PathContext | ''>('')
  const [impacts, setImpacts] = useState<Record<NeedsGroupId, ImpactLevel>>(
    DEFAULT_IMPACTS_BY_TYPE['Stairs without ramp']
  )
  const [impactReviewed, setImpactReviewed] = useState(false)
  const [tags, setTags] = useState<ObstacleTag[]>(['stairs_no_ramp'])
  const [description, setDescription] = useState('')
  const [aiStatus, setAiStatus] = useState('')
  const [draftPending, setDraftPending] = useState(false)
  const draftRevision = useRef(0)
  const photoRevision = useRef(0)
  const [readingPhoto, setReadingPhoto] = useState(false)
  function invalidateDraft() {
    draftRevision.current++
    setAiStatus(draftPending ? 'Form changed. The pending draft will be ignored.' : '')
  }
  const [photo, setPhoto] = useState<string | undefined>(undefined)
  const [photoError, setPhotoError] = useState('')
  const [serverMatches, setServerMatches] = useState<{ key: string; obstacles: Obstacle[] }>()
  const [separateKey, setSeparateKey] = useState('')
  const [nearbyCutoff] = useState(() => Date.now() - 30 * 86_400_000)
  const [lat, lng] = initialCoords
  const matchKey = JSON.stringify([campus, lat, lng, type])
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const query = new URLSearchParams({ near: '1', campus, lat: String(lat), lng: String(lng), type })
    void fetch(`/api/obstacles?${query}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) return
      const data = await response.json() as { obstacles: Obstacle[] }
      if (!controller.signal.aborted) setServerMatches({ key: matchKey, obstacles: data.obstacles })
    }).catch(() => {})
    return () => controller.abort()
  }, [campus, lat, lng, matchKey, open, type])

  const duplicateMatch = useMemo(() => {
    if (separateKey === matchKey) return null
    const nearby = serverMatches?.key === matchKey ? serverMatches.obstacles
      : existingObstacles.filter((obstacle) => obstacle.campus === campus
        && Date.parse(obstacle.reports[0]?.timestamp) >= nearbyCutoff)
    return findDuplicateObstacle(
      initialCoords,
      type,
      nearby
    )
  }, [initialCoords, type, existingObstacles, campus, matchKey, separateKey, serverMatches, nearbyCutoff])

  if (!open) return null

  function handleTypeChange(nextType: ObstacleCategory) {
    setType(nextType)
    setImpacts(DEFAULT_IMPACTS_BY_TYPE[nextType])
    setImpactReviewed(false)
    const autoTagMap: Partial<Record<ObstacleCategory, ObstacleTag[]>> = {
      'Stairs without ramp': ['stairs_no_ramp'],
      'Missing curb ramp': ['no_curb_ramp'],
      'Blocked tactile paving': ['tactile_blocked'],
      'Crossing without audible signal': ['no_audible_crossing'],
      'Uneven or broken sidewalk': ['uneven_surface'],
      'Construction / roadwork': ['construction'],
    }
    if (autoTagMap[nextType]) {
      setTags(autoTagMap[nextType]!)
    } else setTags([])
  }

  function toggleTag(tag: ObstacleTag) {
    invalidateDraft()
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))
  }

  async function handleAiDraft() {
    const revision = draftRevision.current
    setDraftPending(true)
    setAiStatus(photo ? 'Drafting with AI from form details and photo…' : 'Drafting with AI from form details…')
    try {
      const result = await requestAiDraft({
        locationName: locationName || CAMPUSES[campus].name,
        title,
        type,
        duration,
        pathContext: pathContext || undefined,
        impacts,
        tags,
        userNotes: description,
        photo,
      })
      if (draftRevision.current === revision) {
        setDescription(result.draft)
        setAiStatus(result.statusMessage)
      }
    } finally {
      setDraftPending(false)
    }
  }

  function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!/^image\/(?:jpeg|png|webp|gif|heic|heif|avif)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setPhotoError('Choose a supported image up to 2 MiB.')
      event.target.value = ''
      return
    }
    setPhotoError('')
    const version = ++photoRevision.current
    setReadingPhoto(true)
    const reader = new FileReader()
    reader.onloadend = () => {
      if (version === photoRevision.current) setReadingPhoto(false)
    }
    reader.onerror = () => {
      if (version === photoRevision.current) setPhotoError('Could not read this photo. Try another file.')
    }
    reader.onload = () => {
      if (version === photoRevision.current && typeof reader.result === 'string') setPhoto(reader.result)
    }
    reader.readAsDataURL(file)
  }

  function buildPayload(): NewObstacleSubmission {
    const cleanLocation = locationName.trim() || CAMPUSES[campus].name
    return {
      campus,
      title: title.trim() || `${type} near ${cleanLocation}`.slice(0, 200),
      locationName: cleanLocation,
      coords: initialCoords,
      type,
      duration,
      pathContext: pathContext || undefined,
      tags,
      impacts,
      description:
        description.trim() ||
        generateAiDraftDescription({
          type,
          locationName: cleanLocation,
          duration,
          pathContext: pathContext || undefined,
          impacts,
          tags,
        }),
      photo,
      reporterGroup: needsGroup,
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const payload = buildPayload()
    if (duplicateMatch) {
      onMergeDuplicate(duplicateMatch.obstacle, payload)
    } else {
      onSubmitNew(payload)
    }
  }

  return (
    <div className="gm-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
      <div className="gm-modal-card shadow-lg">
        <div className="gm-modal-header">
          <div>
            <h2 id="report-modal-title" className="h5 fw-bold mb-0">
              Report accessibility obstacle
            </h2>
            <div className="small gm-muted">
              {CAMPUSES[campus].name}
            </div>
          </div>
          <button type="button" className="gm-icon-btn" aria-label="Close report modal" onClick={onClose}>
            <CloseRoundedIcon fontSize="small" />
          </button>
        </div>

        <form className="gm-modal-body" onChangeCapture={event => {
          if ((event.target as HTMLElement).id !== 'rep-impact-reviewed') invalidateDraft()
        }} onSubmit={handleSubmit}>
          {/* Location + Map Picker */}
          <div className="mb-3">
            <label className="form-label small fw-semibold mb-1" htmlFor="rep-location">
              Location, path or entrance
            </label>
            <div className="input-group input-group-sm">
              <input
                id="rep-location"
                maxLength={240}
                type="text"
                className="form-control"
                required
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="Identify the path, side, floor or entrance"
              />
              <button
                type="button"
                className="btn btn-outline-primary d-flex align-items-center gap-1"
                onClick={onStartPickOnMap}
              >
                <AddLocationAltRoundedIcon sx={{ fontSize: 16 }} />
                Pick on map
              </button>
            </div>
            <div className="form-text small gm-muted">
              Pin: {initialCoords[0].toFixed(5)}, {initialCoords[1].toFixed(5)}
            </div>
          </div>

          {/* Obstacle Type + Duration */}
          <div className="row g-2 mb-3">
            <div className="col-sm-7">
              <label className="form-label small fw-semibold mb-1" htmlFor="rep-type">
                Obstacle type
              </label>
              <select
                id="rep-type"
                className="form-select form-select-sm"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as ObstacleCategory)}
              >
                {OBSTACLE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-sm-5">
              <label className="form-label small fw-semibold mb-1" htmlFor="rep-duration">
                Obstacle duration
              </label>
              <select
                id="rep-duration"
                className="form-select form-select-sm"
                value={duration}
                onChange={(e) => setDuration(e.target.value as ObstacleDuration)}
              >
                <option value="temporary">Temporary (e.g. stall, repair)</option>
                <option value="permanent">Permanent (e.g. stairs, curb)</option>
              </select>
            </div>
            <div className="col-12">
              <div className="form-text small gm-muted mt-0">
                Single new reports from standard users default to <strong>Temporary</strong> (with expiry). <strong>Permanent</strong> status requires admin approval or confirmation by ≥ 2 distinct reporters.
              </div>
            </div>
          </div>

          {/* Optional Path / Level Context (helps disambiguate parallel or multi-level 2D paths) */}
          <div className="mb-3">
            <label className="form-label small fw-semibold mb-1" htmlFor="rep-path-context">
              Path / level context (optional)
            </label>
            <select
              id="rep-path-context"
              className="form-select form-select-sm"
              value={pathContext}
              onChange={(e) => setPathContext(e.target.value as PathContext | '')}
            >
              <option value="">Not specified</option>
              {PATH_CONTEXTS.map((ctx) => (
                <option key={ctx} value={ctx}>
                  {PATH_CONTEXT_LABELS[ctx]}
                </option>
              ))}
            </select>
            <div className="form-text small gm-muted">
              Helps distinguish nearby paths, such as a ramp beside stairs.
            </div>
          </div>

          {/* Live Duplicate Report Detection Alert (v2: within 20m & same type) */}
          {duplicateMatch && (
            <div className="alert alert-info py-2 px-3 small mb-3" role="status">
              <div className="fw-semibold d-flex align-items-center gap-1">
                <MergeTypeRoundedIcon sx={{ fontSize: 18 }} />
                Possible nearby report ({duplicateMatch.distanceMeters} m away)
              </div>
              <div className="mt-1">
                Same type as <strong>{duplicateMatch.obstacle.title}</strong>. Check that this is the same physical obstacle before adding to it. Choose <strong>Keep separate</strong> if it is a different obstacle.
              </div>
            </div>
          )}

          {/* Short Title */}
          <div className="mb-3">
            <label className="form-label small fw-semibold mb-1" htmlFor="rep-title">
              Short summary title (optional)
            </label>
            <input
              id="rep-title"
              maxLength={200}
              type="text"
              className="form-control form-control-sm"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`e.g. ${type} near ${locationName || 'campus gate'}`}
            />
          </div>

          {/* Per-group Challenge Impact Selector */}
          <div className="small gm-muted mb-2">
            The selected values are starting suggestions. Check and adjust each group separately based on what you observed; do not treat an unassessed group as passable.
            <details className="mt-1">
              <summary className="fw-semibold">How to rate this report consistently</summary>
              <ul className="mt-2 mb-2 ps-3">
                <li><strong>Passable:</strong> can pass without unusual effort or assistance.</li>
                <li><strong>Difficult:</strong> may require extra effort, caution, or help.</li>
                <li><strong>Cannot pass:</strong> there is no usable way through this point for that group.</li>
              </ul>
              <p className="mb-0">For {type.toLowerCase()}: {REPORTING_GUIDANCE_BY_TYPE[type]} If you cannot assess a group, explain that in the description instead of guessing.</p>
            </details>
          </div>
          <div className="mb-3">
            <div className="form-label small fw-semibold mb-1">
              Difficulty for each group
            </div>
            <div className="row g-2">
              {NEEDS_PROFILES.map((profile) => (
                <div className="col-md-4" key={profile.id}>
                  <div className="gm-impact-picker-card">
                    <div className="d-flex align-items-center gap-1 small fw-semibold mb-1">
                      <ProfileIcon group={profile.id} size={15} />
                      <span>{profile.shortLabel}</span>
                    </div>
                    <select
                      className="form-select form-select-sm"
                      aria-label={`Impact for ${profile.label}`}
                      value={impacts[profile.id]}
                      onChange={(e) => {
                        const value = e.target.value as ImpactLevel
                        setImpacts(prev => ({ ...prev, [profile.id]: value }))
                        setImpactReviewed(false)
                      }}
                    >
                      {(['passable', 'difficult', 'impassable'] as ImpactLevel[]).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {IMPACT_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <div className="form-check mt-2">
              <input
                id="rep-impact-reviewed"
                className="form-check-input"
                type="checkbox"
                required
                checked={impactReviewed}
                onChange={(event) => setImpactReviewed(event.target.checked)}
              />
              <label className="form-check-label small" htmlFor="rep-impact-reviewed">
                I reviewed the difficulty for all three groups.
              </label>
            </div>
          </div>

          {/* Accessibility Tags */}
          <details className="mb-3">
            <summary className="small fw-semibold mb-1">Accessibility tags ({tags.length} selected)</summary>
            {tags.length > 0 && <p className="small gm-muted">{tags.map(tag => TAG_LABELS[tag]).join(', ')}</p>}
            <div className="d-flex flex-wrap gap-1">
              {OBSTACLE_TAGS.map((tag) => {
                const active = tags.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`gm-tag-btn ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleTag(tag)}
                  >
                    {TAG_LABELS[tag]}
                  </button>
                )
              })}
            </div>
          </details>

          {/* Description + AI Draft Helper (2026-12-02 chốt) */}
          <div className="mb-3">
            <div className="d-flex align-items-center justify-content-between mb-1">
              <label className="form-label small fw-semibold mb-0" htmlFor="rep-desc">
                Description
              </label>
              <button
                type="button"
                className="btn btn-sm gm-ai-draft-btn d-flex align-items-center gap-1"
                onClick={handleAiDraft}
                disabled={draftPending || readingPhoto}
              >
                <AutoAwesomeRoundedIcon sx={{ fontSize: 15 }} />
                {photo ? 'AI Draft Description (with photo)' : 'AI Draft Description'}
              </button>
            </div>
            <div className="small gm-muted mb-1">{description.length}/4,000 characters. Drafting sends these notes and any attached photo to Gemini.</div>
            <textarea
              id="rep-desc"
              maxLength={4000}
              className="form-control form-control-sm"
              rows={3}
              required
              value={description}
              onChange={(e) => {
                setDescription(e.target.value)
              }}
              placeholder="Describe the obstacle or click AI Draft Description for an editable starting draft..."
            />
            {aiStatus && (
              <div className="form-text text-primary small" role="status">
                {aiStatus}
              </div>
            )}
          </div>

          {/* Photo upload */}
          <div className="mb-3">
            <label className="btn btn-sm gm-btn-subtle rounded-pill d-inline-flex align-items-center gap-1">
              <AddAPhotoRoundedIcon sx={{ fontSize: 16 }} />
              {photo ? 'Replace photo' : 'Attach photo (optional)'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif" hidden onChange={handlePhotoUpload} />
            </label>
            {photoError && <p className="small text-danger my-1" role="alert">{photoError}</p>}
            {photo && (
              <div className="mt-2 position-relative d-inline-block">
                <img src={photo} alt="Obstacle preview" className="rounded gm-report-thumb" />
                <button
                  type="button"
                  className="btn btn-sm btn-danger rounded-circle position-absolute top-0 end-0 m-1 p-1 lh-1"
                  aria-label="Remove photo"
                  onClick={() => { photoRevision.current++; invalidateDraft(); setReadingPhoto(false); setPhoto(undefined) }}
                >
                  <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                </button>
              </div>
            )}
          </div>

          <div className="d-flex justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
            <button type="button" className="btn btn-sm gm-btn-subtle rounded-pill px-3" onClick={onClose}>
              Cancel
            </button>
            {duplicateMatch && <button type="button" className="btn btn-sm gm-btn-subtle" onClick={() => setSeparateKey(matchKey)}>
              Keep separate
            </button>}
            <button disabled={readingPhoto || draftPending} type="submit" className="btn btn-primary btn-sm rounded-pill px-4 fw-semibold">
              {duplicateMatch?.obstacle.archived ? 'Reopen and report again' : duplicateMatch ? 'Add to existing report' : 'Submit obstacle report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
