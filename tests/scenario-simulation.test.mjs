import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  buildRoutingScenarios,
  CORRIDOR_FIXTURE_METADATA,
  HUAMAK_CORRIDORS,
  runDeviationBenchmark,
  runDuplicateBenchmark,
  runRoutingBenchmark,
  runSensitivityAnalysis,
  SUMMED_WEIGHT_SETS,
} from './scenario-benchmark.mjs'
import { evaluateAndRankRoutes } from '../src/engine/routeEvaluator.ts'

describe('Synthetic Hua Mak multi-segment benchmark & sensitivity analysis', () => {
  test('uses synthetic Hua Mak multi-segment corridor fixtures with explicit non-field disclaimer', () => {
    assert.ok(HUAMAK_CORRIDORS.length >= 10)
    assert.match(CORRIDOR_FIXTURE_METADATA.disclaimer, /synthetic corridor fixtures/i)
    assert.match(CORRIDOR_FIXTURE_METADATA.disclaimer, /not recorded field gps traces/i)
    for (const corridor of HUAMAK_CORRIDORS) {
      assert.ok(corridor.primary.length >= 5, `${corridor.id} primary should be multi-segment`)
      assert.ok(corridor.alternative.length >= 5, `${corridor.id} alternative should be multi-segment`)
      assert.ok(corridor.avoidance.length >= 5, `${corridor.id} avoidance should be multi-segment`)
    }
  })

  test('generates 108 deterministic multi-segment scenarios evenly distributed across all 3 needs groups', () => {
    const scenarios = buildRoutingScenarios(20261211)
    assert.equal(scenarios.length, 108)
    for (const group of ['wheelchair', 'vision', 'mobility']) {
      assert.equal(scenarios.filter((s) => s.group === group).length, 36)
    }
    assert.ok(scenarios.some((s) => s.kind === 'detour_over_hard_cap'))
    assert.ok(scenarios.some((s) => s.kind === 'gps_noise_blocker'))
    assert.ok(scenarios.some((s) => s.kind === 'false_blocker_minority'))
    assert.ok(scenarios.some((s) => s.kind === 'cold_start_hidden'))
  })

  test('evaluates summed-score baseline across all 4 weight sets and exposes honest AccessPath errors & trade-offs', () => {
    const report = runRoutingBenchmark(20261211)
    assert.equal(report.overall.total, 108)
    assert.equal(SUMMED_WEIGHT_SETS.length, 4)
    for (const label of ['(2,1)', '(3,1)', '(5,1)', '(10,1)']) {
      assert.ok(report.overall.summedWeights[label], `Missing weight set ${label}`)
    }
    // Higher blocker weight lowers summed-score blocked rate (non-strawman comparison)
    assert.ok(report.overall.summed2_1Rate >= report.overall.summed10_1Rate)
    // AccessPath still achieves lower blocked rate on recommended routes than shortest and all 4 additive weights
    assert.ok(report.overall.accessPathBlockedRateOnRecommended < report.overall.shortestBlockedRate)
    assert.ok(report.overall.accessPathBlockedRateOnRecommended < report.overall.summed10_1Rate)
    // Honest failure modes & trade-offs are non-zero (cold-start hidden blockers, GPS drift, hard cap abstentions, false detours)
    assert.ok(report.overall.accessPathRecommendedBlocked > 0)
    assert.equal(report.overall.hardCapAbstained, 9)
    assert.ok(report.overall.accessPathAbstained >= 15)
    assert.equal(report.overall.falseDetourCount, 9)
  })

  test('detour_over_hard_cap scenarios never auto-recommend detours > 2.5x', () => {
    const scenarios = buildRoutingScenarios(20261211).filter((s) => s.kind === 'detour_over_hard_cap')
    assert.equal(scenarios.length, 9)
    for (const scenario of scenarios) {
      const res = evaluateAndRankRoutes(scenario.candidates, scenario.obstacles, scenario.group, true)
      assert.equal(res.noSuitableRoute, true)
      assert.equal(res.routes[0].exceedsHardDetourCap, true)
      assert.equal(res.routes[0].isRecommended, false)
      assert.equal(res.routes[0].isFallbackOnly, true)
    }
  })

  test('difficult_vs_blocker scenarios prioritize avoiding confirmed blockers over 2-6 difficult segments', () => {
    const scenarios = buildRoutingScenarios(20261211).filter((s) => s.kind === 'difficult_vs_blocker')
    assert.equal(scenarios.length, 12)
    for (const scenario of scenarios) {
      const res = evaluateAndRankRoutes(scenario.candidates, scenario.obstacles, scenario.group, true)
      assert.equal(res.routes[0].id, 'B')
      assert.equal(res.routes[0].isRecommended, true)
      assert.ok(res.routes[0].difficultCount >= 2)
      assert.equal(res.routes[0].impassableConfirmed + res.routes[0].impassableUnverified, 0)
    }
  })

  test('noisy duplicate detection benchmark reflects realistic GPS-noise precision/recall (< 100%)', () => {
    const dup = runDuplicateBenchmark(20261211)
    assert.equal(dup.totalPairs, 80)
    assert.ok(dup.precision > 70 && dup.precision < 100, `Expected realistic precision, got ${dup.precision}`)
    assert.ok(dup.recall > 70 && dup.recall < 100, `Expected realistic recall, got ${dup.recall}`)
    assert.ok(dup.fp > 0 && dup.fn > 0)
  })

  test('noisy route deviation benchmark on Hua Mak corridors reflects realistic urban GPS trade-offs', () => {
    const dev = runDeviationBenchmark(20261211)
    assert.equal(dev.totalTraces, 80)
    assert.ok(dev.truePositiveRate > 50 && dev.truePositiveRate < 100)
    assert.ok(dev.falseAlarmRate > 0 && dev.falseAlarmRate < 25)
  })

  test('runSensitivityAnalysis sweeps buffer, deviation threshold, and length ratio with expected monotonic trade-offs', () => {
    const sens = runSensitivityAnalysis(20261211)
    assert.deepEqual(
      sens.routeBuffer.map((r) => r.bufferMeters),
      [10, 15, 20]
    )
    assert.deepEqual(
      sens.deviationThreshold.map((r) => r.thresholdMeters),
      [30, 40, 50]
    )
    assert.deepEqual(
      sens.lengthRatioLimit.map((r) => r.lengthRatioLimit),
      [1.3, 1.5, 1.8]
    )

    // Larger route buffer reduces missed blockers while increasing false matches
    assert.ok(sens.routeBuffer[0].missedBlockerRate >= sens.routeBuffer[1].missedBlockerRate)
    assert.ok(sens.routeBuffer[1].missedBlockerRate >= sens.routeBuffer[2].missedBlockerRate)
    assert.ok(sens.routeBuffer[0].falseMatchRate <= sens.routeBuffer[1].falseMatchRate)
    assert.ok(sens.routeBuffer[1].falseMatchRate <= sens.routeBuffer[2].falseMatchRate)

    // Larger deviation threshold reduces false alarms while also reducing TPR
    assert.ok(sens.deviationThreshold[0].falseAlarmRate >= sens.deviationThreshold[1].falseAlarmRate)
    assert.ok(sens.deviationThreshold[1].falseAlarmRate >= sens.deviationThreshold[2].falseAlarmRate)
    assert.ok(sens.deviationThreshold[0].truePositiveRate >= sens.deviationThreshold[2].truePositiveRate)

    // Larger soft length ratio admits equal or more routes within soft limit
    assert.ok(sens.lengthRatioLimit[0].withinSoftLimitRate <= sens.lengthRatioLimit[2].withinSoftLimitRate)
  })
})
