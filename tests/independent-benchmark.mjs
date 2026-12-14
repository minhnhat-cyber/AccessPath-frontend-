// Development scenarios with new synthetic geometry. Labels are assigned by physical scenario,
// independently of the evaluators. No API calls or existing corridor fixtures.
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import { evaluateAndRankRoutes } from '../src/engine/routeEvaluator.ts'
import { pickSummedScoreRoute, SUMMED_WEIGHT_SETS, buildRoutingScenarios } from './scenario-benchmark.mjs'

export const EPOCH = Date.UTC(2026, 11, 13, 5)
const DAY = 86400000
const groups = ['wheelchair', 'vision', 'mobility']
const kinds = ['many_difficult', 'false_report', 'conflict', 'expired', 'parallel',
  'stacked', 'hidden', 'reported_passage', 'gps_drift', 'all_blocked', 'over_cap', 'provider_outage',
  'avoidance', 'other_profile', 'stale_passage', 'hidden_on_detour']
export function independentScenarios(seed = 20261213) {
  let state = seed >>> 0
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const cases = []
  for (const group of groups) for (const kind of kinds) for (let i=0; i<8; i++) {
    const lat = 13.75 + rand() * 0.01, lng = 100.62 + rand() * 0.005
    const pt = (x,y) => [lat + y/111195, lng + x/(111195*Math.cos(lat*Math.PI/180))]
    const width = 380 + Math.floor(220 * rand())
    const offset = kind === 'parallel' ? 6 + rand()*7 : kind === 'stacked' ? 0
      : kind === 'over_cap' ? width * 0.8 : 32 + 42 * rand()
    function route(id, y, provider) {
      return { id, name: id, campus: 'huamak', provider, distanceMeters: Math.round(width + 2*Math.abs(y)),
        polyline: [pt(0,0), pt(0,y), pt(width,y), pt(width,0)], steps: [] }
    }
    const candidates = [route('A',0,'google_baseline'), route('B',offset,'ors_wheelchair')]
    const obstacles = [], passages = [], groundTruthBlocked = new Set()
    const iso = age => new Date(EPOCH - age*DAY).toISOString()
    function report(y, levels = ['impassable','impassable'], age = 0, x = width/2, profile = group) {
      const id = 'o'+obstacles.length
      const reports = levels.map((level,index) => ({
        id: id+'-'+index, reporterId: 'user'+index, reporterGroup: profile, timestamp: iso(age),
        impacts: { wheelchair:'passable', vision:'passable', mobility:'passable', [profile]: level },
      }))
      obstacles.push({ id, campus:'huamak', duration:'temporary', type:'Sidewalk obstruction / vendor',
        coords: pt(x,y), reports, archived:false, stillThereCount:0, clearedCount:0,
        clearedByGroups:[], updatedAt:iso(age), observedAt:iso(age), adminVerified:false })
    }
    switch (kind) {
      case 'many_difficult': {
        groundTruthBlocked.add('A')
        report(0)
        const n = 6 + i
        for (let j=1; j<=n; j++) report(offset, ['difficult'], 0, j*width/(n+1))
        break
      }
      case 'false_report': report(0,['impassable']); break
      case 'conflict': groundTruthBlocked.add('A'); report(0,['impassable','passable','passable']); break
      case 'expired': if (i%2) groundTruthBlocked.add('A'); report(0,undefined,2); break
      case 'parallel':
      case 'stacked':
      case 'over_cap': groundTruthBlocked.add('A'); report(0); break
      case 'hidden': groundTruthBlocked.add('A'); break
      case 'reported_passage':
      case 'hidden_on_detour':
      case 'stale_passage': {
        // A passage report is evidence, never ground truth about the whole route.
        if (kind === 'hidden_on_detour') groundTruthBlocked.add('B')
        if (kind === 'reported_passage' && i%2) groundTruthBlocked.add('A')
        for (let j=0; j<6; j++) passages.push({ start:pt(width*j/6,offset), end:pt(width*(j+1)/6,offset),
          observedAt:iso(kind === 'stale_passage' ? 8 : 1), group, campus:'huamak' })
        break
      }
      case 'gps_drift': groundTruthBlocked.add('A'); report(-5-20*rand()); break
      case 'all_blocked':
      case 'avoidance':
        groundTruthBlocked.add('A'); groundTruthBlocked.add('B')
        report(0); report(offset)
        if (kind === 'avoidance') candidates.push(route('C',-width*0.3,'ors_avoid'))
        break
      case 'provider_outage':
        candidates.pop()
        if (i%2) { groundTruthBlocked.add('A'); report(0) }
        break
      case 'other_profile': report(0,undefined,0,width/2,groups[(groups.indexOf(group)+1)%3]); break
    }
    if (i%2) candidates.reverse()
    cases.push({ id: group+'-'+kind+'-'+i, kind, group, candidates, obstacles, passages, groundTruthBlocked })
  }
  return cases
}

// Separate evaluation set frozen after choosing the default coverage policy.
// Different seed, angled multi-leg paths, variable lengths, noisy pins,
// independently assigned blockers and incomplete community observations.
export function holdoutScenarios(seed = 491703) {
  let state = seed
  const draw = () => (state = Math.imul(state, 48271) >>> 0) / 4294967296
  const rows = []
  for (const group of groups) for (let i=0; i<32; i++) {
    const id = 'hold-'+group+'-'+i
    const campus = i%2 ? 'huamak' : 'suvarnabhumi'
    const [lat,lng] = i%2 ? [13.7556,100.6258] : [13.6122,100.8371]
    const angle = draw()*Math.PI*2
    const width = 180+Math.floor(draw()*380)
    const pt = (x,y)=>[lat+(x*Math.sin(angle)+y*Math.cos(angle))/111195,
      lng+(x*Math.cos(angle)-y*Math.sin(angle))/(111195*Math.cos(lat*Math.PI/180))]
    const groundTruthBlocked = new Set(), candidates=[], obstacles=[], passages=[]
    for (const [j,y] of [0,20+draw()*80,-30-draw()*110].entries()) {
      const key = ['A','B','C'][j]
      const blocked = draw() < [0.6,0.4,0.3][j]
      if (blocked) groundTruthBlocked.add(key)
      const coords = u=>pt(u*width,y)
      candidates.push({ id:key, name:key, campus, provider:j===2?'ors_wheelchair':'google_baseline',
        distanceMeters:Math.round(2*Math.hypot(width/4,y)+width/2),
        polyline:[pt(0,0),coords(0.25),coords(0.75),pt(width,0)],steps:[] })
      const age = draw()*1.4
      const observedAt = new Date(EPOCH-age*DAY).toISOString()
      const pin = draw()
      const level = blocked ? (pin<0.82?'impassable':null)
        : pin<0.12?'impassable':pin<0.32?'difficult':null
      if(level){
        const levels=draw()<0.6?[level,level]:[level]
        obstacles.push({ id:id+key, campus, coords:pt(width*(0.4+draw()*0.2),y+40*(draw()-0.5)),
          type:'Sidewalk obstruction / vendor', duration:'temporary', observedAt,updatedAt:observedAt,
          archived:false,clearedByGroups:[],stillThereCount:0,clearedCount:0,adminVerified:false,
          reports:levels.map((l,k)=>({reporterId:'u'+k,reporterGroup:group,timestamp:observedAt,
            impacts:{wheelchair:'passable',vision:'passable',mobility:'passable',[group]:l}})) })
      }
      if(draw()<(blocked?0.2:0.55)){
        for(let k=0;k<3;k++) passages.push({ start:coords(0.25+k/6),end:coords(0.25+(k+1)/6),
          campus,group,observedAt })
      }
    }
    rows.push({ id,kind:'holdout',group,candidates,obstacles,passages,groundTruthBlocked })
  }
  return rows
}

const percent = (n,d) => d ? +(100*n/d).toFixed(2) : null
export function compare(scenarios) {
  const methods = {
    shortest: s => s.candidates.toSorted((a,b) => a.distanceMeters-b.distanceMeters || a.id.localeCompare(b.id))[0],
    ...Object.fromEntries(SUMMED_WEIGHT_SETS.map(w => [w.label, s =>
      pickSummedScoreRoute(s.candidates,s.obstacles,s.group,w)])),
    withoutCoverage: s => evaluateAndRankRoutes(s.candidates,s.obstacles,s.group,true,{now:EPOCH}).routes.find(r=>r.isRecommended),
    preferCoverage: s => evaluateAndRankRoutes(s.candidates,s.obstacles,s.group,true,{passages:s.passages,now:EPOCH,preferCoverage:true}).routes.find(r=>r.isRecommended),
    AccessPath: s => evaluateAndRankRoutes(s.candidates,s.obstacles,s.group,true,{passages:s.passages,now:EPOCH}).routes.find(r=>r.isRecommended)
  }
  const rows = scenarios.map(s => {
    const choices = {}
    for (const [name, fn] of Object.entries(methods)) {
      const start = performance.now()
      const route = fn(s)
      choices[name] = { route, ms: performance.now()-start }
    }
    return { s, choices }
  })
  const paired = rows.filter(r=>r.choices.AccessPath.route)
  return Object.entries(methods).map(([method]) => {
    const choice = r=>r.choices[method].route
    const shortest = r=>r.choices.shortest.route.distanceMeters
    const blocked = r=>r.s.groundTruthBlocked.has(choice(r)?.id)
    const selected = rows.filter(choice)
    const unnecessary = rows.filter(r=>!choice(r) && r.s.candidates.some(c=>
      c.distanceMeters <= 2.5*shortest(r) && !r.s.groundTruthBlocked.has(c.id)))
    const eligible = selected.filter(r=>!r.s.groundTruthBlocked.has(r.choices.shortest.route.id))
    const extra = selected.reduce((sum,r)=>sum+choice(r).distanceMeters/shortest(r)-1,0)
    const common = paired.filter(choice)
    const times = rows.map(r=>r.choices[method].ms).sort((a,b)=>a-b)
    const falseDetours = eligible.filter(r=>choice(r).distanceMeters>shortest(r)).length
    return {method, total:rows.length, selected:selected.length, blocked:selected.filter(blocked).length,
      blockedPct:percent(selected.filter(blocked).length,selected.length), coveragePct:percent(selected.length,rows.length),
      pairN:common.length, pairedBlocked:common.filter(blocked).length,
      sameId:common.filter(r=>choice(r).id===r.choices.AccessPath.route.id).length,
      falseDetours, eligible:eligible.length, falseDetourPct:percent(falseDetours,eligible.length),
      extraPct:percent(extra,selected.length), stops:rows.length-selected.length, unnecessary:unnecessary.length,
      unnecessaryPct:percent(unnecessary.length,rows.length-selected.length),
      p95ms:+times[Math.ceil(times.length*0.95)-1].toFixed(4)}
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = independentScenarios()
  console.log('Synthetic only. Same candidate arrays. Timing includes CPU ranking only.')
  console.table(compare(buildRoutingScenarios()))
  console.table(compare(data))
  console.log('Separate 96-case holdout, seed 491703')
  console.table(compare(holdoutScenarios()))
  for (const [label, rows] of Object.entries(Object.groupBy(data, s=>s.group))) {
    console.log(label, JSON.stringify(compare(rows).at(-1)))
  }
  console.table(Object.entries(Object.groupBy(data,s=>s.kind)).map(([kind,rows])=>{
    const metrics = compare(rows)
    const result = metrics.at(-1)
    return { kind, total:rows.length, selected:result.selected, blocked:result.blocked,
      preferCoverageBlocked:metrics.at(-2).blocked, unnecessary:result.unnecessary }
  }))
}
