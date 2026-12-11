import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  buildRouteExplanation,
  computeChallenge,
  computeTrust,
  evaluateAndRankRoutes,
  findDuplicateObstacle,
  formatDistance,
  generateAiDraftDescription,
  haversineMeters,
  MAX_HARD_DETOUR_RATIO,
  PATH_CONTEXT_LABELS,
  pointToPolylineDistance,
} from '../src/engine/routeEvaluator.ts'
import { blockerVotes, currentVotes } from '../src/engine/impactPolicy.ts'

const pt = (northM = 0, eastM = 0) => [
  13.756 + northM / 111_195,
  100.629 + eastM / (111_195 * Math.cos((13.756 * Math.PI) / 180)),
]

function makeReport(overrides = {}) {
  return {
    id: overrides.id ?? 'r1',
    reporterId: overrides.reporterId ?? 'u1',
    reporterName: overrides.reporterName ?? 'User 1',
    reporterGroup: overrides.reporterGroup ?? 'wheelchair',
    reportedGroups: overrides.reportedGroups,
    timestamp: overrides.timestamp ?? '2026-12-08T10:00:00.000Z',
    impacts: {
      wheelchair: 'passable',
      vision: 'passable',
      mobility: 'passable',
      ...(overrides.impacts ?? {}),
    },
    description: overrides.description ?? 'Test report',
    photo: overrides.photo,
    inactive: overrides.inactive,
  }
}

function makeObstacle(overrides = {}) {
  return {
    id: overrides.id ?? 'obs-1',
    campus: overrides.campus ?? 'huamak',
    title: overrides.title ?? 'Test obstacle',
    locationName: overrides.locationName ?? 'Gate 1',
    coords: overrides.coords ?? pt(0, 50),
    type: overrides.type ?? 'Stairs without ramp',
    duration: overrides.duration ?? 'permanent',
    pathContext: overrides.pathContext,
    tags: overrides.tags ?? [],
    reports: overrides.reports ?? [makeReport({ impacts: { wheelchair: 'impassable' } })],
    stillThereCount: overrides.stillThereCount ?? 0,
    clearedCount: overrides.clearedCount ?? 0,
    clearedByGroups: overrides.clearedByGroups ?? [],
    adminVerified: overrides.adminVerified ?? false,
    archived: overrides.archived,
    expired: overrides.expired ?? false,
    updatedAt: overrides.updatedAt ?? '2026-12-08T10:00:00.000Z',
  }
}

function makeRoute(id, northM, distanceMeters, overrides = {}) {
  return {
    id,
    name: overrides.name ?? `Route ${id}`,
    campus: overrides.campus ?? 'huamak',
    provider: overrides.provider ?? 'google_baseline',
    distanceMeters,
    durationMinutes: 5,
    polyline: overrides.polyline ?? [pt(northM, 0), pt(northM, 100)],
    steps: [],
  }
}

describe('Geometry helpers: haversineMeters and pointToPolylineDistance', () => {
  test('haversineMeters returns ~0 for identical coordinates and accurate meter distance', () => {
    assert.equal(haversineMeters(pt(0, 0), pt(0, 0)), 0)
    const d = haversineMeters(pt(0, 0), pt(100, 0))
    assert.ok(Math.abs(d - 100) < 1, `Expected ~100 m, got ${d}`)
  })

  test('pointToPolylineDistance handles empty, single-point, mid-segment and endpoint projections', () => {
    assert.equal(pointToPolylineDistance(pt(0, 0), []).distance, Infinity)

    const single = pointToPolylineDistance(pt(10, 0), [pt(0, 0)])
    assert.ok(Math.abs(single.distance - 10) < 0.5)
    assert.equal(single.progress, 0)

    const mid = pointToPolylineDistance(pt(10, 50), [pt(0, 0), pt(0, 100)])
    assert.ok(Math.abs(mid.distance - 10) < 0.5)
    assert.ok(Math.abs(mid.progress - 50) < 1)

    const beyondEnd = pointToPolylineDistance(pt(0, 130), [pt(0, 0), pt(0, 100)])
    assert.ok(Math.abs(beyondEnd.distance - 30) < 1)
    assert.ok(Math.abs(beyondEnd.progress - 100) < 1)
  })
})

describe('Priority 1: impactPolicy & computeChallenge', () => {
  test('empty or all-inactive reports return passable', () => {
    assert.equal(computeChallenge(makeObstacle({ reports: [] }), 'wheelchair'), 'passable')
    const inactive = makeObstacle({
      reports: [makeReport({ inactive: true, impacts: { wheelchair: 'impassable' } })],
    })
    assert.equal(computeChallenge(inactive, 'wheelchair'), 'passable')
    assert.equal(blockerVotes(inactive.reports, 'wheelchair'), 0)
  })

  test('odd number of non-blocking reports uses median', () => {
    const obs = makeObstacle({
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { mobility: 'passable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { mobility: 'difficult' } }),
        makeReport({ id: 'r3', reporterId: 'u3', impacts: { mobility: 'difficult' } }),
      ],
    })
    assert.equal(computeChallenge(obs, 'mobility'), 'difficult')
  })

  test('even tie between passable and difficult favors same-group reporter, otherwise safety-preserving upper median', () => {
    const sameGroupPassable = makeObstacle({
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', reporterGroup: 'vision', impacts: { vision: 'passable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', reporterGroup: 'wheelchair', impacts: { vision: 'difficult' } }),
      ],
    })
    assert.equal(computeChallenge(sameGroupPassable, 'vision'), 'passable')

    const noSameGroup = makeObstacle({
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', reporterGroup: 'wheelchair', impacts: { vision: 'passable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', reporterGroup: 'mobility', impacts: { vision: 'difficult' } }),
      ],
    })
    assert.equal(computeChallenge(noSameGroup, 'vision'), 'difficult')
  })

  test('currentVotes deduplicates per reporterId keeping the newest vote only', () => {
    const reports = [
      makeReport({ id: 'new', reporterId: 'u1', impacts: { wheelchair: 'passable' } }),
      makeReport({ id: 'old', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
    ]
    const votes = currentVotes(reports, 'wheelchair')
    assert.equal(votes.length, 1)
    assert.equal(votes[0].id, 'new')
    assert.equal(computeChallenge(makeObstacle({ reports }), 'wheelchair'), 'passable')
  })
})

describe('Priority 2: computeTrust & lifecycle status', () => {
  test('distinct reporters vs repeated same reporter', () => {
    const singleRepeated = makeObstacle({
      reports: [
        makeReport({ id: 'r2', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const trust1 = computeTrust(singleRepeated, 'wheelchair')
    assert.equal(trust1.distinctReporters, 1)
    assert.equal(trust1.status, 'unverified')

    const twoDistinct = makeObstacle({
      reports: [
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { wheelchair: 'impassable' }, photo: 'data:image/png;base64,AA==' }),
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const trust2 = computeTrust(twoDistinct, 'wheelchair')
    assert.equal(trust2.distinctReporters, 2)
    assert.equal(trust2.status, 'confirmed')
    assert.ok(trust2.trustScore >= 4) // 2 reporters + 1 sameGroup + 1 photo
  })

  test('permanent obstacles never auto-remove and flag admin review at clearedCount >= 3', () => {
    const perm = makeObstacle({
      duration: 'permanent',
      clearedCount: 3,
      clearedByGroups: ['wheelchair', 'vision', 'mobility'],
      adminVerified: true,
    })
    const trust = computeTrust(perm, 'wheelchair')
    assert.equal(trust.status, 'needs_recheck')
    assert.equal(trust.needsAdminRemovalReview, true)
  })

  test('temporary obstacles auto-archive only when cleared >= max(2, stillThere) AND affected group cleared', () => {
    const notAffectedCleared = makeObstacle({
      duration: 'temporary',
      clearedCount: 2,
      stillThereCount: 1,
      clearedByGroups: ['vision'],
      reports: [makeReport({ impacts: { wheelchair: 'impassable' } })],
    })
    assert.notEqual(computeTrust(notAffectedCleared, 'wheelchair').status, 'removed')

    const affectedCleared = makeObstacle({
      ...notAffectedCleared,
      clearedByGroups: ['vision', 'wheelchair'],
    })
    assert.equal(computeTrust(affectedCleared, 'wheelchair').status, 'removed')

    const heldByStillThere = makeObstacle({
      ...affectedCleared,
      stillThereCount: 3,
      clearedCount: 2,
    })
    assert.notEqual(computeTrust(heldByStillThere, 'wheelchair').status, 'removed')
  })

  test('expired obstacles transition to needs_recheck while staying active', () => {
    const expired = makeObstacle({ duration: 'temporary', expired: true, adminVerified: true })
    assert.equal(computeTrust(expired, 'wheelchair').status, 'needs_recheck')
  })
})

describe('evaluateAndRankRoutes & explanations', () => {
  test('returns empty fallback result when no candidate routes are supplied', () => {
    const res = evaluateAndRankRoutes([], [], 'wheelchair')
    assert.equal(res.routes.length, 0)
    assert.equal(res.noSuitableRoute, true)
    assert.equal(res.shortestDistanceMeters, 0)
  })

  test('ignores obstacles from another campus or archived/removed obstacles', () => {
    const otherCampus = makeObstacle({ id: 'suva-obs', campus: 'suvarnabhumi', coords: pt(0, 50) })
    const archivedObs = makeObstacle({ id: 'arch-obs', campus: 'huamak', coords: pt(0, 50), archived: true })
    const res = evaluateAndRankRoutes([makeRoute('A', 0, 100)], [otherCampus, archivedObs], 'wheelchair')
    assert.equal(res.routes[0].matchedObstacles.length, 0)
    assert.equal(res.routes[0].isRecommended, true)
    assert.match(res.routes[0].explanation, /unverified/i)
  })

  test('lexicographic order: confirmed < unverified < withinLengthLimit < difficult < distance', () => {
    const confirmedBlocker = makeObstacle({
      id: 'conf',
      coords: pt(0, 50),
      reports: [
        makeReport({ id: 'c1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'c2', reporterId: 'u2', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const unverifiedBlocker = makeObstacle({
      id: 'unver',
      coords: pt(50, 50),
      reports: [makeReport({ id: 'u1r', reporterId: 'u1', impacts: { wheelchair: 'impassable' } })],
    })
    const difficultObs = makeObstacle({
      id: 'diff',
      coords: pt(100, 50),
      reports: [makeReport({ id: 'd1', reporterId: 'u1', impacts: { wheelchair: 'difficult' } })],
    })

    const candidates = [
      makeRoute('R_conf', 0, 100),
      makeRoute('R_unver', 50, 110),
      makeRoute('R_diff', 100, 120),
      makeRoute('R_clean_long', 150, 140),
    ]
    const res = evaluateAndRankRoutes(
      candidates,
      [confirmedBlocker, unverifiedBlocker, difficultObs],
      'wheelchair'
    )
    assert.deepEqual(
      res.routes.map((r) => r.id),
      ['R_clean_long', 'R_diff', 'R_unver', 'R_conf']
    )
  })

  test('matched obstacles are ordered by progress along route and explanations never claim route is safe', () => {
    const far = makeObstacle({
      id: 'far',
      coords: pt(0, 80),
      reports: [makeReport({ impacts: { mobility: 'difficult' } })],
    })
    const near = makeObstacle({
      id: 'near',
      coords: pt(0, 20),
      reports: [makeReport({ impacts: { mobility: 'difficult' } })],
    })
    const res = evaluateAndRankRoutes([makeRoute('A', 0, 100)], [far, near], 'mobility')
    assert.deepEqual(
      res.routes[0].matchedObstacles.map((m) => m.obstacle.id),
      ['near', 'far']
    )
    assert.doesNotMatch(res.routes[0].explanation, /\bsafe\b/i)
  })

  test('fallback-only flag is set when every evaluated route has a blocker', () => {
    const obsA = makeObstacle({ id: 'oA', coords: pt(0, 50) })
    const obsB = makeObstacle({ id: 'oB', coords: pt(60, 50) })
    const res = evaluateAndRankRoutes([makeRoute('A', 0, 100), makeRoute('B', 60, 120)], [obsA, obsB], 'wheelchair')
    assert.equal(res.noSuitableRoute, true)
    assert.equal(res.routes[0].isRecommended, false)
    assert.equal(res.routes[0].isFallbackOnly, true)
    const exp = buildRouteExplanation(res.routes[0], res.routes, 'wheelchair', true)
    assert.match(exp, /review all warnings/i)
  })

  test('findDuplicateObstacle picks the closest matching obstacle within radius', () => {
    const o15 = makeObstacle({ id: 'o15', coords: pt(15, 0), type: 'Missing curb ramp' })
    const o5 = makeObstacle({ id: 'o5', coords: pt(5, 0), type: 'Missing curb ramp' })
    const match = findDuplicateObstacle(pt(0, 0), 'Missing curb ramp', [o15, o5])
    assert.equal(match?.obstacle.id, 'o5')
    assert.equal(match?.distanceMeters, 5)
  })

  test('hard detour cap (MAX_HARD_DETOUR_RATIO = 2.5): only unblocked route > 2.5x is fallback-only, not auto-recommended', () => {
    assert.equal(MAX_HARD_DETOUR_RATIO, 2.5)
    const blocker = makeObstacle({
      id: 'blk-cap',
      coords: pt(0, 50),
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const res = evaluateAndRankRoutes(
      [makeRoute('short_blocked', 0, 100), makeRoute('extreme_detour', 60, 280)],
      [blocker],
      'wheelchair'
    )
    assert.equal(res.noSuitableRoute, true)
    assert.equal(res.routes[0].id, 'extreme_detour')
    assert.equal(res.routes[0].exceedsHardDetourCap, true)
    assert.equal(res.routes[0].isRecommended, false)
    assert.equal(res.routes[0].isFallbackOnly, true)
    assert.match(res.routes[0].explanation, /2\.5× hard detour cap/i)
    assert.doesNotMatch(res.routes[0].explanation, /\bsafe\b/i)

    const shortRoute = res.routes.find((r) => r.id === 'short_blocked')
    assert.equal(shortRoute?.exceedsHardDetourCap, false)
    assert.match(shortRoute?.explanation ?? '', /2\.5× hard detour cap/i)
  })

  test('route within hard detour cap (<= 2.5x) ranks ahead of route exceeding hard detour cap (> 2.5x) and is recommended', () => {
    const blocker = makeObstacle({
      id: 'blk-pref',
      coords: pt(0, 50),
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const diffOnModerate = makeObstacle({
      id: 'diff-mod',
      coords: pt(60, 50),
      reports: [makeReport({ id: 'd1', reporterId: 'u3', impacts: { wheelchair: 'difficult' } })],
    })
    const res = evaluateAndRankRoutes(
      [
        makeRoute('short_blocked', 0, 100),
        makeRoute('moderate_detour', 60, 210),
        makeRoute('extreme_detour', 120, 300),
      ],
      [blocker, diffOnModerate],
      'wheelchair'
    )
    assert.equal(res.noSuitableRoute, false)
    assert.equal(res.routes[0].id, 'moderate_detour')
    assert.equal(res.routes[0].exceedsHardDetourCap, false)
    assert.equal(res.routes[0].isRecommended, true)
    assert.equal(res.routes[1].id, 'extreme_detour')
    assert.equal(res.routes[1].exceedsHardDetourCap, true)
  })

  test('ambiguousPath boundary (a): single candidate route keeps ambiguousPath === false (2D single-route limitation)', () => {
    const stairsAdjacent = makeObstacle({
      id: 'obs-single-route',
      coords: pt(4, 50),
      pathContext: 'stairs',
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const res = evaluateAndRankRoutes([makeRoute('only_route', 0, 100)], [stairsAdjacent], 'wheelchair')
    assert.equal(res.routes.length, 1)
    assert.equal(res.routes[0].matchedObstacles.length, 1)
    assert.equal(res.routes[0].matchedObstacles[0].ambiguousPath, false)
    assert.equal(res.routes[0].matchedObstacles[0].obstacle.pathContext, 'stairs')
    assert.equal(res.routes[0].impassableConfirmed, 1)
  })

  test('ambiguousPath boundary (b): two stacked multi-level paths within <= 1 m in 2D projection keep ambiguousPath === false (no 3D elevation)', () => {
    const overpassObstacle = makeObstacle({
      id: 'obs-stacked-2d',
      coords: pt(0.3, 50),
      pathContext: 'overpass_bridge',
      reports: [
        makeReport({ id: 'r1', reporterId: 'u1', impacts: { wheelchair: 'impassable' } }),
        makeReport({ id: 'r2', reporterId: 'u2', impacts: { wheelchair: 'impassable' } }),
      ],
    })
    const res = evaluateAndRankRoutes(
      [makeRoute('ground_sidewalk', 0, 100), makeRoute('overpass_deck', 0.6, 105)],
      [overpassObstacle],
      'wheelchair'
    )
    assert.equal(res.routes.length, 2)
    for (const route of res.routes) {
      assert.equal(route.matchedObstacles.length, 1)
      assert.equal(route.matchedObstacles[0].ambiguousPath, false)
      assert.equal(route.matchedObstacles[0].obstacle.pathContext, 'overpass_bridge')
      assert.equal(route.impassableConfirmed, 1)
    }
  })
})

describe('Formatting and AI draft helper', () => {
  test('formatDistance formats meters and kilometers', () => {
    assert.equal(formatDistance(420), '420 m')
    assert.equal(formatDistance(1250), '1.25 km')
  })

  test('generateAiDraftDescription includes affected groups, tags and fallback location', () => {
    const text = generateAiDraftDescription({
      type: 'Stairs without ramp',
      locationName: '   ',
      duration: 'permanent',
      impacts: { wheelchair: 'impassable', vision: 'passable', mobility: 'difficult' },
      tags: ['stairs_no_ramp', 'no_curb_ramp'],
    })
    assert.match(text, /this footpath segment/)
    assert.match(text, /wheelchair users \(cannot pass\)/)
    assert.match(text, /people with limited mobility \(difficult\)/)
    assert.doesNotMatch(text, /visually impaired/)
    assert.match(text, /stairs without ramp/i)
  })

  test('PATH_CONTEXT_LABELS defines labels for all 6 pathContext values and integrates with AI draft helper', () => {
    const expectedKeys = [
      'ground_sidewalk',
      'stairs',
      'ramp',
      'overpass_bridge',
      'indoor_upper_floor',
      'crossing',
    ]
    assert.deepEqual(Object.keys(PATH_CONTEXT_LABELS).sort(), [...expectedKeys].sort())
    const text = generateAiDraftDescription({
      type: 'Stairs without ramp',
      locationName: 'Gate B',
      duration: 'temporary',
      pathContext: 'overpass_bridge',
      impacts: { wheelchair: 'impassable', vision: 'passable', mobility: 'difficult' },
      tags: ['stairs_no_ramp'],
    })
    assert.match(text, /overpass \/ footbridge/i)
  })
})
