import test from 'node:test'
import assert from 'node:assert/strict'
import { independentScenarios, holdoutScenarios, compare, EPOCH } from './independent-benchmark.mjs'
import { buildRoutingScenarios } from './scenario-benchmark.mjs'
import { computeTrust, freshness, evaluateAndRankRoutes } from '../src/engine/routeEvaluator.ts'
import { automaticDetour, needsReview } from '../src/engine/navigation.ts'
import { requestAiDraft, buildAiDraftRequestPayload } from '../src/engine/aiDraft.ts'
const cases = independentScenarios()
const sample = kind => structuredClone(cases.find(s => s.kind === kind))
const evaluate = (s,options={}) => evaluateAndRankRoutes(s.candidates,s.obstacles,s.group,true,
  {passages:s.passages,now:EPOCH,...options})

test('384 separately generated scenarios, 16 categories and 128 per profile; labels do not enter ranking',()=>{
  assert.equal(cases.length,384)
  assert.equal(new Set(cases.map(s=>s.id)).size,384)
  assert.deepEqual(Object.values(Object.groupBy(cases,s=>s.group)).map(list=>list.length),[128,128,128])
  assert.equal(new Set(cases.map(s=>s.kind)).size,16)
  const holdout=holdoutScenarios()
  assert.equal(holdout.length,96)
  assert.equal(new Set([...cases,...holdout].map(s=>s.id)).size,480)
  const metrics=compare(cases)
  for(const row of metrics){
    assert.equal(row.total,row.selected+row.stops)
    assert.ok(row.blocked<=row.selected && row.unnecessary<=row.stops && row.p95ms>=0)
    assert.equal(row.pairN,metrics.at(-1).selected)
  }
  const baseline=compare(buildRoutingScenarios()).find(row=>row.method==='(10,1)')
  assert.equal(baseline.pairN,93)
  assert.equal(baseline.sameId,93)
  assert.equal(baseline.pairedBlocked,14)
})

test('every evaluated recommendation satisfies caps and both obstacle checks',()=>{
  for(const s of [...cases,...holdoutScenarios()]) for(const preferCoverage of [false,true]){
    const result=evaluate(s,{preferCoverage})
    const winners=result.routes.filter(r=>r.isRecommended)
    assert.equal(winners.length,result.noSuitableRoute?0:1)
    for(const r of winners) assert.ok(!needsReview(r),s.id)
  }
})

test('passage evidence is profile-specific, reversible, non-additive on overlap, age-weighted and optional',()=>{
  const s=sample('reported_passage')
  const score=()=>evaluate(s).routes.find(r=>r.id==='B').coveragePercent
  const full=score()
  assert.ok(full>60)
  assert.equal(evaluate(s).routes[0].id,'A')
  assert.equal(evaluate(s,{preferCoverage:true}).routes[0].id,'B')
  s.passages.push(...s.passages.map(p=>({...p,start:p.end,end:p.start})))
  assert.equal(score(),full)
  s.group='vision'
  assert.equal(score(),0)
  s.group='wheelchair'
  for (const p of s.passages) p.observedAt=new Date(EPOCH-4*86400000).toISOString()
  assert.ok(Math.abs(score()-full/2)<=1)
  for (const p of s.passages) p.observedAt=new Date(EPOCH-7*86400000).toISOString()
  assert.equal(score(),0)
})

test('cross-campus, implausible and ambiguous parallel reports cannot favor either route',()=>{
  const s=sample('reported_passage')
  const a=s.candidates[0]
  s.candidates.push({...a,id:'side',polyline:s.candidates[1].polyline.map(([lat,lng])=>[lat+0.00002,lng])})
  assert.ok(evaluate(s).routes.every(r=>!r.coveragePercent))
  s.candidates.pop()
  s.passages=s.passages.map(p=>({...p,campus:'suvarnabhumi'}))
  assert.ok(evaluate(s).routes.every(r=>!r.coveragePercent))
})

test('aged evidence cannot erase a blocker; one new vote plus historical votes never confirms it',()=>{
  const s=sample('expired')
  const o=s.obstacles[0]
  const now=Date.parse(o.observedAt)
  assert.equal(freshness(o,now),'fresh')
  assert.equal(freshness(o,now+43200000),'aging')
  assert.equal(computeTrust(o,s.group,now+43200000).trustScore,computeTrust(o,s.group,now).trustScore/2)
  assert.equal(computeTrust(o,s.group,EPOCH).trustScore,0)
  assert.equal(evaluate(s).routes.find(r=>r.id==='A').impassableUnverified,1)
  o.observedAt=new Date(EPOCH).toISOString()
  o.reports[1].stale=true
  o.adminVerified=true
  assert.equal(evaluate(s).routes.find(r=>r.id==='A').impassableUnverified,1)
  o.reports[0].impacts.wheelchair='passable'
  assert.equal(evaluate(s).routes.find(r=>r.id==='A').impassableUnverified,1)
})

test('automatic reroute needs a different recommended route with steps; 2.5 inclusive',()=>{
  const s=sample('over_cap')
  const [a,b]=s.candidates
  b.steps=[{ instruction:'Step' }]
  assert.equal(automaticDetour(evaluate(s),'A'),undefined)
  b.distanceMeters=a.distanceMeters*2.5
  assert.equal(automaticDetour(evaluate(s),'A').id,'B')
  assert.equal(automaticDetour(evaluate(s),'B'),undefined)
  b.steps=[]
  assert.equal(automaticDetour(evaluate(s),'A'),undefined)
  assert.equal(automaticDetour(evaluate(sample('all_blocked')),'A'),undefined)
})

test('ties are stable across input permutations and coverage cannot hide an obstacle',()=>{
  const s=sample('reported_passage')
  const [a,b]=s.candidates
  b.distanceMeters=a.distanceMeters
  assert.equal(evaluate(s).routes[0].id,'B')
  s.obstacles=sample('conflict').obstacles
  s.obstacles[0].coords=s.passages[2].start
  assert.equal(evaluate(s,{preferCoverage:true}).routes[0].id,'A')
  s.passages=[]
  s.obstacles=[]
  assert.equal(evaluate(s).routes[0].id,'A')
  s.candidates.reverse()
  assert.equal(evaluate(s).routes[0].id,'A')
})

test('AI failure and oversized responses preserve notes within the storage limit',async()=>{
  const obs=sample('conflict').obstacles[0]
  for(const length of [1000,1001,4000]){
    const input={...obs,locationName:'Gate',impacts:obs.reports[0].impacts,tags:[],userNotes:'x'.repeat(length)}
    assert.equal(buildAiDraftRequestPayload(input).facts.userNotes.length,length)
    for(const reply of [new Response('',{status:503}),Response.json({draft:'y'.repeat(4001)})]){
      const result=await requestAiDraft(input,async()=>reply)
      assert.equal(result.source,'fallback')
      assert.ok(result.draft.length<=4000 && result.draft.includes(input.userNotes))
    }
  }
})
