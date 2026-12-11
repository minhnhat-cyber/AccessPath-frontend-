import type {
  CampusConfig,
  NeedsProfile,
  ObstacleCategory,
  ObstacleTag,
  PathContext,
  Place,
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

export const PLACES: Place[] = [
  // Hua Mak Campus (Bangkok)
  {
    id: 'hm-au-gate',
    name: 'Assumption University, Hua Mak Campus',
    shortName: 'AU Hua Mak',
    subtitle: 'Soi Ramkhamhaeng 24, Hua Mak, Bang Kapi',
    campus: 'huamak',
    coords: [13.7534, 100.6279],
    category: 'campus',
  },
  {
    id: 'hm-sports',
    name: 'Rajamangala National Stadium / SAT',
    shortName: 'Hua Mak Sports Complex',
    subtitle: 'Ramkhamhaeng Rd, Hua Mak, Bangkok',
    campus: 'huamak',
    coords: [13.7568, 100.6228],
    category: 'sports',
  },
  {
    id: 'hm-ram-bus',
    name: 'Ramkhamhaeng Rd Bus Stop (Soi 24)',
    shortName: 'Ramkhamhaeng Bus Stop',
    subtitle: 'Nearest transit stop · Main Road',
    campus: 'huamak',
    coords: [13.7586, 100.6254],
    category: 'transit',
  },
  {
    id: 'hm-abac-plaza',
    name: 'Hua Mak Soi 24 Footbridge & Plaza',
    shortName: 'Soi 24 Plaza',
    subtitle: 'Commercial sidewalk corridor',
    campus: 'huamak',
    coords: [13.7547, 100.6263],
    category: 'landmark',
  },

  // Suvarnabhumi Campus (Samut Prakan)
  {
    id: 'sv-cl-tower',
    name: 'Cathedral of Learning (CL Building)',
    shortName: 'CL Building',
    subtitle: 'Assumption University, Suvarnabhumi Campus',
    campus: 'suvarnabhumi',
    coords: [13.6132, 100.8377],
    category: 'campus',
  },
  {
    id: 'sv-au-mall',
    name: 'AU Mall & Residence Halls',
    shortName: 'AU Mall',
    subtitle: 'Student plaza & accessible walkway',
    campus: 'suvarnabhumi',
    coords: [13.6109, 100.8344],
    category: 'landmark',
  },
  {
    id: 'sv-shuttle-gate',
    name: 'Suvarnabhumi Main Gate Shuttle Stop',
    shortName: 'Main Gate Shuttle',
    subtitle: 'Bang Na-Trad Km. 26 Entrance',
    campus: 'suvarnabhumi',
    coords: [13.6085, 100.8392],
    category: 'transit',
  },
]
