import type { EvaluatedRoute, RouteEvaluationResult } from '../types/accesspath'

export function needsReview(route: EvaluatedRoute) {
  return route.isFallbackOnly || route.exceedsHardDetourCap ||
    route.impassableConfirmed + route.impassableUnverified > 0
}

export function automaticDetour(result: RouteEvaluationResult, currentId: string) {
  if (result.noSuitableRoute) return
  return result.routes.find(route => route.isRecommended && !needsReview(route) &&
    route.id !== currentId && route.steps.length > 0)
}
