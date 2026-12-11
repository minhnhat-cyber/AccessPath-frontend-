import { useMemo, useState } from 'react'
import MenuRoundedIcon from '@mui/icons-material/MenuRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded'
import AccessibleRoundedIcon from '@mui/icons-material/AccessibleRounded'
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded'
import DirectionsWalkRoundedIcon from '@mui/icons-material/DirectionsWalkRounded'
import AddAlertRoundedIcon from '@mui/icons-material/AddAlertRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import VolumeOffRoundedIcon from '@mui/icons-material/VolumeOffRounded'
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded'
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded'
import FlagRoundedIcon from '@mui/icons-material/FlagRounded'
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import RouteRoundedIcon from '@mui/icons-material/RouteRounded'
import { CAMPUSES, NEEDS_PROFILES } from '../data/campuses'
import type { CampusId, NeedsGroupId, Obstacle, Place } from '../types/accesspath'

interface SearchOverlayProps {
  campus: CampusId
  theme: 'light' | 'dark'
  needsGroup: NeedsGroupId
  places: Place[]
  obstacles: Obstacle[]
  activeCategoryFilter: string
  directionsOpen: boolean
  navigating: boolean
  voiceEnabled: boolean
  voiceSupported: boolean
  activeObstacleCount: number
  onOpenDrawer: () => void
  onOpenDirections: (destinationPlace?: Place) => void
  onSelectPlace: (place: Place) => void
  onSelectObstacle: (obstacleId: string) => void
  onNeedsGroupChange: (group: NeedsGroupId) => void
  onCategoryFilterChange: (filter: string) => void
  onOpenReport: () => void
  onToggleVoice: () => void
  onToggleTheme: () => void
  onOpenReportsList: () => void
}

const FILTER_CHIPS = [
  { id: 'all', label: 'All obstacles' },
  { id: 'Stairs without ramp', label: 'Stairs' },
  { id: 'Blocked tactile paving', label: 'Tactile paving' },
  { id: 'Missing curb ramp', label: 'No curb ramp' },
  { id: 'Construction / roadwork', label: 'Construction' },
  { id: 'Crossing without audible signal', label: 'Crossings' },
]

export function ProfileIcon({ group, size = 18 }: { group: NeedsGroupId; size?: number }) {
  if (group === 'wheelchair') return <AccessibleRoundedIcon sx={{ fontSize: size }} />
  if (group === 'vision') return <VisibilityOffRoundedIcon sx={{ fontSize: size }} />
  return <DirectionsWalkRoundedIcon sx={{ fontSize: size }} />
}

export function SearchOverlay({
  campus,
  theme,
  needsGroup,
  places,
  obstacles,
  activeCategoryFilter,
  directionsOpen,
  navigating,
  voiceEnabled,
  voiceSupported,
  activeObstacleCount,
  onOpenDrawer,
  onOpenDirections,
  onSelectPlace,
  onSelectObstacle,
  onNeedsGroupChange,
  onCategoryFilterChange,
  onOpenReport,
  onToggleVoice,
  onToggleTheme,
  onOpenReportsList,
}: SearchOverlayProps) {
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    const campusPlaces = places.filter((p) => p.campus === campus)
    const campusObs = obstacles.filter((o) => o.campus === campus)

    if (!q) {
      return {
        places: campusPlaces.slice(0, 4),
        obstacles: campusObs.slice(0, 2),
      }
    }
    return {
      places: places
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.subtitle.toLowerCase().includes(q) ||
            p.shortName.toLowerCase().includes(q)
        )
        .slice(0, 4),
      obstacles: obstacles
        .filter(
          (o) =>
            o.title.toLowerCase().includes(q) ||
            o.locationName.toLowerCase().includes(q) ||
            o.type.toLowerCase().includes(q)
        )
        .slice(0, 3),
    }
  }, [query, places, obstacles, campus])

  return (
    <>
      {/* Top-left floating Google Maps search bar + category chips (visible when not in Directions/Nav) */}
      {!directionsOpen && !navigating && (
        <div className="gm-top-left-bar">
          <div className="gm-search-wrapper">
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
                onBlur={() => window.setTimeout(() => setFocused(false), 180)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search AccessPath · ${CAMPUSES[campus].name}`}
                aria-label="Search places or accessibility obstacles"
              />

              {query ? (
                <button
                  type="button"
                  className="gm-icon-btn"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                >
                  <CloseRoundedIcon fontSize="small" />
                </button>
              ) : (
                <span className="gm-search-icon-static" aria-hidden="true">
                  <SearchRoundedIcon fontSize="small" />
                </span>
              )}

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
              <div className="gm-search-dropdown shadow-lg" role="listbox" aria-label="Search suggestions">
                <div className="gm-dropdown-section-label">
                  {query ? 'Matching places' : `Suggested in ${CAMPUSES[campus].name}`}
                </div>
                {searchResults.places.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    className="gm-dropdown-item"
                    onMouseDown={() => {
                      setQuery(place.name)
                      setFocused(false)
                      onSelectPlace(place)
                    }}
                  >
                    <PlaceRoundedIcon fontSize="small" className="text-primary flex-shrink-0" />
                    <div className="text-start overflow-hidden">
                      <div className="fw-medium text-truncate">{place.name}</div>
                      <div className="small gm-muted text-truncate">{place.subtitle}</div>
                    </div>
                  </button>
                ))}

                {searchResults.obstacles.length > 0 && (
                  <>
                    <div className="gm-dropdown-section-label border-top mt-1 pt-2">
                      Reported obstacles
                    </div>
                    {searchResults.obstacles.map((obs) => (
                      <button
                        key={obs.id}
                        type="button"
                        className="gm-dropdown-item"
                        onMouseDown={() => {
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
                  </>
                )}

                {searchResults.places.length === 0 && searchResults.obstacles.length === 0 && (
                  <div className="p-3 small gm-muted">No matching places or obstacles found.</div>
                )}
              </div>
            )}
          </div>

          {/* Horizontal Google Maps-style rounded chips: Needs Profile + Obstacle Filters */}
          <div className="gm-chips-strip" role="toolbar" aria-label="Profile and obstacle filters">
            {NEEDS_PROFILES.map((profile) => (
              <button
                key={profile.id}
                type="button"
                className={`gm-chip gm-chip-profile shadow-sm ${needsGroup === profile.id ? 'active' : ''}`}
                aria-pressed={needsGroup === profile.id}
                onClick={() => onNeedsGroupChange(profile.id)}
              >
                <ProfileIcon group={profile.id} size={16} />
                <span>{profile.shortLabel}</span>
              </button>
            ))}

            <span className="gm-chip-sep" aria-hidden="true" />

            {FILTER_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`gm-chip shadow-sm ${activeCategoryFilter === chip.id ? 'active-filter' : ''}`}
                aria-pressed={activeCategoryFilter === chip.id}
                onClick={() => onCategoryFilterChange(chip.id)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Top-right floating AccessPath controls (Zero Google Logo!) */}
      <div className="gm-top-right-bar">
        {!navigating && (
          <button
            type="button"
            className="btn gm-report-pill shadow-sm d-flex align-items-center gap-1"
            onClick={onOpenReport}
            title="Report an accessibility obstacle"
          >
            <AddAlertRoundedIcon sx={{ fontSize: 18 }} />
            <span className="d-none d-sm-inline">Report obstacle</span>
            <span className="d-sm-none">Report</span>
          </button>
        )}

        <button
          type="button"
          className={`gm-round-action shadow-sm ${voiceEnabled ? 'active-voice' : ''}`}
          disabled={!voiceSupported}
          aria-pressed={voiceEnabled}
          aria-label={voiceEnabled ? 'Mute experimental voice guidance' : 'Enable experimental voice guidance'}
          title={voiceSupported ? (voiceEnabled ? 'Voice guidance on (Experimental)' : 'Voice guidance off (Experimental)') : 'Voice not supported'}
          onClick={onToggleVoice}
        >
          {voiceEnabled ? <VolumeUpRoundedIcon fontSize="small" /> : <VolumeOffRoundedIcon fontSize="small" />}
        </button>

        <button
          type="button"
          className="gm-round-action shadow-sm"
          aria-label={theme === 'dark' ? 'Switch to light map theme' : 'Switch to dark map theme'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode (Night)'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <LightModeRoundedIcon fontSize="small" /> : <DarkModeRoundedIcon fontSize="small" />}
        </button>

        <button
          type="button"
          className="gm-round-action shadow-sm position-relative"
          aria-label="Open community obstacle reports"
          title="Community reports"
          onClick={onOpenReportsList}
        >
          <FlagRoundedIcon fontSize="small" />
          <span className="gm-count-badge">{activeObstacleCount}</span>
        </button>

        <button
          type="button"
          className="gm-brand-pill shadow-sm d-none d-md-flex align-items-center gap-1"
          onClick={onOpenDrawer}
          title="About AccessPath"
        >
          <RouteRoundedIcon sx={{ fontSize: 17 }} />
          <span>AccessPath</span>
        </button>
      </div>
    </>
  )
}
