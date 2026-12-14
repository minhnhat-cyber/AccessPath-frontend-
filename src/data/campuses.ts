import type {
  CampusConfig,
  NeedsProfile,
  ObstacleCategory,
  ObstacleTag,
  PathContext,
} from '../types/accesspath'

export const NEEDS_PROFILES: NeedsProfile[] = [
  {
    id: 'wheelchair',
    label: 'Wheelchair',
    shortLabel: 'Wheelchair',
    description: 'Avoids stairs, missing curb ramps, and narrow or blocked footpaths.',
  },
  {
    id: 'vision',
    label: 'Visually impaired',
    shortLabel: 'Vision',
    description: 'Highlights blocked tactile paving, crossings without audio, and voice cues.',
  },
  {
    id: 'mobility',
    label: 'Limited mobility',
    shortLabel: 'Mobility',
    description: 'Prioritizes reported barriers and flags longer detours.',
  },
]

export const CAMPUSES: Record<'huamak' | 'suvarnabhumi', CampusConfig> = {
  huamak: {
    id: 'huamak',
    name: 'Hua Mak Campus',
    province: 'Bangkok (Main Test Area)',
    role: 'Urban streets · ~1 km radius',
    center: [13.7556, 100.6258],
    zoom: 16,
  },
  suvarnabhumi: {
    id: 'suvarnabhumi',
    name: 'Suvarnabhumi Campus',
    province: 'Samut Prakan (Secondary Area)',
    role: 'Campus walkways · ~1 km radius',
    center: [13.6122, 100.8371],
    zoom: 16,
  },
}

export const OBSTACLE_CATEGORIES: ObstacleCategory[] = [
  'Stairs without ramp',
  'Missing curb ramp',
  'Blocked tactile paving',
  'Crossing without audible signal',
  'Uneven or broken sidewalk',
  'Sidewalk obstruction / vendor',
  'Construction / roadwork',
  'Other',
]

export const OBSTACLE_TAGS: ObstacleTag[] = [
  'stairs_no_ramp',
  'no_curb_ramp',
  'tactile_blocked',
  'no_audible_crossing',
  'uneven_surface',
  'narrow_sidewalk',
  'construction',
]

export const PATH_CONTEXTS: PathContext[] = [
  'ground_sidewalk',
  'stairs',
  'ramp',
  'overpass_bridge',
  'indoor_upper_floor',
  'crossing',
]
