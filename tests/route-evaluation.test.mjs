import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countOffRouteReadings, evaluateAndRankRoutes, findDuplicateObstacle } from '../src/engine/routeEvaluator.ts'

const point = (offset = 0) => [13.75 + offset / 111_195, 100.55]
const route = (id, offset, distanceMeters = 100, provider = 'google_baseline') => ({
  id, campus: 'huamak', provider, distanceMeters, polyline: [point(offset), [point(offset)[0], 100.551]],
})
const obstacle = (id, offset, group = 'wheelchair') => ({
  id, campus: 'huamak', type: 'Stairs without ramp', coords: point(offset), duration: 'permanent',
  stillThereCount: 0, clearedCount: 0, clearedByGroups: [], adminVerified: true,
  reports: [{ reporterId: 'reporter', impacts: { wheelchair: 'passable', vision: 'passable', mobility: 'passable', [group]: 'impassable' } }],
})

for (const group of ['wheelchair', 'vision', 'mobility']) {
  for (const offset of [0, 4, 8, 12]) {
    test(`${group}: avoid a reported obstacle ${offset} m from the baseline`, () => {
      const result = evaluateAndRankRoutes([route('short', 0), route('alternative', 50, 125)], [obstacle('blocked', offset, group)], group)
      assert.equal(result.routes[0].id, 'alternative')
      assert.equal(result.routes[1].impassableUnverified, 1)
    })
  }
  for (const distance of [125, 150, 151, 190]) {
    test(`${group}: detour with distance ${distance} m`, () => {
      const result = evaluateAndRankRoutes(
        [route('short', 0), route('avoid', 50, distance, 'ors_avoid')],
        [obstacle('blocked', 0, group)], group,
      )
      assert.equal(result.routes[0].id, 'avoid')
      assert.equal(result.noSuitableRoute, false)
      assert.equal(result.routes[0].withinLengthLimit, distance <= 150)
    })
  }
}

for (const offset of [0, 3, 7, 11, 15, 19, 21, 25, 40, 60, 100, 200]) {
  for (const sameType of [true, false]) {
    test(`duplicate at ${offset} m with ${sameType ? 'same' : 'different'} category`, () => {
      const reference = obstacle('existing', 0)
      const type = sameType ? reference.type : 'Missing curb ramp'
      assert.equal(Boolean(findDuplicateObstacle(point(offset), type, [reference])), sameType && offset < 20)
    })
  }
}

for (const [distance, accuracy, counts] of [
  [5, 3, [0, 0, 0]],
  [42, 5, [0, 0, 0]],
  [45, 5, [0, 0, 0]],
  [46, 5, [1, 2, 3]],
  [80, 12, [1, 2, 3]],
  [80, 26, [0, 0, 0]],
  [60, 20, [0, 0, 0]],
  [61, 20, [1, 2, 3]],
  [0, 50, [0, 0, 0]],
  [120, 25, [1, 2, 3]],
  [Infinity, 5, [0, 0, 0]],
  [70, NaN, [0, 0, 0]],
]) {
  test(`GPS 3 readings at distance ${distance} and accuracy ${accuracy}`, () => {
    let previous = 0
    assert.deepEqual(Array.from({ length: 3 }, () => {
      previous = countOffRouteReadings(previous, distance, accuracy)
      return previous
    }), counts)
    assert.equal(countOffRouteReadings(previous, 10, 5), 0)
  })
}

test('a minority blocker remains unverified even when the obstacle exists', () => {
  const stairs = obstacle('stairs', 0)
  const first = stairs.reports[0]
  stairs.reports.push(...['b', 'c'].map(reporterId => ({ ...first, reporterId,
    impacts: { ...first.impacts, wheelchair: 'passable' } })))
  const candidates = [route('stairs', 0, 500), route('ramp', 50, 800)]
  const result = evaluateAndRankRoutes(candidates, [stairs], 'wheelchair')
  assert.equal(result.routes[0].id, 'ramp')
  assert.equal(result.routes[1].impassableUnverified, 1)
  assert.equal(result.routes[1].impassableConfirmed, 0)
  assert.equal(evaluateAndRankRoutes(candidates, [stairs], 'vision').routes[0].id, 'stairs')
})

test('two nearby paths keep the affected side unknown even with corroborating reports', () => {
  const stairs = obstacle('stairs', 0)
  stairs.reports.push({ ...stairs.reports[0], reporterId: 'second' })
  const result = evaluateAndRankRoutes([route('stairs', 0), route('ramp', 8)], [stairs], 'wheelchair')
  for (const option of result.routes) {
    assert.equal(option.matchedObstacles[0].ambiguousPath, true)
    assert.equal(option.impassableConfirmed, 0)
    assert.equal(option.isRecommended, false)
  }
  const samePath = evaluateAndRankRoutes([route('a', 0), route('b', 0)], [stairs], 'wheelchair')
  assert.equal(samePath.routes[0].impassableConfirmed, 1)
})

// The scenario author supplies the affected path independently of the evaluator.
// Score a fallback as an abstention, not a successful or blocked recommendation.
test('compare recommendations with shortest route on labeled synthetic paths', () => {
  const scenarios = [
    { blocked: 'A', observed: 'A', offset: 50, length: 125 },
    { blocked: 'A', observed: 'A', offset: 50, length: 160 },
    { blocked: 'B', observed: 'B', offset: 50, length: 125 },
    { blocked: null, observed: null, offset: 50, length: 125 },
    { blocked: 'A', observed: null, offset: 50, length: 125 },
    { blocked: 'A', observed: 'A', offset: 8, length: 125 },
    { blocked: null, observed: 'A', offset: 50, length: 125 },
  ]
  let shortestBlocked = 0, sumBlocked = 0, recommendedBlocked = 0, abstained = 0
  for (const scenario of scenarios) {
    const options = [route('A', 0), route('B', scenario.offset, scenario.length)]
    const reports = scenario.observed ? [obstacle('hazard', scenario.observed === 'A' ? 0 : scenario.offset)] : []
    // Additive baseline: 100 m equivalent penalty per reported nearby blocker.
    const additive = options.map(option => ({
      id: option.id,
      cost: option.distanceMeters + (scenario.observed &&
        (option.id === scenario.observed || scenario.offset <= 15) ? 100 : 0),
    })).sort((a, b) => a.cost - b.cost)[0]
    sumBlocked += Number(additive.id === scenario.blocked)
    const result = evaluateAndRankRoutes(options, reports, 'wheelchair')
    const recommended = result.routes.find(candidate => candidate.isRecommended)
    shortestBlocked += Number(scenario.blocked === 'A')
    if (!recommended) abstained++
    else recommendedBlocked += Number(recommended.id === scenario.blocked)
  }
  assert.deepEqual({ shortestBlocked, sumBlocked, recommendedBlocked, abstained },
    { shortestBlocked: 4, sumBlocked: 2, recommendedBlocked: 1, abstained: 1 })
})

test('a partial edit replaces only its own group and reporter', () => {
  const hazard = obstacle('stairs', 0)
  const first = hazard.reports[0]
  const pass = { ...first, impacts: { ...first.impacts, wheelchair: 'passable' } }
  hazard.reports = [{ ...pass, reportedGroups: ['vision'] }, first]
  const options = [route('short', 0), route('long', 50, 125)]
  const best = () => evaluateAndRankRoutes(options, [hazard], 'wheelchair').routes[0].id
  assert.equal(best(), 'long')
  hazard.reports.unshift(pass)
  assert.equal(best(), 'short')
  hazard.reports.push({ ...first, reporterId: 'another' })
  assert.equal(best(), 'long')
})
