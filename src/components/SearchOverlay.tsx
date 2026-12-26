import { VoiceDestination } from './VoiceDestination'
import { useMemo, useState } from 'react'
import MenuRoundedIcon from '@mui/icons-material/MenuRounded'
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded'
import SchoolRoundedIcon from '@mui/icons-material/SchoolRounded'
import LayersRoundedIcon from '@mui/icons-material/LayersRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded'
import AccessibleRoundedIcon from '@mui/icons-material/AccessibleRounded'
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded'
import DirectionsWalkRoundedIcon from '@mui/icons-material/DirectionsWalkRounded'
import AddAlertRoundedIcon from '@mui/icons-material/AddAlertRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import { NEEDS_PROFILES } from '../data/campuses'
import type { CampusId, NeedsGroupId, Obstacle } from '../types/accesspath'

interface SearchOverlayProps {
  campus: CampusId
  needsGroup: NeedsGroupId
  obstacles: Obstacle[]
  filtered: boolean
  onOpenLayers: () => void
  onLocate: () => void
  located: boolean
  locating: boolean
  onOpenDrawer: () => void
  onVoiceDestination: (query: string) => void
  onOpenDirections: () => void
  onSelectObstacle: (obstacleId: string) => void
  onNeedsGroupChange: (group: NeedsGroupId) => void
  onOpenReport: () => void
}

export function ProfileSelect({ value, onChange }: {
  value: NeedsGroupId
  onChange: (value: NeedsGroupId) => void
}) {
  return <label className="ap-profile shadow-sm">
    <ProfileIcon group={value} size={19} />
    <span>{NEEDS_PROFILES.find(profile => profile.id === value)?.shortLabel}</span>
    <ExpandMoreRoundedIcon fontSize="small" />
    <select value={value} aria-label="Mobility profile for routes"
      onChange={event => onChange(event.target.value as NeedsGroupId)}>
      {NEEDS_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
    </select>
  </label>
}

export function ProfileIcon({ group, size = 18 }: { group: NeedsGroupId; size?: number }) {
  if (group === 'wheelchair') return <AccessibleRoundedIcon sx={{ fontSize: size }} />
  if (group === 'vision') return <VisibilityOffRoundedIcon sx={{ fontSize: size }} />
  return <DirectionsWalkRoundedIcon sx={{ fontSize: size }} />
}

export function SearchOverlay({
  campus,
  needsGroup,
  obstacles,
  filtered, onOpenLayers, onLocate, located, locating,
  onOpenDrawer,
  onVoiceDestination, onOpenDirections,
  onSelectObstacle,
  onNeedsGroupChange,
  onOpenReport,
}: SearchOverlayProps) {
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    return obstacles.filter(obstacle => obstacle.campus === campus &&
      [obstacle.title, obstacle.locationName, obstacle.type].some(value => value.toLowerCase().includes(q))
    ).slice(0, 3)
  }, [query, obstacles, campus])

  return (
    <>
      <div className="gm-top-left-bar">
          <div className="gm-search-wrapper"
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
            onKeyDown={event => { if (event.key === 'Escape') setFocused(false) }}>
            <div className={`gm-search-pill shadow ${focused ? 'focused' : ''}`}>
              <button
                type="button"
                className="gm-icon-btn"
                aria-label="Open AccessPath menu"
                title="Menu"
                onClick={onOpenDrawer}
              >
                <MenuRoundedIcon fontSize="small" />
              </button>

              <input
                type="text"
                className="gm-search-input"
                value={query}
                onFocus={() => setFocused(true)}
                onClick={() => setFocused(true)}
                onChange={(e) => { setQuery(e.target.value); setFocused(true) }}
                placeholder="Search obstacle reports"
                aria-label="Search obstacle reports"
              />

              {query && (
                <button
                  type="button"
                  className="gm-icon-btn"
                  aria-label="Clear search"
                  onClick={event => {
                    setQuery('')
                    event.currentTarget.closest('.gm-search-pill')?.querySelector('input')?.focus()
                  }}
                >
                  <CloseRoundedIcon fontSize="small" />
                </button>
              )}

              <VoiceDestination onVoiceDestination={onVoiceDestination} />
              <span className="gm-pill-divider" />

              <button
                type="button"
                className="gm-directions-btn"
                aria-label="Directions"
                title="Plan accessible walking route"
                onClick={() => onOpenDirections()}
              >
                <DirectionsRoundedIcon fontSize="small" />
              </button>
            </div>

            {focused && (
              <div className="gm-search-dropdown shadow-lg" role="group" aria-label="Search suggestions">
                {searchResults.map((obs) => (
                      <button
                        key={obs.id}
                        type="button"
                        className="gm-dropdown-item"
                        onClick={() => {
                          setFocused(false)
                          onSelectObstacle(obs.id)
                        }}
                      >
                        <WarningAmberRoundedIcon fontSize="small" className="text-warning flex-shrink-0" />
                        <div className="text-start overflow-hidden">
                          <div className="fw-medium text-truncate">{obs.title}</div>
                          <div className="small gm-muted text-truncate">{obs.locationName}</div>
                        </div>
                      </button>
                    ))}

                {searchResults.length === 0 && (
                  <div className="p-3 small gm-muted">No matching obstacle reports. Use Directions to find an address.</div>
                )}
              </div>
            )}
          </div>

          <div className="ap-map-options">
            <ProfileSelect value={needsGroup} onChange={onNeedsGroupChange} />
            <button type="button" className="ap-layers shadow-sm" onClick={onOpenLayers}
              aria-label="Map layers" title="Map layers and obstacle filters">
              <LayersRoundedIcon fontSize="small" /> {filtered ? 'Filtered' : 'Layers'}
            </button>
          </div>
      </div>
      <div className="ap-map-actions">
        <button type="button" className="gm-round-action shadow" disabled={locating}
          aria-label={located ? 'Return to campus' : 'Show current location'}
          title={located ? 'Return to campus' : 'Show current location'} onClick={onLocate}>
          {locating ? <span className="spinner-border spinner-border-sm" /> : located ? <SchoolRoundedIcon /> : <MyLocationRoundedIcon />}
        </button>
        <button type="button" className="btn gm-report-pill shadow d-flex align-items-center gap-2"
          onClick={onOpenReport}>
          <AddAlertRoundedIcon fontSize="small" /> Report obstacle
        </button>
      </div>
    </>
  )
}
