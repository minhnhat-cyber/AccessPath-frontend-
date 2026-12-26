import { useEffect, useRef, useState } from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import RouteRoundedIcon from '@mui/icons-material/RouteRounded'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import LayersRoundedIcon from '@mui/icons-material/LayersRounded'
import { OsmFeatureDetails, OsmLayerControl } from './OsmLayerControl'
import type { MapLayerType } from './MapCanvas'
import type { useOsmAccessibility } from '../hooks/useOsmAccessibility'
import FlagRoundedIcon from '@mui/icons-material/FlagRounded'
import AddAlertRoundedIcon from '@mui/icons-material/AddAlertRounded'
import { CAMPUSES, OBSTACLE_CATEGORIES } from '../data/campuses'
import { computeChallenge, computeTrust, IMPACT_LABELS, PATH_CONTEXT_LABELS, TRUST_LABELS } from '../engine/routeEvaluator'
import type { CampusId, NeedsGroupId, Obstacle } from '../types/accesspath'
import { AccountPanel } from './AccountPanel'
import type { Account } from './AccountPanel'

interface LayerSettings {
  mapLayer: MapLayerType
  onMapLayerChange: (layer: MapLayerType) => void
  showObstacles: boolean
  setShowObstacles: (value: boolean) => void
  activeCategoryFilter: string
  setActiveCategoryFilter: (category: string) => void
  localPaths: ReturnType<typeof useOsmAccessibility>
  osm: ReturnType<typeof useOsmAccessibility>
  showTraffy: boolean
  setShowTraffy: (value: boolean) => void
}

function Layers({ layers, theme }: { layers: LayerSettings; theme: 'light' | 'dark' }) {
  return <div className="ap-options">
    <OsmFeatureDetails layer={layers.localPaths} />
    <OsmFeatureDetails layer={layers.osm} />
    <label>Map type
      <select className="form-select" value={layers.mapLayer === 'satellite' ? 'satellite' : 'street'}
        onChange={e => layers.onMapLayerChange(e.target.value === 'satellite' ? 'satellite' : theme === 'dark' ? 'dark' : 'default')}>
        <option value="street">Street map</option>
        <option value="satellite">Satellite</option>
      </select>
    </label>
    <label><input type="checkbox" checked={layers.showObstacles}
      onChange={e => layers.setShowObstacles(e.target.checked)} /> Obstacle markers</label>
    <label>Filter obstacles
      <select className="form-select" value={layers.activeCategoryFilter} disabled={!layers.showObstacles}
        onChange={e => layers.setActiveCategoryFilter(e.target.value)}>
        <option value="all">All obstacles</option>
        {OBSTACLE_CATEGORIES.map(category => <option key={category}>{category}</option>)}
      </select>
    </label>
    <small className="gm-muted">Filters change the map only. Routes still include all reported obstacles.</small>
    <div className="border-top pt-3">
      <strong>Experimental layers</strong>
      <p className="small gm-muted my-1">These markers do not affect route ranking.</p>
      <label><input type="checkbox" checked={layers.showTraffy}
        onChange={e => layers.setShowTraffy(e.target.checked)} /> Traffy reports on Google Maps</label>
      <OsmLayerControl layer={layers.osm} />
      <OsmLayerControl layer={layers.localPaths} />
    </div>
  </div>
}

interface SideDrawerProps {
  open: boolean
  initialTab: 'menu' | 'reports' | 'layers' | 'account'
  layers: LayerSettings
  voiceSupported: boolean
  preferCoverage: boolean
  onPreferCoverage: (value: boolean) => void
  compareValhalla: boolean
  onCompareValhalla: (value: boolean) => void
  campus: CampusId
  theme: 'light' | 'dark'
  needsGroup: NeedsGroupId
  voiceEnabled: boolean
  obstacles: Obstacle[]
  obstacleSyncStatus: 'local' | 'connected' | 'pending'
  account: Account | null
  onAccountChange: (account: Account | null) => void
  onClose: () => void
  onSwitchCampus: (campus: CampusId) => void
  onToggleTheme: () => void
  onToggleVoice: () => void
  onSelectObstacle: (obstacleId: string) => void
  onOpenReport: () => void
  onPassage?: () => void
}

export function SideDrawer({
  open,
  initialTab, layers, voiceSupported, preferCoverage, onPreferCoverage, compareValhalla, onCompareValhalla,
  campus,
  theme,
  needsGroup,
  voiceEnabled,
  obstacles,
  obstacleSyncStatus,
  account,
  onAccountChange,
  onClose,
  onSwitchCampus,
  onToggleTheme,
  onToggleVoice,
  onSelectObstacle,
  onOpenReport,
  onPassage,
}: SideDrawerProps) {
  const [tab, setTab] = useState(initialTab === 'account' ? 'menu' : initialTab)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (!open || !node) return
    node.showModal()
    return () => node.close()
  }, [open])
  const [showArchived, setShowArchived] = useState(false)

  if (!open) return null

  const campusObstacles = obstacles.filter((o) => o.campus === campus)
  const filtered = campusObstacles.filter((obs) => {
    const status = computeTrust(obs, needsGroup).status
    return showArchived ? status === 'removed' : status !== 'removed'
  })

  return (
    <dialog ref={dialog} className="gm-drawer-backdrop" aria-label="AccessPath menu"
      onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="gm-side-drawer shadow-lg">
        <div className="gm-drawer-header">
          <div className="d-flex align-items-center gap-2">
            {tab === 'menu' ? <span className="gm-brand-emblem"><RouteRoundedIcon /></span>
              : <button type="button" className="gm-icon-btn" aria-label="Back to menu" onClick={() => setTab('menu')}>
                <ArrowBackRoundedIcon />
              </button>}
            <h2 className="fs-6 fw-bold m-0">
              {tab === 'menu' ? 'AccessPath' : tab === 'reports' ? 'Community reports' : 'Map layers'}
            </h2>
          </div>
          <button type="button" className="gm-icon-btn" aria-label="Close menu" onClick={onClose}>
            <CloseRoundedIcon />
          </button>
        </div>
        <div className="gm-drawer-body" key={tab}>
          {tab === 'layers' ? <Layers layers={layers} theme={theme} /> : tab === 'menu' ? (
            <div className="ap-menu">
              <details open={initialTab === 'account'}>
                <summary>Account · {account?.name ?? 'Sign in'}</summary>
                {initialTab === 'account' && !account?.accessibilityGroup && <p role="status" className="small">
                  {account ? 'Choose a confirmation profile to continue.' : 'Sign in to submit or confirm a report.'}
                </p>}
                <AccountPanel account={account} onChange={onAccountChange} />
              </details>
              <label className="py-2">Campus
                <select className="form-select mt-1" value={campus} onChange={event => {
                  onSwitchCampus(event.target.value as CampusId)
                  onClose()
                }}>
                  {Object.values(CAMPUSES).map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => setTab('reports')}>
                <FlagRoundedIcon fontSize="small" /> Community reports ({campusObstacles.filter(o => computeTrust(o, needsGroup).status !== 'removed').length})
              </button>
              {onPassage && account?.accessibilityGroup && <button type="button" onClick={onPassage}>
                <RouteRoundedIcon fontSize="small" /> Report a section I passed
              </button>}
              <button type="button" onClick={() => setTab('layers')}>
                <LayersRoundedIcon fontSize="small" /> Map layers
              </button>
              <details>
                <summary>Route preferences</summary>
                <label><input type="checkbox" checked={preferCoverage}
                  onChange={event => onPreferCoverage(event.target.checked)} /> Prefer routes with more recently reported sections</label>
                <p className="small gm-muted">May add distance. Reports can miss barriers.</p>
              </details>
              <details>
                <summary>Settings</summary>
                <label><input type="checkbox" checked={theme === 'dark'} onChange={onToggleTheme} /> Dark mode</label>
                <label><input type="checkbox" checked={voiceEnabled} disabled={!voiceSupported}
                  onChange={onToggleVoice} /> Voice guidance (experimental){!voiceSupported && ' · unavailable'}</label>
              </details>
              <details>
                <summary>Experimental features</summary>
                <label><input type="checkbox" checked={compareValhalla}
                  onChange={event => onCompareValhalla(event.target.checked)} /> Compare with Valhalla</label>
                <p className="small gm-muted">This comparison does not affect route ranking. Find OSM and Traffy under Map layers and voice guidance under Settings.</p>
              </details>
              <details>
                <summary>About AccessPath</summary>
                <p className="small gm-muted">AccessPath compares walking routes at Assumption University using community reports. Reports may be missing or outdated. Check local conditions before going.</p>
              </details>
            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              <p className="small gm-muted mb-0" role="status">
                {obstacleSyncStatus === 'connected' ? 'Reports synced'
                  : obstacleSyncStatus === 'pending' ? 'Some changes are waiting to sync'
                    : 'Reports are stored in this browser'}
              </p>
              <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                <button
                  type="button"
                  className="btn btn-primary btn-sm rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                  onClick={() => {
                    onClose()
                    onOpenReport()
                  }}
                >
                  <AddAlertRoundedIcon sx={{ fontSize: 16 }} /> New report
                </button>
                <button
                  type="button"
                  className="btn btn-sm gm-btn-subtle rounded-pill"
                  onClick={() => setShowArchived((v) => !v)}
                >
                  {showArchived ? 'Show active' : 'Show archived'}
                </button>
              </div>

              {filtered.length === 0 ? (
                <div className="text-center py-4 small gm-muted">
                  <FlagRoundedIcon className="mb-2 opacity-50" />
                  <div>No {showArchived ? 'archived' : 'active'} obstacles in {CAMPUSES[campus].name}.</div>
                </div>
              ) : (
                filtered.map((obs) => {
                  const challenge = computeChallenge(obs, needsGroup)
                  const trust = computeTrust(obs, needsGroup)
                  return (
                    <button
                      key={obs.id}
                      type="button"
                      className="gm-report-feed-card text-start"
                      onClick={() => {
                        onSelectObstacle(obs.id)
                        onClose()
                      }}
                    >
                      <div className="d-flex justify-content-between align-items-start gap-2">
                        <span className="fw-semibold small">{obs.title}</span>
                        <span className={`gm-trust-pill status-${trust.status}`}>
                          {TRUST_LABELS[trust.status]}
                        </span>
                      </div>
                      <div className="small gm-muted mt-1">{obs.locationName}</div>
                      <div className="d-flex gap-1 flex-wrap mt-2">
                        <span className={`gm-metric-chip ${challenge === 'impassable' ? 'danger' : challenge === 'difficult' ? 'warn' : 'clear'}`}>
                          {IMPACT_LABELS[challenge]}
                        </span>
                        <span className="gm-metric-chip neutral">{obs.duration}</span>
                        {obs.pathContext && (
                          <span className="gm-metric-chip neutral">
                            {PATH_CONTEXT_LABELS[obs.pathContext]}
                          </span>
                        )}
                        <span className="gm-metric-chip neutral">
                          {trust.distinctReporters} reporter{trust.distinctReporters === 1 ? '' : 's'}
                        </span>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          )}
        </div>
      </aside>
    </dialog>
  )
}
