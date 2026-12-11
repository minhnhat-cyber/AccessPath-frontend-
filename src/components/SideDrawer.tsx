import { useState } from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import RouteRoundedIcon from '@mui/icons-material/RouteRounded'
import LocationCityRoundedIcon from '@mui/icons-material/LocationCityRounded'
import FlagRoundedIcon from '@mui/icons-material/FlagRounded'
import AddAlertRoundedIcon from '@mui/icons-material/AddAlertRounded'
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded'
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import VolumeOffRoundedIcon from '@mui/icons-material/VolumeOffRounded'
import { CAMPUSES } from '../data/campuses'
import { computeChallenge, computeTrust, IMPACT_LABELS, PATH_CONTEXT_LABELS, TRUST_LABELS } from '../engine/routeEvaluator'
import type { CampusId, NeedsGroupId, Obstacle } from '../types/accesspath'
import { AccountPanel } from './AccountPanel'
import type { Account } from './AccountPanel'

interface SideDrawerProps {
  open: boolean
  initialTab: 'menu' | 'reports'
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
}

export function SideDrawer({
  open,
  initialTab,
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
}: SideDrawerProps) {
  const [tab, setTab] = useState<'menu' | 'reports'>(initialTab)
  const [showArchived, setShowArchived] = useState(false)

  if (!open) return null

  const campusObstacles = obstacles.filter((o) => o.campus === campus)
  const filtered = campusObstacles.filter((obs) => {
    const status = computeTrust(obs, needsGroup).status
    return showArchived ? status === 'removed' : status !== 'removed'
  })

  return (
    <div className="gm-drawer-backdrop" onClick={onClose}>
      <aside
        className="gm-side-drawer shadow-lg"
        role="dialog"
        aria-modal="true"
        aria-label="AccessPath navigation and community reports"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — Clean AccessPath Branding (No Google Logo) */}
        <div className="gm-drawer-header">
          <div className="d-flex align-items-center gap-2">
            <span className="gm-brand-emblem">
              <RouteRoundedIcon fontSize="small" />
            </span>
            <div>
              <div className="fw-bold lh-sm">AccessPath</div>
              <div className="small gm-muted" style={{ fontSize: '0.73rem' }}>
                Accessible Walking Maps · Senior Project
              </div>
            </div>
          </div>
          <button type="button" className="gm-icon-btn" aria-label="Close menu" onClick={onClose}>
            <CloseRoundedIcon fontSize="small" />
          </button>
        </div>

        {/* Drawer Tabs */}
        <div className="px-3 pt-2 pb-2 border-bottom border-secondary border-opacity-25">
          <div className="btn-group w-100" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'menu'}
              className={`btn btn-sm ${tab === 'menu' ? 'btn-primary' : 'gm-btn-subtle'}`}
              onClick={() => setTab('menu')}
            >
              Overview &amp; Areas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'reports'}
              className={`btn btn-sm ${tab === 'reports' ? 'btn-primary' : 'gm-btn-subtle'}`}
              onClick={() => setTab('reports')}
            >
              Obstacles ({campusObstacles.length})
            </button>
          </div>
        </div>

        <div className="gm-drawer-body">
          {tab === 'menu' ? (
            <div className="d-flex flex-column gap-3">
              <AccountPanel account={account} onChange={onAccountChange} />
              {/* Campus Switcher */}
              <div>
                <div className="gm-mini-heading mb-2 d-flex align-items-center gap-1">
                  <LocationCityRoundedIcon sx={{ fontSize: 15 }} /> Thailand Test Areas (AU)
                </div>
                <div className="d-flex flex-column gap-2">
                  {(['huamak', 'suvarnabhumi'] as CampusId[]).map((id) => {
                    const cfg = CAMPUSES[id]
                    const active = campus === id
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`gm-campus-card text-start ${active ? 'active' : ''}`}
                        onClick={() => {
                          onSwitchCampus(id)
                          onClose()
                        }}
                      >
                        <div className="fw-semibold small">{cfg.name}</div>
                        <div className="small gm-muted">{cfg.province}</div>
                        <div className="gm-muted" style={{ fontSize: '0.72rem' }}>
                          {cfg.role}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Quick Settings */}
              <div>
                <div className="gm-mini-heading mb-2">Appearance &amp; Accessibility</div>
                <div className="d-flex flex-column gap-2">
                  <button
                    type="button"
                    className="btn btn-sm gm-btn-subtle d-flex align-items-center justify-content-between px-3 py-2"
                    onClick={onToggleTheme}
                  >
                    <span className="d-flex align-items-center gap-2">
                      {theme === 'dark' ? <DarkModeRoundedIcon fontSize="small" /> : <LightModeRoundedIcon fontSize="small" />}
                      Map &amp; UI Theme
                    </span>
                    <span className="badge text-bg-primary rounded-pill text-capitalize">{theme}</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm gm-btn-subtle d-flex align-items-center justify-content-between px-3 py-2"
                    onClick={onToggleVoice}
                  >
                    <span className="d-flex align-items-center gap-2">
                      {voiceEnabled ? <VolumeUpRoundedIcon fontSize="small" /> : <VolumeOffRoundedIcon fontSize="small" />}
                      Voice Guidance (Web Speech)
                      <span className="gm-exp-badge">Experimental</span>
                    </span>
                    <span className={`badge rounded-pill ${voiceEnabled ? 'text-bg-success' : 'text-bg-secondary'}`}>
                      {voiceEnabled ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>
              </div>

            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              <p className="small gm-muted mb-0" role="status">
                {obstacleSyncStatus === 'connected' ? 'MongoDB connected'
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
    </div>
  )
}
