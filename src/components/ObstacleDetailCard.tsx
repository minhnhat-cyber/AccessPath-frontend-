import { currentVotes } from '../engine/impactPolicy'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import BlockRoundedIcon from '@mui/icons-material/BlockRounded'
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import ThumbUpAltOutlinedIcon from '@mui/icons-material/ThumbUpAltOutlined'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded'
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded'
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded'
import AdminPanelSettingsRoundedIcon from '@mui/icons-material/AdminPanelSettingsRounded'
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import { NEEDS_PROFILES } from '../data/campuses'
import {
  computeChallenge,
  computeTrust,
  freshness,
  IMPACT_LABELS,
  PATH_CONTEXT_LABELS,
  TAG_LABELS,
  TRUST_LABELS,
} from '../engine/routeEvaluator'
import type { NeedsGroupId, Obstacle, Place } from '../types/accesspath'
import { ProfileIcon } from './SearchOverlay'

interface ObstacleDetailCardProps {
  confirmationProfile: string
  obstacle: Obstacle | null
  place: Place | null
  needsGroup: NeedsGroupId
  voiceSupported: boolean
  feedbackMessage: string | null
  onClose: () => void
  onConfirmStatus: (obstacleId: string, response: 'still_there' | 'cleared' | 'not_sure') => void
  onAdminAction?: (obstacleId: string, action: 'verify' | 'archive') => void
  onDirectionsToPlace: (place: Place) => void
  onReportNearPlace: (place: Place) => void
  onSpeakText: (text: string) => void
}

export function ObstacleDetailCard({
  confirmationProfile,
  obstacle,
  place,
  needsGroup,
  voiceSupported,
  feedbackMessage,
  onClose,
  onConfirmStatus,
  onAdminAction,
  onDirectionsToPlace,
  onReportNearPlace,
  onSpeakText,
}: ObstacleDetailCardProps) {
  if (!obstacle && !place) return null

  if (place && !obstacle) {
    return (
      <section className="gm-detail-card shadow-lg" aria-label={`Place details: ${place.name}`}>
        <div className="gm-detail-header">
          <div className="d-flex align-items-start gap-2">
            <PlaceRoundedIcon className="text-primary mt-1 flex-shrink-0" />
            <div>
              <h2 className="h6 fw-bold mb-0">{place.name}</h2>
              <div className="small gm-muted mt-1">{place.subtitle}</div>
            </div>
          </div>
          <button type="button" className="gm-icon-btn" aria-label="Close place details" onClick={onClose}>
            <CloseRoundedIcon fontSize="small" />
          </button>
        </div>

        <div className="gm-detail-body">
          <div className="small gm-muted mb-3">
            Coordinates: {place.coords[0].toFixed(5)}, {place.coords[1].toFixed(5)}
          </div>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm rounded-pill px-3 fw-semibold d-flex align-items-center gap-1 flex-grow-1 justify-content-center"
              onClick={() => onDirectionsToPlace(place)}
            >
              <DirectionsRoundedIcon sx={{ fontSize: 17 }} />
              Directions
            </button>
            <button
              type="button"
              className="btn btn-sm gm-btn-subtle rounded-pill px-3 fw-semibold"
              onClick={() => onReportNearPlace(place)}
            >
              Report obstacle here
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (!obstacle) return null

  const activeChallenge = computeChallenge(obstacle, needsGroup)
  const trust = computeTrust(obstacle, needsGroup)

  function speakObstacle() {
    if (!obstacle) return
    const contextText = obstacle.pathContext ? ` Path context: ${PATH_CONTEXT_LABELS[obstacle.pathContext]}.` : ''
    onSpeakText(
      `Obstacle: ${obstacle.title} at ${obstacle.locationName}.${contextText} Type: ${obstacle.type}, ${obstacle.duration}. Impact for your profile: ${IMPACT_LABELS[activeChallenge]}. Verification status: ${TRUST_LABELS[trust.status]}, based on ${trust.distinctReporters} reporter${trust.distinctReporters === 1 ? '' : 's'}.`
    )
  }

  return (
    <section className="gm-detail-card shadow-lg" aria-label={`Obstacle details: ${obstacle.title}`}>
      <div className="gm-detail-header">
        <div className="d-flex align-items-start gap-2 overflow-hidden">
          <span className={`gm-detail-level-dot level-${activeChallenge}`} aria-hidden="true">
            {activeChallenge === 'impassable' ? (
              <BlockRoundedIcon sx={{ fontSize: 18 }} />
            ) : activeChallenge === 'difficult' ? (
              <WarningAmberRoundedIcon sx={{ fontSize: 18 }} />
            ) : (
              <CheckCircleOutlineRoundedIcon sx={{ fontSize: 18 }} />
            )}
          </span>
          <div className="overflow-hidden">
            <h2 className="h6 fw-bold mb-0">{obstacle.title}</h2>
            <div className="small gm-muted text-truncate">{obstacle.locationName}</div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          {voiceSupported && (
            <button
              type="button"
              className="gm-icon-btn"
              aria-label="Read obstacle details aloud"
              title="Read aloud"
              onClick={speakObstacle}
            >
              <VolumeUpRoundedIcon fontSize="small" />
            </button>
          )}
          <button type="button" className="gm-icon-btn" aria-label="Close obstacle details" onClick={onClose}>
            <CloseRoundedIcon fontSize="small" />
          </button>
        </div>
      </div>

      <div className="gm-detail-body">
        {/* Trust Status & Duration Pills */}
        <div className="d-flex flex-wrap gap-1 mb-3">
          <span className={`gm-trust-pill status-${trust.status}`}>
            {trust.status === 'confirmed' && <VerifiedRoundedIcon sx={{ fontSize: 14 }} />}
            Obstacle status: {TRUST_LABELS[trust.status]} · {freshness(obstacle)}
          </span>
          <span className="gm-meta-pill">
            <ScheduleRoundedIcon sx={{ fontSize: 13 }} />
            {obstacle.duration === 'permanent' ? 'Permanent' : 'Temporary'}
          </span>
          <span className="gm-meta-pill">{obstacle.type}</span>
          {obstacle.pathContext && (
            <span className="gm-meta-pill">
              Path: {PATH_CONTEXT_LABELS[obstacle.pathContext]}
            </span>
          )}
          <span className="gm-meta-pill">
            {trust.distinctReporters} reporter{trust.distinctReporters === 1 ? '' : 's'}
          </span>
          {obstacle.adminVerified && (
            <span className="gm-meta-pill text-primary">
              <AdminPanelSettingsRoundedIcon sx={{ fontSize: 13 }} /> Admin verified
            </span>
          )}
        </div>

        {trust.needsAdminRemovalReview && (
          <div className="alert alert-warning py-2 px-3 small mb-3">
            Permanent obstacle has {obstacle.clearedCount} &ldquo;Cleared&rdquo; reports — queued for admin review (never auto-removed).
          </div>
        )}

        {/* Priority 1: Challenge pts matrix per needs group */}
        <div className="gm-section-box mb-3">
          <div className="gm-mini-heading mb-2">
            Reported impact by group
          </div>
          <div className="row g-2">
            {NEEDS_PROFILES.map((profile) => {
              const level = computeChallenge(obstacle, profile.id)
              const votes = currentVotes(obstacle.reports, profile.id)
              const conflicting = new Set(votes.map(vote => vote.impacts[profile.id])).size > 1
              const isCurrent = profile.id === needsGroup
              return (
                <div className="col-4" key={profile.id}>
                  <div className={`gm-impact-cell level-${level} ${isCurrent ? 'current' : ''}`}>
                    <ProfileIcon group={profile.id} size={17} />
                    <div className="gm-impact-group">{profile.shortLabel}</div>
                    <div className="gm-impact-val">{votes.length ? IMPACT_LABELS[level] : "Unknown"}</div>
                    {conflicting && <small>Conflicting reports</small>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Accessibility Tags */}
        {obstacle.tags.length > 0 && (
          <div className="d-flex flex-wrap gap-1 mb-3">
            {obstacle.tags.map((tag) => (
              <span key={tag} className="gm-tag-chip">
                #{TAG_LABELS[tag]}
              </span>
            ))}
          </div>
        )}

        {/* Active Confirmation Prompt (v2) */}
        <div className="gm-section-box mb-3">
          <div className="d-flex align-items-center justify-content-between mb-1">
            <span className="gm-mini-heading">Is it still there?</span>
            <span className="small gm-muted">
              Still there: {obstacle.stillThereCount} · Cleared: {obstacle.clearedCount}
            </span>
          </div>
          <p className="small gm-muted mb-2">
              <span className="d-block small fw-semibold">Confirming as {confirmationProfile}</span>
            Choose what you saw when you passed this spot.
          </p>
          <div className="d-flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-sm btn-outline-warning rounded-pill flex-grow-1 d-flex align-items-center justify-content-center gap-1"
              onClick={() => onConfirmStatus(obstacle.id, 'still_there')}
            >
              <ThumbUpAltOutlinedIcon sx={{ fontSize: 15 }} /> Still there
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-success rounded-pill flex-grow-1 d-flex align-items-center justify-content-center gap-1"
              onClick={() => onConfirmStatus(obstacle.id, 'cleared')}
            >
              <CheckRoundedIcon sx={{ fontSize: 15 }} /> Cleared
            </button>
            <button
              type="button"
              className="btn btn-sm gm-btn-subtle rounded-pill d-flex align-items-center justify-content-center gap-1 px-3"
              onClick={() => onConfirmStatus(obstacle.id, 'not_sure')}
            >
              <HelpOutlineRoundedIcon sx={{ fontSize: 15 }} /> Not sure
            </button>
          </div>
          {feedbackMessage && (
            <div className="small text-primary mt-2 fw-medium" role="status">
              {feedbackMessage}
            </div>
          )}
          {onAdminAction && !obstacle.archived && (
            <div className="d-flex gap-2 mt-2">
              {!obstacle.adminVerified && <button type="button" className="btn btn-sm btn-outline-secondary"
                onClick={() => onAdminAction(obstacle.id, 'verify')}>Verify report</button>}
              {obstacle.clearedCount >= 3 && <button type="button" className="btn btn-sm btn-outline-secondary"
                onClick={() => onAdminAction(obstacle.id, 'archive')}>Archive obstacle</button>}
            </div>
          )}
        </div>

        {/* Community Reports Timeline */}
        <div>
          <div className="gm-mini-heading mb-2">
            Community reports ({obstacle.reports.length})
          </div>
          <div className="d-flex flex-column gap-2">
            {obstacle.reports.map((rep) => (
              <div key={rep.id} className="gm-report-note">
                <div className="d-flex justify-content-between small mb-1">
                  <span className="fw-semibold">
                    {rep.reporterName}
                    {rep.inactive ? ' · Previous cycle' : rep.stale ? ' · Earlier observation, unverified' : ''}
                    {rep.reporterGroup && (
                      <span className="ms-1 badge rounded-pill text-bg-secondary fw-normal">
                        {rep.reporterGroup}
                      </span>
                    )}
                  </span>
                  <span className="gm-muted">{rep.timestamp}</span>
                </div>
                <p className="small mb-0">{rep.description}</p>
                {rep.photo && (
                  <img
                    src={rep.photo}
                    alt={`Uploaded obstacle photo for ${obstacle.title}`}
                    className="img-fluid rounded mt-2 gm-report-thumb"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
