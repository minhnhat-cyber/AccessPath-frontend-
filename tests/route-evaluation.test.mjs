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
      assert.equal(result.routes[1].impassableConfirmed, 1)
    })
  }
  for (const distance of [125, 150, 151, 190]) {
    test(`${group}: detour with distance ${distance} m`, () => {
      const result = evaluateAndRankRoutes(
        [route('short', 0), route('avoid', 50, distance, 'ors_avoid')],
        [obstacle('blocked', 0, group)], group,
      )
      assert.equal(result.routes[0].id, distance <= 150 ? 'avoid' : 'short')
      assert.equal(result.noSuitableRoute, distance > 150)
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
