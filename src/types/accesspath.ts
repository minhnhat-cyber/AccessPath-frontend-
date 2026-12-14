export type NeedsGroupId = 'wheelchair' | 'vision' | 'mobility'

export type ImpactLevel = 'passable' | 'difficult' | 'impassable'

export type TrustStatus = 'confirmed' | 'unverified' | 'needs_recheck' | 'removed'

export type ObstacleDuration = 'permanent' | 'temporary'

export type PathContext =
  | 'ground_sidewalk'
  | 'stairs'
  | 'ramp'
  | 'overpass_bridge'
  | 'indoor_upper_floor'
  | 'crossing'

export type CampusId = 'huamak' | 'suvarnabhumi'

export type LatLng = [number, number]

export type ObstacleTag =
  | 'tactile_blocked'
  | 'no_curb_ramp'
  | 'no_audible_crossing'
  | 'stairs_no_ramp'
  | 'uneven_surface'
  | 'narrow_sidewalk'
  | 'construction'

export type ObstacleCategory =
  | 'Stairs without ramp'
  | 'Missing curb ramp'
  | 'Blocked tactile paving'
  | 'Crossing without audible signal'
  | 'Uneven or broken sidewalk'
  | 'Sidewalk obstruction / vendor'
  | 'Construction / roadwork'
  | 'Other'

export interface NeedsProfile {
  id: NeedsGroupId
  label: string
  shortLabel: string
  description: string
}

export interface CampusConfig {
  id: CampusId
  name: string
  province: string
  role: string
  center: LatLng
  zoom: number
}

export interface PlaceAccessibility {
  wheelchairAccessibleEntrance: boolean | null
  wheelchairAccessibleParking: boolean | null
  wheelchairAccessibleRestroom: boolean | null
  wheelchairAccessibleSeating: boolean | null
}

export interface Place {
  id: string
  name: string
  shortName: string
  subtitle: string
  campus: CampusId
  coords: LatLng
  category: 'campus' | 'transit' | 'sports' | 'landmark'
  accessibility?: PlaceAccessibility
}

export interface ObstacleReportEntry {
  inactive?: boolean
  stale?: boolean
  id: string
  reporterId: string
  reporterName: string
  reporterGroup?: NeedsGroupId
  reportedGroups?: NeedsGroupId[]
  timestamp: string
  impacts: Record<NeedsGroupId, ImpactLevel>
  description: string
  photo?: string
  adminVerified?: boolean
}

export interface Obstacle {
  id: string
  campus: CampusId
  title: string
  locationName: string
  coords: LatLng
  type: ObstacleCategory
  duration: ObstacleDuration
  pathContext?: PathContext
  tags: ObstacleTag[]
  reports: ObstacleReportEntry[]
  stillThereCount: number
  clearedCount: number
  clearedByGroups: NeedsGroupId[]
  adminVerified: boolean
  localConfirmation?: 'still_there' | 'cleared'
  expired?: boolean
  observedAt?: string
  reopenFrom?: string
  archived?: boolean
  updatedAt: string
}

export interface RouteStep {
  instruction: string
  distanceText: string
  distanceMeters?: number
  maneuver: 'depart' | 'straight' | 'left' | 'right' | 'slight-left' | 'slight-right' | 'arrive'
  coords: LatLng
}

export interface Passage {
  campus: CampusId
  group: NeedsGroupId
  start: LatLng
  end: LatLng
  observedAt: string
}

export interface CandidateRoute {
  id: string
  campus: CampusId
  originId: string
  destinationId: string
  name: string
  provider: 'google_baseline' | 'ors_wheelchair' | 'ors_avoid' | 'valhalla'
  providerLabel: string
  distanceMeters: number
  durationMinutes: number
  polyline: LatLng[]
  warnings?: string[]
  steps: RouteStep[]
}

export interface MatchedObstacle {
  ambiguousPath: boolean
  obstacle: Obstacle
  challenge: ImpactLevel
  trustStatus: TrustStatus
  distinctReporters: number
  trustScore: number
  distanceToRouteMeters: number
  orderAlongRoute: number
  needsAdminRemovalReview: boolean
}

export interface EvaluatedRoute extends CandidateRoute {
  matchedObstacles: MatchedObstacle[]
  impassableConfirmed: number
  impassableUnverified: number
  difficultCount: number
  coveragePercent: number
  coverageBand: number
  withinLengthLimit: boolean
  exceedsHardDetourCap: boolean
  lengthRatio: number
  rank: number
  isRecommended: boolean
  isFallbackOnly: boolean
  explanation: string
}

export interface RouteEvaluationResult {
  routes: EvaluatedRoute[]
  allRoutesHaveImpassable: boolean
  usedAvoidanceFallback: boolean
  noSuitableRoute: boolean
  shortestDistanceMeters: number
}

export interface NewObstacleSubmission {
  campus: CampusId
  title: string
  locationName: string
  coords: LatLng
  type: ObstacleCategory
  duration: ObstacleDuration
  pathContext?: PathContext
  tags: ObstacleTag[]
  impacts: Record<NeedsGroupId, ImpactLevel>
  description: string
  photo?: string
  reporterGroup: NeedsGroupId
}
