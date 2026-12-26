import StraightRoundedIcon from '@mui/icons-material/StraightRounded'
import TurnLeftRoundedIcon from '@mui/icons-material/TurnLeftRounded'
import TurnRightRoundedIcon from '@mui/icons-material/TurnRightRounded'
import TurnSlightLeftRoundedIcon from '@mui/icons-material/TurnSlightLeftRounded'
import TurnSlightRightRoundedIcon from '@mui/icons-material/TurnSlightRightRounded'
import FlagRoundedIcon from '@mui/icons-material/FlagRounded'
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import VolumeOffRoundedIcon from '@mui/icons-material/VolumeOffRounded'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import BlockRoundedIcon from '@mui/icons-material/BlockRounded'
import GpsOffRoundedIcon from '@mui/icons-material/GpsOffRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import ThumbUpAltOutlinedIcon from '@mui/icons-material/ThumbUpAltOutlined'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { formatDistance, IMPACT_LABELS, PATH_CONTEXT_LABELS, TRUST_LABELS } from '../engine/routeEvaluator'
import type { EvaluatedRoute, RouteStep } from '../types/accesspath'

interface NavigationPanelProps {
  confirmationProfile: string
  route: EvaluatedRoute
  campusNotice: string
  stepIndex: number
  voiceEnabled: boolean
  voiceSupported: boolean
  isOnline: boolean
  navHint: string
  gpsStatus: string
  isDeviated: boolean
  activePromptObstacleId: string | null
  onNextStep: () => void
  onPrevStep: () => void
  onSpeakStep: () => void
  onToggleVoice: () => void
  onRecalculateFromDeviation: () => void
  onCannotPassHere: () => void
  onRespondConfirmation: (obstacleId: string, response: 'still_there' | 'cleared' | 'not_sure') => void
  onExit: () => void
}

function ManeuverIcon({ maneuver }: { maneuver: RouteStep['maneuver'] }) {
  switch (maneuver) {
    case 'left':
      return <TurnLeftRoundedIcon sx={{ fontSize: 32 }} />
    case 'right':
      return <TurnRightRoundedIcon sx={{ fontSize: 32 }} />
    case 'slight-left':
      return <TurnSlightLeftRoundedIcon sx={{ fontSize: 32 }} />
    case 'slight-right':
      return <TurnSlightRightRoundedIcon sx={{ fontSize: 32 }} />
    case 'arrive':
      return <FlagRoundedIcon sx={{ fontSize: 30 }} />
    case 'depart':
      return <NavigationRoundedIcon sx={{ fontSize: 28 }} />
    default:
      return <StraightRoundedIcon sx={{ fontSize: 32 }} />
  }
}

export function NavigationPanel({
  confirmationProfile,
  route,
  campusNotice,
  stepIndex,
  voiceEnabled,
  voiceSupported,
  isOnline,
  navHint,
  gpsStatus,
  isDeviated,
  activePromptObstacleId,
  onNextStep,
  onPrevStep,
  onSpeakStep,
  onToggleVoice,
  onRecalculateFromDeviation,
  onCannotPassHere,
  onRespondConfirmation,
  onExit,
}: NavigationPanelProps) {
  const completed = stepIndex >= route.steps.length
  const currentStep = route.steps[Math.min(stepIndex, route.steps.length - 1)]
  // Estimate from completed steps only. No continuous GPS distance or speed is inferred.
  const stepMeters = route.steps.reduce((sum, step) => sum + (step.distanceMeters ?? 0), 0)
  const completedMeters = route.steps.slice(0, stepIndex).reduce((sum, step) => sum + (step.distanceMeters ?? 0), 0)
  const fraction = stepMeters ? Math.max(0, (stepMeters - completedMeters) / stepMeters) : 1
  const promptObstacle = route.matchedObstacles.find(
    (m) => m.obstacle.id === activePromptObstacleId
  )

  return (
    <aside className="gm-nav-overlay" aria-label="Turn-by-turn voice navigation">
      {/* Top Signature Google Maps Emerald Navigation Banner */}
      <div className="gm-nav-banner shadow-lg" role="region" aria-live="polite">
        <div className="d-flex align-items-start gap-3">
          <div className="gm-nav-maneuver-icon" aria-hidden="true">
            {completed ? (
              <CheckRoundedIcon sx={{ fontSize: 32 }} />
            ) : (
              <ManeuverIcon maneuver={currentStep.maneuver} />
            )}
          </div>
          <div className="flex-grow-1">
            <div className="gm-nav-step-meta">
              {completed
                ? 'Destination reached'
                : `Step ${stepIndex + 1} of ${route.steps.length} · ${currentStep.distanceText}`}
            </div>
            <h1 className="gm-nav-instruction h5 mb-0 mt-1">
              {completed ? 'You have reached the end of the guided route.' : currentStep.instruction}
            </h1>
          </div>
        </div>

        {/* Voice Guidance Quick Bar */}
        {!completed && <div className="gm-nav-voice-bar mt-2 pt-2">
          <div className="small mb-2">
            {stepMeters ? 'Estimated remaining' : 'Route total'} · {Math.ceil(route.durationMinutes * fraction)} min · {formatDistance(Math.round(route.distanceMeters * fraction))}
          </div>
          <div className="small mb-2">{campusNotice}</div>
          {voiceSupported && (
          <div className="d-flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-sm gm-nav-pill-btn"
              aria-label="Repeat current instruction"
              onClick={onSpeakStep}
            >
              <ReplayRoundedIcon sx={{ fontSize: 16 }} /> Repeat
            </button>
            <button
              type="button"
              className="btn btn-sm gm-nav-pill-btn"
              aria-pressed={voiceEnabled}
              onClick={onToggleVoice}
            >
              {voiceEnabled ? <VolumeUpRoundedIcon sx={{ fontSize: 16 }} /> : <VolumeOffRoundedIcon sx={{ fontSize: 16 }} />}
              {voiceEnabled ? 'Voice On' : 'Muted'}
              <span className="gm-exp-badge on-dark">Experimental</span>
            </button>
          </div>)}
        </div>}
        {!completed && navHint && <div className="small mt-2">{navHint}</div>}
        {!isOnline && (
          <div className="small mt-2 pt-2 border-top border-light border-opacity-25" role="status">
            Offline — keeping loaded step-by-step text directions from this session (recalculation requires a connection).
          </div>
        )}
      </div>

      {/* Route Deviation Detection Alert (v2: > 40m for 3 consecutive readings) */}
      {!completed && isDeviated && (
        <div className="gm-deviation-card shadow-lg mt-2" role="alert">
          <div className="d-flex align-items-start gap-2">
            <GpsOffRoundedIcon className="text-warning flex-shrink-0 mt-1" />
            <div className="flex-grow-1">
              <div className="fw-semibold small">You are off route</div>
              <div className="small gm-muted mt-1">
                Position moved away from {route.name}. Recalculate or return to the highlighted walkway.
              </div>
              <button
                type="button"
                className="btn btn-warning btn-sm rounded-pill mt-2 fw-semibold"
                onClick={onRecalculateFromDeviation}
              >
                Re-center &amp; recalculate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Obstacle Confirmation Card when near an obstacle (v2) */}
      {promptObstacle && !completed && (
        <div className="gm-confirm-card shadow-lg mt-2" role="region" aria-label="Active obstacle confirmation">
          <div className="d-flex align-items-start gap-2">
            <WarningAmberRoundedIcon className="text-warning flex-shrink-0" />
            <div className="flex-grow-1">
              <div className="fw-semibold small">
                Near obstacle: {promptObstacle.obstacle.title}
              </div>
              <div className="small gm-muted">
                {promptObstacle.obstacle.pathContext && `${PATH_CONTEXT_LABELS[promptObstacle.obstacle.pathContext]} · `}
                {IMPACT_LABELS[promptObstacle.challenge]} · {TRUST_LABELS[promptObstacle.trustStatus]}. Is it still there?
              </div>
              <div className="small fw-semibold">Confirming as {confirmationProfile}</div>
              <div className="d-flex gap-1 mt-2 flex-wrap">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-warning rounded-pill px-2 py-1 d-flex align-items-center gap-1"
                  onClick={() => onRespondConfirmation(promptObstacle.obstacle.id, 'still_there')}
                >
                  <ThumbUpAltOutlinedIcon sx={{ fontSize: 14 }} /> Still there
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-success rounded-pill px-2 py-1 d-flex align-items-center gap-1"
                  onClick={() => onRespondConfirmation(promptObstacle.obstacle.id, 'cleared')}
                >
                  <CheckRoundedIcon sx={{ fontSize: 14 }} /> Cleared
                </button>
                <button
                  type="button"
                  className="btn btn-sm gm-btn-subtle rounded-pill px-2 py-1 d-flex align-items-center gap-1"
                  onClick={() => onRespondConfirmation(promptObstacle.obstacle.id, 'not_sure')}
                >
                  <HelpOutlineRoundedIcon sx={{ fontSize: 14 }} /> Not sure
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Keep manual steps available when GPS is unreliable. */}
      <div className="gm-nav-footer shadow-lg mt-2">
        {completed ? (
          <button type="button" className="btn btn-primary w-100 rounded-pill" onClick={onExit}>Finish</button>
        ) : <>
          <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
            {stepIndex > 0 && <button type="button" className="btn btn-sm gm-btn-subtle rounded-pill px-3" onClick={onPrevStep}>
              Back
            </button>}
            <button type="button" className="btn btn-primary btn-sm rounded-pill fw-semibold flex-grow-1"
              onClick={onNextStep}
            >
              {stepIndex === route.steps.length - 1 ? 'Arrived' : 'Next step'}
              <ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />
            </button>

          <button
            type="button"
            className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-flex align-items-center gap-1"
            aria-label="Exit navigation"
            onClick={onExit}
          >
            <CloseRoundedIcon sx={{ fontSize: 16 }} /> End
          </button>
        </div>

        {/* Route deviation and obstacle feedback controls */}
        <div className="d-flex gap-2 flex-wrap pt-2 border-top border-secondary border-opacity-25">
          <button
            type="button"
            className="btn btn-sm btn-outline-danger rounded-pill flex-grow-1 fw-semibold d-flex align-items-center justify-content-center gap-1"
            onClick={onCannotPassHere}
          >
            <BlockRoundedIcon sx={{ fontSize: 16 }} />
            Cannot pass here
          </button>

          {gpsStatus && <span role="status" className="small gm-muted">{gpsStatus}</span>}
        </div>
        </>}
      </div>
    </aside>
  )
}
