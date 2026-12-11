import { currentVotes, blockerVotes } from './impactPolicy.ts'
import type {
  CandidateRoute,
  EvaluatedRoute,
  ImpactLevel,
  LatLng,
  MatchedObstacle,
  NeedsGroupId,
  NewObstacleSubmission,
  Obstacle,
  ObstacleCategory,
  ObstacleTag,
  PathContext,
  RouteEvaluationResult,
  TrustStatus,
} from '../types/accesspath'

const EARTH_RADIUS_M = 6371000
export const ROUTE_BUFFER_METERS = 15
export const DUPLICATE_RADIUS_METERS = 20
export const LENGTH_RATIO_LIMIT = 1.5
export const MAX_HARD_DETOUR_RATIO = 2.5
export const DEVIATION_THRESHOLD_METERS = 40
export const PERMANENT_ADMIN_CLEAR_K = 3

const IMPACT_RANK: Record<ImpactLevel, number> = {
  passable: 0,
  difficult: 1,
  impassable: 2,
}

const RANK_TO_IMPACT: ImpactLevel[] = ['passable', 'difficult', 'impassable']

export const IMPACT_LABELS: Record<ImpactLevel, string> = {
  passable: 'Passable',
  difficult: 'Difficult',
  impassable: 'Cannot pass',
}

export const TRUST_LABELS: Record<TrustStatus, string> = {
  confirmed: 'Confirmed',
  unverified: 'Unverified',
  needs_recheck: 'Needs re-check',
  removed: 'Archived',
}

export const TAG_LABELS: Record<ObstacleTag, string> = {
  tactile_blocked: 'Tactile paving broken/blocked',
  no_curb_ramp: 'No curb ramp',
  no_audible_crossing: 'Crossing without audible signal',
  stairs_no_ramp: 'Stairs without ramp',
  uneven_surface: 'Uneven / cracked pavement',
  narrow_sidewalk: 'Narrow passage (< 90 cm)',
  construction: 'Active construction',
}

export const PATH_CONTEXT_LABELS: Record<PathContext, string> = {
  ground_sidewalk: 'Ground-level sidewalk',
  stairs: 'Stairs / steps',
  ramp: 'Ramp / sloped walkway',
  overpass_bridge: 'Overpass / footbridge',
  indoor_upper_floor: 'Indoor / upper floor',
  crossing: 'Street crossing',
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const lat1 = toRad(a[0])
  const lat2 = toRad(b[0])

  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

function projectToMeters(origin: LatLng, p: LatLng): [number, number] {
  const latRad = (origin[0] * Math.PI) / 180
  const x = (p[1] - origin[1]) * (Math.PI / 180) * EARTH_RADIUS_M * Math.cos(latRad)
  const y = (p[0] - origin[0]) * (Math.PI / 180) * EARTH_RADIUS_M
  return [x, y]
}

export function pointToPolylineDistance(point: LatLng, polyline: LatLng[]) {
  if (polyline.length === 0) return { distance: Infinity, progress: 0, nearest: point }
  if (polyline.length === 1) return { distance: haversineMeters(point, polyline[0]), progress: 0, nearest: polyline[0] }

  let bestDist = Infinity
  let nearest = polyline[0]
  let bestProgress = 0
  let accumulated = 0

  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i]
    const b = polyline[i + 1]
    const [ax, ay] = [0, 0]
    const [bx, by] = projectToMeters(a, b)
    const [px, py] = projectToMeters(a, point)

    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq))

    const cx = ax + t * dx
    const cy = ay + t * dy
    const dist = Math.hypot(px - cx, py - cy)
    const segLen = Math.hypot(dx, dy)

    if (dist < bestDist) {
      nearest = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
      bestDist = dist
      bestProgress = accumulated + t * segLen
    }
    accumulated += segLen
  }

  return { distance: bestDist, progress: bestProgress, nearest }
}

export function countOffRouteReadings(
  previous: number,
  distanceMeters: number,
  accuracyMeters: number,
  thresholdMeters = DEVIATION_THRESHOLD_METERS
): number {
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(accuracyMeters) || accuracyMeters < 0
    || accuracyMeters > 25 || distanceMeters - accuracyMeters <= thresholdMeters) return 0
  return Math.min(3, previous + 1)
}

/**
 * Priority 1: Challenge pts (v2)
 * An active blocker takes precedence. Other impacts use the median for this group.
 * Every report counts; trust never reduces challenge.
 * Same-group reports are weighted with priority tie-breaking when median falls between two levels.
 */
export function computeChallenge(obstacle: Obstacle, group: NeedsGroupId): ImpactLevel {
  const reports = currentVotes(obstacle.reports, group)
  if (reports.some(report => report.impacts[group] === 'impassable')) return 'impassable'
  if (reports.length === 0) return 'passable'

  const values = reports
    .map((report) => IMPACT_RANK[report.impacts[group]])
    .sort((a, b) => a - b)

  const mid = Math.floor(values.length / 2)
  if (values.length % 2 === 1) {
    return RANK_TO_IMPACT[values[mid]]
  }

  // Even number of reports: prioritize the higher impact (safety-preserving) or same-group reports
  const sameGroupValues = reports
    .filter((report) => report.reporterGroup === group)
    .map((report) => IMPACT_RANK[report.impacts[group]])
    .sort((a, b) => a - b)

  if (sameGroupValues.length > 0) {
    const sgMid = Math.floor(sameGroupValues.length / 2)
    const medianRank = sameGroupValues[sgMid]
    return RANK_TO_IMPACT[Math.max(values[mid - 1], Math.min(values[mid], medianRank))]
  }

  // Safety-preserving upper median when reports conflict (e.g., 1 Passable vs 1 Impassable)
  return RANK_TO_IMPACT[values[mid]]
}

/**
 * Priority 2: Trust pts & Lifecycle status (v2)
 * Confirmed when at least two distinct reporters contributed, or an admin verified it.
 * Removal rule:
 * - Permanent obstacles NEVER auto-remove (flagged for admin review after >= K cleared).
 * - Temporary obstacles archive when cleared >= max(2, stillThere) AND (if impassable, >= 1 cleared from affected group).
 */
export function computeTrust(obstacle: Obstacle, group: NeedsGroupId): {
  status: TrustStatus
  distinctReporters: number
  trustScore: number
  needsAdminRemovalReview: boolean
} {
  const activeReports = obstacle.reports.filter(report => !report.inactive)
  const uniqueReporters = new Set(activeReports.map((r) => r.reporterId))
  const distinctReporters = uniqueReporters.size
  const hasPhoto = activeReports.some((r) => Boolean(r.photo))
  const hasSameGroupReporter = activeReports.some((r) => r.reporterGroup === group)

  const positiveSignals =
    distinctReporters +
    obstacle.stillThereCount +
    (hasSameGroupReporter ? 1 : 0) +
    (hasPhoto ? 1 : 0) +
    (obstacle.adminVerified ? 2 : 0)

  const trustScore = Math.max(0, positiveSignals - obstacle.clearedCount)

  // Check removal rule for temporary obstacles
  const clearedThreshold = Math.max(2, obstacle.stillThereCount)
  const affectedGroupCleared =
    (['wheelchair', 'vision', 'mobility'] as const).every(profile =>
      blockerVotes(obstacle.reports, profile) === 0 || obstacle.clearedByGroups.includes(profile))

  if (obstacle.archived === true || (
    obstacle.archived === undefined && obstacle.duration === 'temporary' &&
    obstacle.clearedCount >= clearedThreshold &&
    affectedGroupCleared
  )) {
    return {
      status: 'removed',
      distinctReporters,
      trustScore,
      needsAdminRemovalReview: false,
    }
  }

  const needsAdminRemovalReview =
    obstacle.duration === 'permanent' && obstacle.clearedCount >= PERMANENT_ADMIN_CLEAR_K

  if (obstacle.expired || needsAdminRemovalReview || (obstacle.clearedCount > 0 && obstacle.clearedCount >= distinctReporters)) {
    return {
      status: 'needs_recheck',
      distinctReporters,
      trustScore,
      needsAdminRemovalReview,
    }
  }

  if (obstacle.adminVerified || distinctReporters >= 2) {
    return {
      status: 'confirmed',
      distinctReporters,
      trustScore,
      needsAdminRemovalReview,
    }
  }

  return {
    status: 'unverified',
    distinctReporters,
    trustScore,
    needsAdminRemovalReview,
  }
}

export function buildRouteExplanation(
  route: Omit<EvaluatedRoute, 'rank' | 'isRecommended' | 'isFallbackOnly' | 'explanation'>,
  allRoutes: Array<Omit<EvaluatedRoute, 'rank' | 'isRecommended' | 'isFallbackOnly' | 'explanation'>>,
  group: NeedsGroupId,
  noSuitableRoute: boolean
): string {
  const groupText =
    group === 'wheelchair'
      ? 'wheelchair users'
      : group === 'vision'
        ? 'visually impaired users'
        : 'limited mobility users'

  if (route.matchedObstacles.some(match => match.ambiguousPath)) {
    return 'A report is near multiple paths. The affected path is uncertain.'
  }

  const totalImpassable = route.impassableConfirmed + route.impassableUnverified
  const hasOverCapUnblocked = allRoutes.some(
    (candidate) => candidate.exceedsHardDetourCap && candidate.impassableConfirmed + candidate.impassableUnverified === 0
  )

  if (route.exceedsHardDetourCap && totalImpassable === 0) {
    return `Unblocked detour (${route.lengthRatio.toFixed(2)}× shortest distance) exceeds the ${MAX_HARD_DETOUR_RATIO}× hard detour cap for ${groupText}. Not auto-recommended — compare this long detour against shorter routes with reported warnings and review all warnings before proceeding.`
  }

  if (noSuitableRoute) {
    if (hasOverCapUnblocked) {
      return `This shorter route has reported blockers (${route.impassableConfirmed} confirmed, ${route.impassableUnverified} unverified) for ${groupText}, while the only unblocked alternative exceeds the ${MAX_HARD_DETOUR_RATIO}× hard detour cap. Compare both options and review all warnings before proceeding.`
    }
    return `Each evaluated option has a confirmed or possible blocker for ${groupText}. Showing the option with the fewest confirmed blockers — review all warnings before proceeding.`
  }

  const otherWithBlocker = allRoutes.find(
    (candidate) =>
      candidate.id !== route.id &&
      (candidate.impassableConfirmed > 0 || candidate.impassableUnverified > 0)
  )

  if (route.provider === 'ors_avoid' && totalImpassable === 0) {
    return `Avoidance detour generated around blocked points for ${groupText} (0 impassable obstacles, ${route.difficultCount} difficult section${route.difficultCount === 1 ? '' : 's'}).`
  }

  if (totalImpassable === 0 && otherWithBlocker) {
    return `Selected for ${groupText}: avoids ${otherWithBlocker.impassableConfirmed + otherWithBlocker.impassableUnverified} impassable obstacle${otherWithBlocker.impassableConfirmed + otherWithBlocker.impassableUnverified === 1 ? '' : 's'} reported on ${otherWithBlocker.name}.`
  }

  if (totalImpassable === 0 && route.difficultCount === 0) {
    if (route.matchedObstacles.length === 0) {
      return `No active obstacle reports were found within 15 m of this route for ${groupText}. Accessibility is unverified; absence of reports does not confirm that the route is passable.`
    }
    return `No reported impassable or difficult obstacles along this route for ${groupText}. This does not confirm the route is accessible, and conditions may change on the ground.`
  }

  if (totalImpassable === 0) {
    return `No impassable points reported for ${groupText}; has ${route.difficultCount} difficult section${route.difficultCount === 1 ? '' : 's'} to watch for.`
  }

  return `Reported impassable points (${route.impassableConfirmed} confirmed, ${route.impassableUnverified} unverified) among candidate routes for ${groupText}.`
}

export interface RouteEvaluationOptions {
  routeBufferMeters?: number
  lengthRatioLimit?: number
  maxHardDetourRatio?: number
}

export function evaluateAndRankRoutes(
  candidates: CandidateRoute[],
  obstacles: Obstacle[],
  group: NeedsGroupId,
  enableAvoidanceFallback = true,
  options: RouteEvaluationOptions = {}
): RouteEvaluationResult {
  const routeBufferMeters = options.routeBufferMeters ?? ROUTE_BUFFER_METERS
  const lengthRatioLimit = options.lengthRatioLimit ?? LENGTH_RATIO_LIMIT
  const maxHardDetourRatio = options.maxHardDetourRatio ?? MAX_HARD_DETOUR_RATIO

  if (candidates.length === 0) {
    return {
      routes: [],
      allRoutesHaveImpassable: false,
      usedAvoidanceFallback: false,
      noSuitableRoute: true,
      shortestDistanceMeters: 0,
    }
  }

  const baselineCandidates = candidates.filter((c) => c.provider !== 'ors_avoid')
  const avoidanceCandidates = candidates.filter((c) => c.provider === 'ors_avoid')

  const pathMatches = new Map<Obstacle, Map<CandidateRoute, ReturnType<typeof pointToPolylineDistance>>>()
  for (const obstacle of obstacles) {
    const nearby = new Map<CandidateRoute, ReturnType<typeof pointToPolylineDistance>>()
    for (const candidate of candidates) {
      if (candidate.campus !== obstacle.campus) continue
      const projection = pointToPolylineDistance(obstacle.coords, candidate.polyline)
      if (projection.distance <= routeBufferMeters) nearby.set(candidate, projection)
    }
    pathMatches.set(obstacle, nearby)
  }

  const scoreCandidate = (candidate: CandidateRoute, shortestDistance: number) => {
    const matchedObstacles: MatchedObstacle[] = []

    for (const obstacle of obstacles) {
      if (obstacle.campus !== candidate.campus) continue
      const trust = computeTrust(obstacle, group)
      if (trust.status === 'removed') continue

      const nearby = pathMatches.get(obstacle)!
      const projection = nearby.get(candidate)
      if (projection) {
        const { distance, progress } = projection
        const ambiguousPath = [...nearby.values()].some(other => haversineMeters(other.nearest, projection.nearest) > 1)
        const challenge = computeChallenge(obstacle, group)
        matchedObstacles.push({
          obstacle,
          challenge,
          ambiguousPath,
          trustStatus: challenge === 'impassable' && trust.status === 'confirmed'
            && (ambiguousPath || blockerVotes(obstacle.reports, group) < 2) ? 'unverified' : trust.status,
          distinctReporters: trust.distinctReporters,
          trustScore: trust.trustScore,
          distanceToRouteMeters: Math.round(distance),
          orderAlongRoute: Math.round(progress),
          needsAdminRemovalReview: trust.needsAdminRemovalReview,
        })
      }
    }

    matchedObstacles.sort((a, b) => a.orderAlongRoute - b.orderAlongRoute)

    const impassableConfirmed = matchedObstacles.filter(
      (m) => m.challenge === 'impassable' && m.trustStatus === 'confirmed'
    ).length
    const impassableUnverified = matchedObstacles.filter(
      (m) => m.challenge === 'impassable' && m.trustStatus !== 'confirmed'
    ).length
    const difficultCount = matchedObstacles.filter((m) => m.challenge === 'difficult').length
    const lengthRatio = shortestDistance > 0 ? candidate.distanceMeters / shortestDistance : 1
    const withinLengthLimit = lengthRatio <= lengthRatioLimit
    const exceedsHardDetourCap = lengthRatio > maxHardDetourRatio

    return {
      ...candidate,
      matchedObstacles,
      impassableConfirmed,
      impassableUnverified,
      difficultCount,
      withinLengthLimit,
      exceedsHardDetourCap,
      lengthRatio,
    }
  }

  const baselineShortest = Math.min(...(baselineCandidates.length ? baselineCandidates : candidates).map((c) => c.distanceMeters))
  const scoredBaseline = (baselineCandidates.length ? baselineCandidates : candidates).map((c) =>
    scoreCandidate(c, baselineShortest)
  )

  const eligibleBaseline = scoredBaseline.filter((route) => route.withinLengthLimit)
  const baselineAllBlocked = eligibleBaseline.every(
    (r) => r.impassableConfirmed + r.impassableUnverified > 0
  )

  let pool = baselineAllBlocked ? scoredBaseline : eligibleBaseline
  let usedAvoidanceFallback = false

  if (baselineAllBlocked && enableAvoidanceFallback && baselineCandidates.length > 0 && avoidanceCandidates.length > 0) {
    const scoredAvoidance = avoidanceCandidates.map((c) => scoreCandidate(c, baselineShortest))
    pool = [...pool, ...scoredAvoidance]
    usedAvoidanceFallback = scoredAvoidance.length > 0
  }

  // Lexicographic ranking (v2 Step 4 + hard detour cap):
  // 1) Confirmed impassable obstacles
  // 2) Unverified impassable obstacles (still counted and warned about)
  // 3) Within hard detour cap (<= 2.5x) before routes exceeding hard detour cap
  // 4) Within soft length limit (<= 1.5x)
  // 5) Difficult obstacles
  // 6) Shorter distance within the eligible pool
  const sorted = [...pool].sort((a, b) => {
    if (a.impassableConfirmed !== b.impassableConfirmed) {
      return a.impassableConfirmed - b.impassableConfirmed
    }
    if (a.impassableUnverified !== b.impassableUnverified) {
      return a.impassableUnverified - b.impassableUnverified
    }
    if (a.exceedsHardDetourCap !== b.exceedsHardDetourCap) {
      return a.exceedsHardDetourCap ? 1 : -1
    }
    if (a.withinLengthLimit !== b.withinLengthLimit) return a.withinLengthLimit ? -1 : 1
    if (a.difficultCount !== b.difficultCount) {
      return a.difficultCount - b.difficultCount
    }
    return a.distanceMeters - b.distanceMeters
  })

  const noSuitableRoute = !sorted.some(
    (r) => r.impassableConfirmed + r.impassableUnverified === 0 && !r.exceedsHardDetourCap
  )

  const evaluated: EvaluatedRoute[] = sorted.map((route, idx) => ({
    ...route,
    rank: idx + 1,
    isRecommended: idx === 0 && !noSuitableRoute,
    isFallbackOnly: idx === 0 && noSuitableRoute,
    explanation: buildRouteExplanation(route, sorted, group, noSuitableRoute),
  }))

  return {
    routes: evaluated,
    allRoutesHaveImpassable: baselineAllBlocked,
    usedAvoidanceFallback,
    noSuitableRoute,
    shortestDistanceMeters: baselineShortest,
  }
}

export function findDuplicateObstacle(
  coords: LatLng,
  type: ObstacleCategory,
  obstacles: Obstacle[],
  radiusMeters = DUPLICATE_RADIUS_METERS
): { obstacle: Obstacle; distanceMeters: number } | null {
  let closest: { obstacle: Obstacle; distanceMeters: number } | null = null

  for (const obstacle of obstacles) {
    if (obstacle.type !== type) continue
    const dist = haversineMeters(coords, obstacle.coords)
    if (dist <= radiusMeters && (!closest || dist < closest.distanceMeters)) {
      closest = { obstacle, distanceMeters: Math.round(dist) }
    }
  }
  return closest
}

export function generateAiDraftDescription(
  input: Pick<NewObstacleSubmission, 'type' | 'locationName' | 'duration' | 'impacts' | 'tags' | 'pathContext'>
): string {
  const location = input.locationName.trim() || 'this footpath segment'
  const durationPhrase = input.duration === 'permanent' ? 'permanent' : 'temporary'
  const contextPhrase = input.pathContext ? ` (${PATH_CONTEXT_LABELS[input.pathContext].toLowerCase()})` : ''

  const affectedParts: string[] = []
  if (input.impacts.wheelchair !== 'passable') {
    affectedParts.push(`wheelchair users (${IMPACT_LABELS[input.impacts.wheelchair].toLowerCase()})`)
  }
  if (input.impacts.vision !== 'passable') {
    affectedParts.push(`visually impaired pedestrians (${IMPACT_LABELS[input.impacts.vision].toLowerCase()})`)
  }
  if (input.impacts.mobility !== 'passable') {
    affectedParts.push(`people with limited mobility (${IMPACT_LABELS[input.impacts.mobility].toLowerCase()})`)
  }

  const impactSentence =
    affectedParts.length > 0
      ? `Reported impact: ${affectedParts.join(', ')}.`
      : 'No difficulty was selected for the three groups.'

  const tagSentence =
    input.tags.length > 0
      ? ` Key details: ${input.tags.map((tag) => TAG_LABELS[tag].toLowerCase()).join('; ')}.`
      : ''

  return `${input.type} reported near ${location}${contextPhrase}, marked as ${durationPhrase}. ${impactSentence}${tagSentence}`
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`
  }
  return `${Math.round(meters)} m`
}
