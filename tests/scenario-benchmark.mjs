import { readFileSync } from 'node:fs'
import {
  countOffRouteReadings,
  evaluateAndRankRoutes,
  findDuplicateObstacle,
  haversineMeters,
  pointToPolylineDistance,
} from '../src/engine/routeEvaluator.ts'

const GROUPS = ['wheelchair', 'vision', 'mobility']

export const SUMMED_WEIGHT_SETS = [
  { label: '(2,1)', impassable: 2, difficult: 1 },
  { label: '(3,1)', impassable: 3, difficult: 1 },
  { label: '(5,1)', impassable: 5, difficult: 1 },
  { label: '(10,1)', impassable: 10, difficult: 1 },
]

const FIXTURE_DATA = JSON.parse(
  readFileSync(new URL('./fixtures/huamak-corridors.json', import.meta.url), 'utf8')
)

export const CORRIDOR_FIXTURE_METADATA = FIXTURE_DATA.metadata
export const HUAMAK_CORRIDORS = FIXTURE_DATA.corridors

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function offsetLatLng(origin, northMeters, eastMeters) {
  const latRad = (origin[0] * Math.PI) / 180
  return [
    origin[0] + northMeters / 111_195,
    origin[1] + eastMeters / (111_195 * Math.cos(latRad)),
  ]
}

function addRadialGpsNoise(point, rand, minMeters = 5, maxMeters = 15) {
  const radius = minMeters + rand() * (maxMeters - minMeters)
  const angle = rand() * Math.PI * 2
  return offsetLatLng(point, Math.sin(angle) * radius, Math.cos(angle) * radius)
}

function polylineLengthMeters(polyline) {
  let total = 0
  for (let i = 0; i < polyline.length - 1; i++) {
    total += haversineMeters(polyline[i], polyline[i + 1])
  }
  return Math.round(total)
}

function pointAlongPolyline(polyline, fraction) {
  const total = polylineLengthMeters(polyline)
  if (total === 0 || polyline.length < 2) return polyline[0]
  const target = Math.max(0, Math.min(1, fraction)) * total
  let acc = 0
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i]
    const b = polyline[i + 1]
    const seg = haversineMeters(a, b)
    if (acc + seg >= target && seg > 0) {
      const t = (target - acc) / seg
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    }
    acc += seg
  }
  return polyline[polyline.length - 1]
}

function offsetPerpendicularToPolyline(polyline, fraction, lateralMeters) {
  const idx = Math.min(polyline.length - 2, Math.max(0, Math.floor(fraction * (polyline.length - 1))))
  const a = polyline[idx]
  const b = polyline[idx + 1]
  const base = pointAlongPolyline(polyline, fraction)
  const latRad = (base[0] * Math.PI) / 180
  const dx = (b[1] - a[1]) * Math.cos(latRad)
  const dy = b[0] - a[0]
  const norm = Math.hypot(dx, dy) || 1
  // Perpendicular unit vector (-dy, dx) in (east, north)
  const east = (-dy / norm) * lateralMeters
  const north = (dx / norm) * lateralMeters
  return offsetLatLng(base, north, east)
}

function makeRouteFromPolyline(id, polyline, distanceOverride, provider = 'google_baseline', campus = 'huamak') {
  const distanceMeters = Math.round(distanceOverride ?? polylineLengthMeters(polyline))
  return {
    id,
    name: `Route ${id}`,
    campus,
    originId: `${id}-origin`,
    destinationId: `${id}-dest`,
    provider,
    providerLabel: provider === 'google_baseline' ? 'Google Routes' : 'openrouteservice',
    distanceMeters,
    durationMinutes: Math.max(1, Math.round(distanceMeters / 70)),
    polyline,
    steps: [],
  }
}

function makeObstacle({
  id,
  coords,
  type = 'Stairs without ramp',
  duration = 'temporary',
  pathContext,
  reports,
  adminVerified = false,
  campus = 'huamak',
}) {
  return {
    id,
    campus,
    title: id,
    locationName: 'Synthetic Hua Mak corridor',
    coords,
    type,
    duration,
    ...(pathContext ? { pathContext } : {}),
    tags: [],
    reports,
    stillThereCount: 0,
    clearedCount: 0,
    clearedByGroups: [],
    adminVerified,
    archived: false,
    expired: false,
    updatedAt: '2026-12-11T10:00:00.000Z',
  }
}

function impactsFor(overrides) {
  return {
    wheelchair: 'passable',
    vision: 'passable',
    mobility: 'passable',
    ...overrides,
  }
}

function makeReport(reporterId, group, level, reporterGroup = group) {
  return {
    id: `rep-${reporterId}-${group}-${level}`,
    reporterId,
    reporterName: reporterId,
    reporterGroup,
    timestamp: '2026-12-11T09:00:00.000Z',
    impacts: impactsFor({ [group]: level }),
    description: `Simulated ${level} report`,
  }
}

/**
 * Generates 108 labeled synthetic scenarios (36 per needs group) using multi-segment
 * Hua Mak corridor fixtures (not recorded field GPS traces).
 * Includes adversarial GPS noise (±5–18 m), false-blocker minority reports,
 * cold-start (0 reports), parallel ambiguous corridors, and >2.5x hard detour cap cases.
 */
export function buildRoutingScenarios(seed = 20261211) {
  const rand = mulberry32(seed)
  const templates = [
    'clear_detour_within_limit',
    'clear_detour_within_limit',
    'clear_detour_within_limit',
    'clear_detour_within_limit',
    'detour_over_soft_limit',
    'detour_over_soft_limit',
    'detour_over_soft_limit',
    'detour_over_hard_cap',
    'detour_over_hard_cap',
    'detour_over_hard_cap',
    'avoidance_fallback',
    'avoidance_fallback',
    'avoidance_fallback',
    'difficult_vs_blocker',
    'difficult_vs_blocker',
    'difficult_vs_blocker',
    'difficult_vs_blocker',
    'minority_conflict',
    'minority_conflict',
    'minority_conflict',
    'gps_noise_blocker',
    'gps_noise_blocker',
    'gps_noise_blocker',
    'gps_noise_blocker',
    'false_blocker_minority',
    'false_blocker_minority',
    'false_blocker_minority',
    'cold_start_hidden',
    'cold_start_hidden',
    'cold_start_hidden',
    'cold_start_clear',
    'cold_start_clear',
    'parallel_ambiguous',
    'parallel_ambiguous',
    'group_specific_passable',
    'group_specific_passable',
  ]

  const scenarios = []
  let seq = 1
  let corridorIdx = 0

  for (const group of GROUPS) {
    const otherGroup = GROUPS.find((g) => g !== group)
    let difficultCaseIndex = 0
    for (const kind of templates) {
      const corridor = HUAMAK_CORRIDORS[corridorIdx % HUAMAK_CORRIDORS.length]
      corridorIdx++
      const baseLen = polylineLengthMeters(corridor.primary)
      const altGeomLen = polylineLengthMeters(corridor.alternative)
      const avoidGeomLen = polylineLengthMeters(corridor.avoidance)
      const id = `SCN-${String(seq++).padStart(3, '0')}`
      const primaryMid = pointAlongPolyline(corridor.primary, 0.45 + (rand() - 0.5) * 0.16)
      const altMid = pointAlongPolyline(corridor.alternative, 0.5)

      let candidates = []
      let obstacles = []
      let groundTruthBlocked = new Set()

      if (kind === 'clear_detour_within_limit') {
        const altLen = Math.min(Math.round(baseLen * 1.42), Math.max(Math.round(baseLen * 1.12), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = [
          makeObstacle({
            id: `${id}-obs`,
            coords: addRadialGpsNoise(primaryMid, rand, 1, 7),
            pathContext: 'ground_sidewalk',
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
        ]
      } else if (kind === 'detour_over_soft_limit') {
        const altLen = Math.round(baseLen * (1.58 + rand() * 0.45))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = [
          makeObstacle({
            id: `${id}-obs`,
            coords: addRadialGpsNoise(primaryMid, rand, 1, 7),
            pathContext: 'stairs',
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
        ]
      } else if (kind === 'detour_over_hard_cap') {
        const hardLen = Math.max(
          polylineLengthMeters(corridor.longDetourOverCap),
          Math.round(baseLen * (2.6 + rand() * 0.4))
        )
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.longDetourOverCap, hardLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = [
          makeObstacle({
            id: `${id}-obs`,
            coords: primaryMid,
            pathContext: 'stairs',
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
        ]
      } else if (kind === 'avoidance_fallback') {
        const altLen = Math.max(Math.round(baseLen * 1.15), altGeomLen)
        const avoidLen = Math.min(Math.round(baseLen * 2.1), Math.max(Math.round(baseLen * 1.3), avoidGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
          makeRouteFromPolyline('AVOID', corridor.avoidance, avoidLen, 'ors_avoid'),
        ]
        groundTruthBlocked.add('A')
        groundTruthBlocked.add('B')
        obstacles = [
          makeObstacle({
            id: `${id}-obs-a`,
            coords: primaryMid,
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
          makeObstacle({
            id: `${id}-obs-b`,
            coords: altMid,
            reports: [makeReport('u3', group, 'impassable')],
          }),
        ]
      } else if (kind === 'difficult_vs_blocker') {
        // Vary difficult count across [2, 3, 4, 6] so weight sets (2,1), (3,1), (5,1), (10,1) show distinct trade-offs
        const diffCounts = [2, 3, 4, 6]
        const numDiff = diffCounts[difficultCaseIndex % diffCounts.length]
        difficultCaseIndex++
        const altLen = Math.min(Math.round(baseLen * 1.35), Math.max(Math.round(baseLen * 1.12), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        const diffFractions = Array.from({ length: numDiff }, (_, i) => (i + 1) / (numDiff + 1))
        obstacles = [
          makeObstacle({
            id: `${id}-blocker`,
            coords: primaryMid,
            pathContext: 'stairs',
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
          ...diffFractions.map((frac, idx) =>
            makeObstacle({
              id: `${id}-diff-${idx}`,
              coords: pointAlongPolyline(corridor.alternative, frac),
              type: 'Uneven or broken sidewalk',
              pathContext: 'ground_sidewalk',
              reports: [makeReport(`d${idx}`, group, 'difficult')],
            })
          ),
        ]
      } else if (kind === 'minority_conflict') {
        const altLen = Math.min(Math.round(baseLen * 1.4), Math.max(Math.round(baseLen * 1.15), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = [
          makeObstacle({
            id: `${id}-minority`,
            coords: primaryMid,
            reports: [
              makeReport('u1', group, 'impassable'),
              makeReport('u2', group, 'passable'),
              makeReport('u3', group, 'passable'),
            ],
          }),
        ]
      } else if (kind === 'gps_noise_blocker') {
        // Realistic urban GPS pin drift (5-19 m): pins drifting > 15 m miss the buffer -> realistic missed blocker!
        const altLen = Math.min(Math.round(baseLen * 1.4), Math.max(Math.round(baseLen * 1.12), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        const lateralShift = (rand() < 0.5 ? -1 : 1) * (5 + rand() * 14)
        obstacles = [
          makeObstacle({
            id: `${id}-noisy`,
            coords: offsetPerpendicularToPolyline(corridor.primary, 0.5, lateralShift),
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
        ]
      } else if (kind === 'false_blocker_minority') {
        // Ground truth is CLEAR, but 1 erroneous/malicious impassable report exists on A
        const altLen = Math.min(Math.round(baseLen * 1.4), Math.max(Math.round(baseLen * 1.15), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        obstacles = [
          makeObstacle({
            id: `${id}-false`,
            coords: primaryMid,
            reports: [makeReport('u1', group, 'impassable')],
          }),
        ]
      } else if (kind === 'cold_start_hidden') {
        // 0 reports in buffer, but primary is blocked in ground truth (cold-start blind spot)
        const altLen = Math.min(Math.round(baseLen * 1.38), Math.max(Math.round(baseLen * 1.15), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = []
      } else if (kind === 'cold_start_clear') {
        // 0 reports in buffer and both routes clear
        const altLen = Math.min(Math.round(baseLen * 1.38), Math.max(Math.round(baseLen * 1.12), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        obstacles = []
      } else if (kind === 'parallel_ambiguous') {
        const parallelLen = Math.round(baseLen * 1.06)
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.parallelNearPrimary, parallelLen),
        ]
        groundTruthBlocked.add('A')
        obstacles = [
          makeObstacle({
            id: `${id}-parallel`,
            coords: pointAlongPolyline(corridor.primary, 0.5),
            pathContext: 'stairs',
            reports: [makeReport('u1', group, 'impassable'), makeReport('u2', group, 'impassable')],
          }),
        ]
      } else {
        // group_specific_passable
        const altLen = Math.min(Math.round(baseLen * 1.38), Math.max(Math.round(baseLen * 1.18), altGeomLen))
        candidates = [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ]
        obstacles = [
          makeObstacle({
            id: `${id}-other-group`,
            coords: primaryMid,
            reports: [makeReport('u1', otherGroup, 'impassable'), makeReport('u2', otherGroup, 'impassable')],
          }),
        ]
      }

      scenarios.push({ id, corridorId: corridor.id, group, kind, candidates, obstacles, groundTruthBlocked })
    }
  }

  return scenarios
}

/**
 * Multi-weight additive baseline: evaluates linear summed-score ranking across
 * (impassable, difficult) weight pairs {(2,1), (3,1), (5,1), (10,1)}.
 */
export function pickSummedScoreRoute(candidates, obstacles, group, weights = { impassable: 3, difficult: 1 }) {
  const baselineOnly = candidates.filter((c) => c.provider !== 'ors_avoid')
  const pool = baselineOnly.length ? baselineOnly : candidates
  const shortest = Math.min(...pool.map((c) => c.distanceMeters))
  const scored = pool.map((route) => {
    let risk = 0
    for (const obs of obstacles) {
      const dist = pointToPolylineDistance(obs.coords, route.polyline).distance
      if (dist > 15) continue
      const levels = obs.reports.map((r) => r.impacts[group])
      if (levels.includes('impassable')) risk += weights.impassable
      else if (levels.includes('difficult')) risk += weights.difficult
    }
    const distancePenalty = shortest > 0 ? ((route.distanceMeters - shortest) / shortest) * 1.5 : 0
    const cost = risk + distancePenalty
    return { route, cost }
  })
  scored.sort((a, b) => a.cost - b.cost || a.route.distanceMeters - b.route.distanceMeters)
  return scored[0].route
}

export function runRoutingBenchmark(seed = 20261211) {
  const scenarios = buildRoutingScenarios(seed)
  const makeBucket = () => ({
    total: 0,
    shortestBlocked: 0,
    summedBlockedByWeight: Object.fromEntries(SUMMED_WEIGHT_SETS.map((w) => [w.label, 0])),
    accessPathRecommended: 0,
    accessPathRecommendedBlocked: 0,
    accessPathAbstained: 0,
    hardCapAbstained: 0,
    falseDetourCount: 0,
    extraDistanceRatios: [],
  })

  const overall = makeBucket()
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g, makeBucket()]))

  for (const scenario of scenarios) {
    const shortest = [...scenario.candidates]
      .filter((c) => c.provider !== 'ors_avoid')
      .sort((a, b) => a.distanceMeters - b.distanceMeters)[0]
    const evalResult = evaluateAndRankRoutes(scenario.candidates, scenario.obstacles, scenario.group, true)
    const recommended = evalResult.routes.find((r) => r.isRecommended)

    for (const bucket of [overall, byGroup[scenario.group]]) {
      bucket.total++
      if (scenario.groundTruthBlocked.has(shortest.id)) bucket.shortestBlocked++

      for (const weights of SUMMED_WEIGHT_SETS) {
        const picked = pickSummedScoreRoute(scenario.candidates, scenario.obstacles, scenario.group, weights)
        if (scenario.groundTruthBlocked.has(picked.id)) {
          bucket.summedBlockedByWeight[weights.label]++
        }
      }

      if (!recommended) {
        bucket.accessPathAbstained++
        if (evalResult.routes[0]?.exceedsHardDetourCap) bucket.hardCapAbstained++
      } else {
        bucket.accessPathRecommended++
        if (scenario.groundTruthBlocked.has(recommended.id)) bucket.accessPathRecommendedBlocked++
        if (!scenario.groundTruthBlocked.has(shortest.id) && recommended.id !== shortest.id) {
          bucket.falseDetourCount++
        }
        bucket.extraDistanceRatios.push((recommended.distanceMeters - shortest.distanceMeters) / shortest.distanceMeters)
      }
    }
  }

  const summarize = (b) => {
    const avgExtraPct =
      b.extraDistanceRatios.length > 0
        ? (b.extraDistanceRatios.reduce((s, v) => s + v, 0) / b.extraDistanceRatios.length) * 100
        : 0
    const summedWeights = Object.fromEntries(
      SUMMED_WEIGHT_SETS.map((w) => [
        w.label,
        {
          blocked: b.summedBlockedByWeight[w.label],
          blockedRate: Number(((b.summedBlockedByWeight[w.label] / b.total) * 100).toFixed(1)),
        },
      ])
    )
    return {
      total: b.total,
      shortestBlocked: b.shortestBlocked,
      shortestBlockedRate: Number(((b.shortestBlocked / b.total) * 100).toFixed(1)),
      summed2_1Rate: summedWeights['(2,1)'].blockedRate,
      summed3_1Rate: summedWeights['(3,1)'].blockedRate,
      summed5_1Rate: summedWeights['(5,1)'].blockedRate,
      summed10_1Rate: summedWeights['(10,1)'].blockedRate,
      summedWeights,
      accessPathRecommended: b.accessPathRecommended,
      accessPathRecommendedBlocked: b.accessPathRecommendedBlocked,
      accessPathBlockedRateOnRecommended:
        b.accessPathRecommended > 0
          ? Number(((b.accessPathRecommendedBlocked / b.accessPathRecommended) * 100).toFixed(1))
          : 0,
      accessPathAbstained: b.accessPathAbstained,
      hardCapAbstained: b.hardCapAbstained,
      falseDetourCount: b.falseDetourCount,
      avgExtraDistancePct: Number(avgExtraPct.toFixed(1)),
    }
  }

  return {
    seed,
    fixtureDisclaimer: CORRIDOR_FIXTURE_METADATA.disclaimer,
    overall: summarize(overall),
    byGroup: Object.fromEntries(GROUPS.map((g) => [g, summarize(byGroup[g])])),
  }
}

/**
 * Evaluates Duplicate Report Detection on 80 labeled report pairs anchored on Hua Mak corridors
 * WITH urban GPS noise (±5–15 m) on both report pins so realistic false positives & false negatives appear.
 */
export function runDuplicateBenchmark(seed = 20261211) {
  const rand = mulberry32(seed + 37)
  const primaryType = 'Stairs without ramp'
  const otherTypes = ['Missing curb ramp', 'Sidewalk obstruction / vendor']

  let tp = 0
  let fp = 0
  let fn = 0
  let tn = 0

  for (let i = 0; i < 80; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const anchor = pointAlongPolyline(corridor.primary, 0.25 + (i % 5) * 0.12)
    const isSamePhysical = i < 40
    const sameType = isSamePhysical ? true : i < 65
    const trueSeparationMeters = isSamePhysical
      ? rand() * 6 // same physical obstacle (0-6 m footprint)
      : 21 + rand() * 45 // distinct obstacle (21-66 m away)

    const existingCoords = addRadialGpsNoise(anchor, rand, 5, 13)
    const secondTrueAnchor = offsetLatLng(anchor, trueSeparationMeters, 0)
    const submittedCoords = addRadialGpsNoise(secondTrueAnchor, rand, 5, 13)

    const existing = makeObstacle({
      id: `dup-ref-${i}`,
      coords: existingCoords,
      type: primaryType,
      reports: [makeReport('u1', 'wheelchair', 'impassable')],
    })
    const submittedType = sameType ? primaryType : otherTypes[i % otherTypes.length]
    const truth = isSamePhysical && sameType
    const predicted = Boolean(findDuplicateObstacle(submittedCoords, submittedType, [existing]))

    if (truth && predicted) tp++
    else if (!truth && predicted) fp++
    else if (truth && !predicted) fn++
    else tn++
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0

  return {
    seed,
    totalPairs: tp + fp + fn + tn,
    tp,
    fp,
    fn,
    tn,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    f1: Number((f1 * 100).toFixed(1)),
  }
}

/**
 * Generates noisy 3-reading GPS traces projected against real Hua Mak multi-segment corridors.
 * Includes borderline off-route distances (46-85 m), urban GPS noise (5-15 m),
 * multipath urban-canyon drift, poor accuracy readings (28-55 m), and transient spikes.
 */
function buildNoisyDeviationTraces(seed = 20261211) {
  const rand = mulberry32(seed + 99)
  const traces = []

  // 30 true off-route traces (lateral offset 48..88 m + 5..15 m GPS noise)
  for (let i = 0; i < 30; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const baseOffset = 48 + rand() * 40
    const side = rand() < 0.5 ? -1 : 1
    const readings = [0.25, 0.5, 0.75].map((frac) => {
      const truePt = offsetPerpendicularToPolyline(corridor.primary, frac, side * baseOffset)
      const noisyPt = addRadialGpsNoise(truePt, rand, 5, 15)
      const dist = pointToPolylineDistance(noisyPt, corridor.primary).distance
      const acc = Math.round(6 + rand() * 14) // 6..20 m reported GPS accuracy
      return [dist, acc]
    })
    traces.push({ expectedAlert: true, kind: 'true_off_route', readings })
  }

  // 24 on-route traces with normal 5..15 m GPS noise
  for (let i = 0; i < 24; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const readings = [0.2, 0.5, 0.8].map((frac) => {
      const truePt = pointAlongPolyline(corridor.primary, frac)
      const noisyPt = addRadialGpsNoise(truePt, rand, 5, 15)
      const dist = pointToPolylineDistance(noisyPt, corridor.primary).distance
      const acc = Math.round(5 + rand() * 12)
      return [dist, acc]
    })
    traces.push({ expectedAlert: false, kind: 'on_route_noisy', readings })
  }

  // 6 urban-canyon persistent multipath drift traces (pedestrian is on route, GPS drifts 44..62 m with optimistic accuracy 7..13 m)
  for (let i = 0; i < 6; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const drift = 44 + rand() * 18
    const readings = [0.25, 0.5, 0.75].map((frac) => {
      const driftedPt = offsetPerpendicularToPolyline(corridor.primary, frac, drift)
      const noisyPt = addRadialGpsNoise(driftedPt, rand, 2, 6)
      const dist = pointToPolylineDistance(noisyPt, corridor.primary).distance
      const acc = Math.round(7 + rand() * 6)
      return [dist, acc]
    })
    traces.push({ expectedAlert: false, kind: 'urban_canyon_drift', readings })
  }

  // 10 poor-GPS traces (reported accuracy 28..55 m -> filtered out by accuracy > 25 m guard)
  for (let i = 0; i < 10; i++) {
    const acc = Math.round(28 + rand() * 27)
    traces.push({
      expectedAlert: false,
      kind: 'poor_accuracy',
      readings: [
        [75 + rand() * 20, acc],
        [80 + rand() * 20, acc],
        [85 + rand() * 20, acc],
      ],
    })
  }

  // 10 transient spike traces (2 off-route readings then back on route)
  for (let i = 0; i < 10; i++) {
    traces.push({
      expectedAlert: false,
      kind: 'transient_spike',
      readings: [
        [68 + rand() * 15, 8],
        [72 + rand() * 15, 8],
        [8 + rand() * 8, 8],
      ],
    })
  }

  return traces
}

export function runDeviationBenchmark(seed = 20261211, thresholdMeters = 40) {
  const traces = buildNoisyDeviationTraces(seed)
  let tp = 0
  let fp = 0
  let fn = 0
  let tn = 0

  for (const trace of traces) {
    let count = 0
    let alerted = false
    for (const [dist, acc] of trace.readings) {
      count = countOffRouteReadings(count, dist, acc, thresholdMeters)
      if (count >= 3) alerted = true
    }
    if (trace.expectedAlert && alerted) tp++
    else if (!trace.expectedAlert && alerted) fp++
    else if (trace.expectedAlert && !alerted) fn++
    else tn++
  }

  const tpr = tp + fn > 0 ? tp / (tp + fn) : 0
  const far = fp + tn > 0 ? fp / (fp + tn) : 0
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1
  const f1 = precision + tpr > 0 ? (2 * precision * tpr) / (precision + tpr) : 0

  return {
    seed,
    thresholdMeters,
    totalTraces: traces.length,
    tp,
    fp,
    fn,
    tn,
    truePositiveRate: Number((tpr * 100).toFixed(1)),
    falseAlarmRate: Number((far * 100).toFixed(1)),
    f1: Number((f1 * 100).toFixed(1)),
  }
}

/**
 * Sensitivity analysis under fixed-seed urban GPS noise (5-15 m) on Hua Mak multi-segment corridors:
 * 1) ROUTE_BUFFER_METERS ∈ {10, 15, 20}
 * 2) DEVIATION_THRESHOLD_METERS ∈ {30, 40, 50}
 * 3) LENGTH_RATIO_LIMIT ∈ {1.3, 1.5, 1.8}
 */
export function runSensitivityAnalysis(seed = 20261211) {
  // 1) Sweep ROUTE_BUFFER_METERS ∈ {10, 15, 20}
  const bufferRand = mulberry32(seed + 501)
  const bufferCases = []
  for (let i = 0; i < 60; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const baseLen = polylineLengthMeters(corridor.primary)
    const altLen = Math.min(Math.round(baseLen * 1.4), Math.max(Math.round(baseLen * 1.15), polylineLengthMeters(corridor.alternative)))
    const trueBlockedOnA = i < 40
    if (trueBlockedOnA) {
      // True obstacle on A with lateral urban GPS drift (5-15 m typical + occasional 15-19 m urban-canyon drift)
      const lateralErr = (bufferRand() < 0.5 ? -1 : 1) * (5 + bufferRand() * (i % 4 === 0 ? 14 : 10))
      const noisyCoords = offsetPerpendicularToPolyline(corridor.primary, 0.5, lateralErr)
      bufferCases.push({
        trueBlockedOnA: true,
        candidates: [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ],
        obstacles: [
          makeObstacle({
            id: `sens-buf-true-${i}`,
            coords: noisyCoords,
            reports: [makeReport('u1', 'wheelchair', 'impassable'), makeReport('u2', 'wheelchair', 'impassable')],
          }),
        ],
      })
    } else {
      // Obstacle physically on a side-lane 16-24 m off A (not on A), shifted by 5-15 m GPS noise
      const sideLanePt = offsetPerpendicularToPolyline(corridor.primary, 0.5, 16 + bufferRand() * 8)
      const noisyCoords = addRadialGpsNoise(sideLanePt, bufferRand, 5, 15)
      bufferCases.push({
        trueBlockedOnA: false,
        candidates: [
          makeRouteFromPolyline('A', corridor.primary, baseLen),
          makeRouteFromPolyline('B', corridor.alternative, altLen),
        ],
        obstacles: [
          makeObstacle({
            id: `sens-buf-off-${i}`,
            coords: noisyCoords,
            reports: [makeReport('u1', 'wheelchair', 'impassable'), makeReport('u2', 'wheelchair', 'impassable')],
          }),
        ],
      })
    }
  }

  const routeBuffer = [10, 15, 20].map((bufferMeters) => {
    let blockedTotal = 0
    let missedBlockers = 0
    let clearTotal = 0
    let falseMatches = 0
    for (const c of bufferCases) {
      const res = evaluateAndRankRoutes(c.candidates, c.obstacles, 'wheelchair', true, {
        routeBufferMeters: bufferMeters,
      })
      const routeA = res.routes.find((r) => r.id === 'A')
      const matchedA = Boolean(routeA && routeA.impassableConfirmed + routeA.impassableUnverified > 0)
      if (c.trueBlockedOnA) {
        blockedTotal++
        if (!matchedA) missedBlockers++
      } else {
        clearTotal++
        if (matchedA) falseMatches++
      }
    }
    return {
      bufferMeters,
      missedBlockers,
      missedBlockerRate: Number(((missedBlockers / blockedTotal) * 100).toFixed(1)),
      falseMatches,
      falseMatchRate: Number(((falseMatches / clearTotal) * 100).toFixed(1)),
    }
  })

  // 2) Sweep DEVIATION_THRESHOLD_METERS ∈ {30, 40, 50}
  const deviationThreshold = [30, 40, 50].map((thresholdMeters) => {
    const res = runDeviationBenchmark(seed, thresholdMeters)
    return {
      thresholdMeters,
      tp: res.tp,
      fp: res.fp,
      fn: res.fn,
      truePositiveRate: res.truePositiveRate,
      falseAlarmRate: res.falseAlarmRate,
      f1: res.f1,
    }
  })

  // 3) Sweep LENGTH_RATIO_LIMIT ∈ {1.3, 1.5, 1.8}
  const ratioRand = mulberry32(seed + 809)
  const ratioCases = []
  for (let i = 0; i < 60; i++) {
    const corridor = HUAMAK_CORRIDORS[i % HUAMAK_CORRIDORS.length]
    const baseLen = polylineLengthMeters(corridor.primary)
    const ratioB = 1.15 + ratioRand() * 0.85 // 1.15x .. 2.00x
    const ratioC = 1.1 + ratioRand() * 0.35 // shorter alternative with 2 difficult sections
    const scenarioBlockedA = i < 35
    const noisyMidA = addRadialGpsNoise(pointAlongPolyline(corridor.primary, 0.5), ratioRand, 5, 12)
    ratioCases.push({
      scenarioBlockedA,
      candidates: [
        makeRouteFromPolyline('A', corridor.primary, baseLen),
        makeRouteFromPolyline('B', corridor.alternative, Math.round(baseLen * ratioB)),
        makeRouteFromPolyline('C', corridor.avoidance, Math.round(baseLen * ratioC), 'ors_wheelchair'),
      ],
      obstacles: scenarioBlockedA
        ? [
            makeObstacle({
              id: `sens-len-a-${i}`,
              coords: noisyMidA,
              reports: [makeReport('u1', 'wheelchair', 'impassable'), makeReport('u2', 'wheelchair', 'impassable')],
            }),
            makeObstacle({
              id: `sens-len-c-${i}`,
              coords: pointAlongPolyline(corridor.avoidance, 0.5),
              type: 'Uneven or broken sidewalk',
              reports: [makeReport('u3', 'wheelchair', 'difficult')],
            }),
          ]
        : [
            makeObstacle({
              id: `sens-len-a-diff-${i}`,
              coords: noisyMidA,
              type: 'Uneven or broken sidewalk',
              reports: [makeReport('u1', 'wheelchair', 'difficult')],
            }),
            makeObstacle({
              id: `sens-len-c-diff-${i}`,
              coords: pointAlongPolyline(corridor.avoidance, 0.5),
              type: 'Uneven or broken sidewalk',
              reports: [makeReport('u2', 'wheelchair', 'difficult')],
            }),
          ],
    })
  }

  const lengthRatioLimit = [1.3, 1.5, 1.8].map((limit) => {
    let withinSoftCount = 0
    let zeroDifficultPicks = 0
    const extraRatios = []
    for (const c of ratioCases) {
      const res = evaluateAndRankRoutes(c.candidates, c.obstacles, 'wheelchair', false, {
        lengthRatioLimit: limit,
      })
      const best = res.routes[0]
      if (best.withinLengthLimit) withinSoftCount++
      if (best.difficultCount === 0 && best.impassableConfirmed + best.impassableUnverified === 0) {
        zeroDifficultPicks++
      }
      extraRatios.push((best.distanceMeters - res.shortestDistanceMeters) / res.shortestDistanceMeters)
    }
    const avgExtraDistancePct =
      (extraRatios.reduce((s, v) => s + v, 0) / extraRatios.length) * 100
    return {
      lengthRatioLimit: limit,
      withinSoftLimitRate: Number(((withinSoftCount / ratioCases.length) * 100).toFixed(1)),
      cleanZeroDifficultRate: Number(((zeroDifficultPicks / ratioCases.length) * 100).toFixed(1)),
      avgExtraDistancePct: Number(avgExtraDistancePct.toFixed(1)),
    }
  })

  return {
    seed,
    gpsNoiseRangeMeters: '5-15 m (synthetic urban GPS noise)',
    routeBuffer,
    deviationThreshold,
    lengthRatioLimit,
  }
}

if (import.meta.url === `file:///${process.argv[1].replaceAll('\\', '/')}`) {
  const routing = runRoutingBenchmark()
  const duplicate = runDuplicateBenchmark()
  const deviation = runDeviationBenchmark()
  const sensitivity = runSensitivityAnalysis()

  console.log('=== AccessPath Synthetic Algorithm & Sensitivity Evaluation (Seed:', routing.seed, ') ===')
  console.log('Fixture note:', routing.fixtureDisclaimer)

  const routingRows = Object.fromEntries(
    Object.entries({ overall: routing.overall, ...routing.byGroup }).map(([k, v]) => [
      k,
      {
        total: v.total,
        shortestBlkPct: v.shortestBlockedRate,
        'sum(2,1)Pct': v.summed2_1Rate,
        'sum(3,1)Pct': v.summed3_1Rate,
        'sum(5,1)Pct': v.summed5_1Rate,
        'sum(10,1)Pct': v.summed10_1Rate,
        apRec: v.accessPathRecommended,
        apRecBlkPct: v.accessPathBlockedRateOnRecommended,
        abstained: v.accessPathAbstained,
        hardCapAbs: v.hardCapAbstained,
        falseDetour: v.falseDetourCount,
        extraDistPct: v.avgExtraDistancePct,
      },
    ])
  )

  console.log('\n1) Route Evaluation (108 synthetic Hua Mak multi-segment scenarios: 36/group)')
  console.table(routingRows)

  console.log('\n2) Duplicate Report Detection (80 noisy pairs, ±5–13 m GPS noise)')
  console.table([duplicate])

  console.log('\n3) Route Deviation Detection (80 noisy Hua Mak traces, ±5–15 m GPS noise)')
  console.table([deviation])

  console.log('\n4) Sensitivity Analysis — ROUTE_BUFFER_METERS ∈ {10, 15, 20} under 5–15 m GPS noise')
  console.table(sensitivity.routeBuffer)

  console.log('\n5) Sensitivity Analysis — DEVIATION_THRESHOLD_METERS ∈ {30, 40, 50} under 5–15 m GPS noise')
  console.table(sensitivity.deviationThreshold)

  console.log('\n6) Sensitivity Analysis — LENGTH_RATIO_LIMIT ∈ {1.3, 1.5, 1.8} under 5–15 m GPS noise')
  console.table(sensitivity.lengthRatioLimit)
}
