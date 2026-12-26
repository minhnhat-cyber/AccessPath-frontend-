// npm run build, then node tests/browser-flow.mjs. Set BROWSER_BIN outside Windows.
// Runs the built React UI with simulated API, GPS and speech in an isolated profile.
import { createServer } from 'node:http'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

function exercise() {
  const send = window.fetch.bind(window)
  const finish = result => send('/done',{ method:'POST',body:JSON.stringify(result) })
  const delay = ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const get = selector=>document.querySelector(selector)
  const check = (ok,msg)=>{ if(!ok) throw new Error(msg) }
  const steps = []
  let gpsUpdate, draftResponse, profile, reviewCount=0, accept=false, locationRequests=0
  window.confirm = ()=>{ reviewCount++; return accept }
  Object.defineProperty(navigator,'geolocation',{value:{
    getCurrentPosition(cb){ locationRequests++; cb({coords:{latitude:13.7556,longitude:100.626,accuracy:3}}) },
    watchPosition(cb){ gpsUpdate=cb; cb({coords:{latitude:13.7556,longitude:100.626,accuracy:3}}); return 1 },
    clearWatch(){}
  }})
  const spoken=[], commands=[]
  let playing, overlap=false
  window.speechSynthesis.cancel=()=>{ playing=undefined }
  window.speechSynthesis.speak=u=>{
    playing=u
    spoken.push(u.text)
    u.onstart?.()
    setTimeout(()=>{
      if(playing!==u) return
      playing=undefined
      u.onend?.({type:'end'})
    },30)
  }
  const failures = [
    ['network','Speech service unreachable'], ['not-allowed','Microphone access blocked'],
    ['no-speech','No speech detected'], ['audio-capture','No microphone input'],
    ['end','No words recognized']
  ]
  const errors = failures.map(([code])=>code)
  window.SpeechRecognition = class {
    start() {
      if(playing) overlap=true
      this.onstart()
      const error = errors.shift()
      if (!error) this.onresult({results:[[{transcript:commands.shift() ?? 'I want to go to the clinic.'}]]})
      else if (error !== 'end') this.onerror({error})
      this.onend()
    }
    abort() {}
  }
  const route = (lat,meters)=>({
    source:'ors',distanceMeters:meters,durationSeconds:200,
    path:[{lat,lng:100.625},{lat,lng:100.627}], warnings:[],
    steps:[{ instruction:'Go forward',point:{lat,lng:100.625},distanceMeters:meters }]
  })
  const timestamp=new Date().toISOString()
  const reportedBarrier=(id,title,lng)=>({
    id,campus:'huamak',title,locationName:'Fixture walkway',coords:[13.7562,lng],type:'Other',
    duration:'temporary',tags:[],stillThereCount:0,clearedCount:0,clearedByGroups:[],
    adminVerified:false,updatedAt:timestamp,
    reports:[{id:'report-'+id,reporterId:'fixture',reporterName:'Fixture',timestamp,
      impacts:{wheelchair:'difficult',vision:'difficult',mobility:'difficult'},description:''}]
  })
  const reports=[reportedBarrier('later','Later narrow passage',100.6266),
    reportedBarrier('earlier','Earlier uneven paving',100.6254)]
  const passages=[]
  let lastRouteRequest, previewScenario=false
  const account = { id:'sample',name:'Sample',role:'user' }
  window.fetch = async (url,init={})=>{
    const data = init.body ? JSON.parse(init.body) : {}
    if (url.startsWith('/api/osm?')) {
      const params = new URL(url, location.href).searchParams
      const layer = params.get('layer')
      return Response.json({campus:params.get('campus'),layer,features:layer==='access' ? [
        { id:'node/123',coords:[13.7556,100.6263],tags:{kerb:'raised'},name:'Test kerb' },
        { id:'node/124',coords:[13.759,100.625],tags:{highway:'steps'},name:'Far stairs' }
      ] : layer==='local' ? [
        {id:'way/1',name:'Steps',coords:[13.7556,100.6264],tags:{highway:'steps'}},
        { id:'survey/test',source:'survey',coords:[13.7556,100.6267],tags:{highway:'footway'},metrics:{widthM:0.8},name:'Test width' }
      ] : []})
    }
    if (url==='/api/account') {
      if (init.method==='POST') profile=data.accessibilityGroup
      return Response.json({account:profile ? {...account,accessibilityGroup:profile} : null})
    }
    if (url.startsWith('/api/obstacles')) return Response.json({obstacles:reports,obstacle:data})
    if (url==='/api/places') {
      if (data.action==='suggest' && data.query==='library')
        return Response.json({places:[{id:'east',name:'Library East'},{id:'west',name:'Library West'}]})
      if (data.action==='suggest') return Response.json({places:[{id:'clinic',name:'Fixture clinic'}]})
      previewScenario=true
      return Response.json({coords:[13.7556,100.627],accessibility:{
        wheelchairAccessibleEntrance:true,wheelchairAccessibleRestroom:false,wheelchairAccessibleParking:null,
      }})
    }
    if (url.startsWith('/api/passages')) {
      if (init.method==='POST') passages.push({...data,observedAt:new Date().toISOString()})
      return Response.json({passages,passage:passages[0]})
    }
    if (url==='/api/ai/draft') return new Promise(resolve=>{draftResponse=resolve})
    if (url==='/api/routes') {
      lastRouteRequest=data
      if(data.avoid?.length) await delay(180)
      return Response.json({routes:data.avoid?.length ? [route(13.757,620)] :
        [route(13.7556,200),route(13.7562,previewScenario ? 260 : 520)],unavailableProviders:[]})
    }
    return new Response('',{status:503})
  }
  async function wait(fn, label){
    for(let i=0;i<160;i++){if(fn()) return;await delay(35)}
    throw new Error('Timed out: '+label)
  }
  async function click(selector){
    await wait(()=>get(selector) && !get(selector).disabled,selector)
    const element=get(selector)
    element.scrollIntoView({block:'center',behavior:'instant'})
    const rect=element.getBoundingClientRect()
    const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)
    check(rect.width>0 && rect.height>0 && element.contains(hit),'Obscured: '+selector+' by '+hit?.outerHTML.slice(0,80))
    element.click()
    await delay(45)
  }
  async function change(selector,value){
    const input=get(selector)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,value)
    input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}))
    await delay(35)
  }
  async function run(){
    steps.push(innerWidth+'x'+innerHeight)
    await wait(()=>get('.leaflet-container'),'campus map')
    check(locationRequests===0,'requested location before tap')
    await click('[aria-label="Show current location"]')
    check(locationRequests===1,'missing location request')
    await click('[aria-label="Return to campus"]')
    get('.gm-search-input').focus()
    await wait(()=>get('.gm-search-dropdown'),'report search suggestions')
    check(!get('.gm-place-pin') && !get('.gm-search-dropdown').innerText.includes('AU Hua Mak'),'static locations still shown')
    get('.gm-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
    await delay(60)
    check(!get('.gm-search-dropdown'),'search suggestions still open')
    await change('.ap-profile select','mobility')
    check(get('.ap-profile span').textContent==='Mobility','profile label')
    await change('.ap-profile select','wheelchair')
    await click('[aria-label="Map layers"]')
    const localToggle='[data-layer="local"]'
    await click(localToggle)
    await wait(()=>get('.gm-osm-marker'),'local snapshot marker')
    check(get('[aria-label="Local campus paths"]').innerText.includes('1 mapped features'),'campus layer count')
    await click(localToggle)
    await wait(()=>!get('.gm-osm-marker'),'hide campus markers')
    await change('.ap-options label:first-child select','satellite')
    await change('.ap-options label:nth-child(3) select','Other')
    await click('[aria-label="Close menu"]')
    check(get('.ap-layers').textContent.includes('Filtered'),'no filter indicator')
    await click('.ap-layers')
    await change('.ap-options label:nth-child(3) select','all')
    await click('[aria-label="Back to menu"]')
    await click('.ap-menu > button')
    check(get('dialog[open]').innerText.includes('Community reports'),'community reports')
    await click('[aria-label="Close menu"]')
    steps.push('one-shot location, mobility selector, layers, filters, reports')
    await click('[aria-label="Open AccessPath menu"]')
    await click('.ap-menu details:nth-of-type(3) summary')
    await click('.ap-menu details:nth-of-type(3) input')
    check(get('.theme-dark'),'night theme missing')
    await click('.ap-menu details:nth-of-type(3) input')
    await click('.ap-menu details:nth-of-type(3) summary')
    await click('.ap-menu details:first-child summary')
    await click('[aria-label="Account"] form button[type=button]')
    check(get('[name=accessibilityGroup]').value==='', 'preselected account profile')
    await change('[name=accessibilityGroup]','vision')
    await change('[name=name]','Sample')
    await change('[name=email]','sample@example.test')
    await change('[name=password]','OnlyForMock123!')
    await click('[aria-label="Account"] form button:not([type])')
    check(profile==='vision' && document.body.innerText.includes('Confirming as Visually impaired'),'confirmation profile')
    steps.push('explicit confirmation profile')
    await click('.ap-menu > button:nth-of-type(2)')
    await wait(()=>get('.leaflet-container'),'offline map')
    for(const x of [155,175]){
      get('.leaflet-container').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:x,clientY:275}))
      await delay(80)
    }
    await click('.gm-section-picker .btn-primary')
    check(passages.length===1 && passages[0].group==='vision','passage must follow account')
    steps.push('explicit two-point passage report')

    await click('.gm-report-pill')
    const reportMap = get('.leaflet-container')
    const mapRect = reportMap.getBoundingClientRect()
    reportMap.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:mapRect.width/2,clientY:mapRect.height/2}))
    await wait(()=>get('#rep-desc'),'report after choosing a location')
    await change('#rep-desc','original')
    await click('.gm-ai-draft-btn')
    await change('#rep-type','Other')
    draftResponse(Response.json({draft:'obsolete'}))
    await delay(80)
    check(get('#rep-desc').value==='original','stale draft applied')
    await click('.gm-ai-draft-btn')
    await change('#rep-desc','edited')
    draftResponse(new Response('',{status:503}))
    await delay(80)
    check(get('#rep-desc').value==='edited','stale template applied')
    const fileInput=get('input[type=file]')
    const upload=new DataTransfer()
    upload.items.add(new File(['test-only'], 'mock.png', {type:'image/png'}))
    fileInput.files=upload.files
    fileInput.dispatchEvent(new Event('change',{bubbles:true}))
    await wait(()=>get('[aria-label="Remove photo"]'),'attachment')
    await click('.gm-ai-draft-btn')
    await click('[aria-label="Remove photo"]')
    draftResponse(Response.json({draft:'photo now removed',usedPhoto:true}))
    await delay(80)
    check(get('#rep-desc').value==='edited','old photo response applied')
    await change('#rep-desc','a'.repeat(4000))
    await click('.gm-ai-draft-btn')
    draftResponse(new Response('',{status:503}))
    await delay(80)
    check(get('#rep-desc').value==='a'.repeat(4000),'lost notes')
    steps.push('late AI success, late failure and 4000-character template')
    await click('[aria-label="Close report modal"]')
    await click('[aria-label="Directions"]')
    const pickOrigin = '[aria-label="Pick starting point on map"]'
    const pickDestination = '[aria-label="Pick destination on map"]'
    const pickOnMap = async (selector, offset) => {
      await click(selector)
      const map = get('.leaflet-container')
      const rect = map.getBoundingClientRect()
      map.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width/2+offset,clientY:rect.top+rect.height/2}))
      await wait(()=>!get('[aria-label="Choose a route point"]'),'pin chosen')
    }
    await pickOnMap(pickOrigin,-20)
    await pickOnMap(pickDestination,20)
    await wait(()=>lastRouteRequest?.origin && lastRouteRequest?.destination,'route from map pins')
    const fields = [...document.querySelectorAll('.gm-endpoint-inputs input')]
    check(fields.every(field=>field.value.startsWith('Map pin (')),'map pin labels missing')
    check(lastRouteRequest.origin.lng!==lastRouteRequest.destination.lng,'route did not use distinct pin coordinates')
    await click(pickDestination)
    await click('.gm-section-picker button')
    check(get('.gm-endpoint-inputs input[placeholder="Enter destination address"]').value===fields[1].value,'cancel lost destination pin')
    steps.push('pick both route endpoints directly on the map and cancel without losing destination')
    await wait(()=>get('.gm-route-item.selected'),'selected route')
    await wait(()=>get('.gm-route-item.selected')?.innerText.includes('Raised kerb') && get('.gm-osm-marker'),'automatic nearby OSM hint')
    await wait(()=>get('.gm-route-item.selected')?.innerText.includes('Narrow path (0.8 m) [SURVEY]'),'numeric campus hint')
    check(document.querySelectorAll('.gm-osm-marker').length===2,'expected kerb and narrow path markers only')
    steps.push('automatic OSM route hint without opening layers')
    check(!get('[aria-label="Campus destination"]'),'static landmark selector still shown')
    check(!get('.ap-map-actions') && !get('.gm-selected-details'),'directions clutter')
    check(get('.gm-route-item.selected').innerText.includes('Access unverified'),'cold start notice')
    await click('.gm-route-item.selected .gm-btn-subtle')
    check(get('.gm-selected-details').innerText.includes('Wheelchair'),'route profile should remain independent')
    check(get('.gm-selected-details').innerText.includes('Go forward'),'walking steps')
    await click('.gm-route-item.selected .gm-btn-subtle')
    steps.push('cold start, route details and steps')
    check(!get('.ap-destination'),'pin with no known destination information')
    const startButton='.gm-route-item.selected .btn-primary'
    await click(startButton)
    await wait(()=>get('.gm-nav-banner')?.innerText.includes('Raised kerb'),'nearby hint in navigation')
    check(get('.gm-nav-overlay').scrollWidth<=get('.gm-nav-overlay').clientWidth,'navigation horizontal overflow')
    await wait(()=>spoken.includes('Go forward'),'first navigation instruction')
    check(spoken.some(t=>t.includes('0 reported obstacles') && t.includes('1 potential mapped barrier')), 'separate counts')
    const nearby = () => spoken.filter(t=>t.includes('stairs nearby')).length
    const move = accuracy=>gpsUpdate({coords:{latitude:13.7556,longitude:100.62635,accuracy}})
    move(80)
    await delay(350)
    check(!nearby(),'early or inaccurate alert')
    move(3)
    await wait(nearby,'stairs reminder with map hidden')
    move(3)
    await delay(350)
    check(nearby()===1,'repeated warning')
    gpsUpdate({coords:{latitude:13.7556,longitude:100.626,accuracy:3}})
    await delay(80)
    steps.push('local map, separate counts, GPS threshold and once-only stairs reminder')
    check(!get('.gm-route-callout'),'redundant route label during navigation')
    await click('.gm-nav-footer .btn-outline-danger')
    await wait(()=>!get('.gm-nav-footer') && get('.gm-route-list'),'pause navigation')
    await delay(900)
    check(!get('.gm-nav-footer') && !!get('.gm-badge-danger'),'auto resumed after late detour')
    check(get('.gm-route-list').innerText.includes('Detour too long'),'detour alert hidden')
    check(get('.gm-route-list').innerText.includes('blockage'),'blocker alert hidden')
    await click('.gm-route-item .ap-route-choice')
    await click(startButton)
    check(reviewCount===1 && !get('.gm-nav-footer'),'cancel should keep navigation paused')
    accept=true
    await click(startButton)
    check(reviewCount===2 && !!get('.gm-nav-footer'),'manual confirmation')
    steps.push('GPS report, over-cap pause, late ORS, cancel and explicit start')
    await click('.gm-nav-footer .btn-primary')
    check(get('.gm-nav-footer').querySelectorAll('button').length===1,'duplicate finish buttons')
    await click('.gm-nav-footer .btn-primary')
    const selectedDestination='input[placeholder="Enter destination address"]'
    await wait(()=>get(selectedDestination),'directions after navigation')
    get(selectedDestination).focus()
    await change(selectedDestination,'clinic')
    await click('.gm-place-results [role="option"]')
    await click('.ap-destination summary')
    const destinationInfo=get('.ap-destination').innerText
    check(destinationInfo.includes('entrance') && destinationInfo.includes('Yes')
      && destinationInfo.includes('restroom') && destinationInfo.includes('No')
      && !destinationInfo.includes('parking') && destinationInfo.includes('Google Maps'), 'destination known and unknown fields mixed')
    steps.push('place search shows known destination fields from simulated Google Maps data')
    await wait(()=>[...document.querySelectorAll('.ap-route-choice')].some(card=>card.innerText.includes('Route 2 ·')),'second candidate')
    const alternate=[...document.querySelectorAll('.ap-route-choice')].find(card=>card.innerText.includes('Route 2 ·'))
    alternate.click()
    await delay(45)
    check(get('.gm-route-item.selected').innerText.includes('Earlier uneven paving'),'first barrier preview')
    await click('.gm-route-item.selected .gm-btn-subtle')
    const barriers=[...document.querySelectorAll('.gm-warning-row')]
    check(barriers.length===2 && barriers[0].innerText.includes('Earlier') &&
      barriers[1].innerText.includes('Later') && barriers.every(row=>row.innerText.includes('from start')),
      'obstacles missing estimated distances or walking order')
    steps.push('first barrier preview and estimated distances in walking order')
    await click('[aria-label="Close directions"]')

    await click('[aria-label="Voice destination"]')
    for (const [code, message] of failures) {
      await click('.ap-voice .btn-primary')
      await wait(()=>get('.ap-voice [role=status]').textContent.includes(message),code)
      check(!get('.ap-voice .btn-primary').disabled,'retry after '+code)
    }
    steps.push('speech error details preserved after end and retry enabled')
    const beforeVoice = locationRequests
    await click('.ap-voice .btn-primary')
    const destinationField = '[placeholder="Enter destination address"]'
    await wait(()=>get(destinationField)?.value==='the clinic','voice query in team search')
    await wait(()=>get(destinationField)?.value==='Fixture clinic' && spoken.includes('Fixture clinic'),'one match filled and spoken')
    for (const [answers,expected] of [
      [['repeat','number two'],'Library West'], [['east'],'Library East'], [['library','cancel'],'library']
    ]) {
      await click('[aria-label="Close directions"]')
      await click('[aria-label="Voice destination"]')
      commands.push('library',...answers)
      await click('.ap-voice .btn-primary')
      await wait(()=>!commands.length && get(destinationField)?.value===expected && !get('.gm-place-results'),'spoken choice '+expected)
    }
    check(spoken.filter(t=>t.includes('1. Library East. 2. Library West')).length===4,'read in order and repeat')
    check(!overlap,'microphone started during playback')
    steps.push('single match, repeat, number, name, ambiguity and cancel')
    check(locationRequests===beforeVoice && !get('.gm-nav-overlay'),'voice should only enter destination')
    steps.push('voice input handed to existing destination search')
    await finish({ok:true,steps})
  }
  window.addEventListener('DOMContentLoaded',()=>run().catch(e=>finish({ok:false,steps,error:e.message})))
}

const directory = await mkdtemp(join(tmpdir(),'accesspath-ui-'))
const root = new URL('../dist/', import.meta.url)
const [width,height]=(process.env.UI_SIZE || '1280,920').split(',').map(Number)
assert.ok(Number.isInteger(width) && width>0 && Number.isInteger(height) && height>0)
const index = (await readFile(new URL('index.html',root),'utf8'))
  .replace(/<link[^>]+https:[^>]+>/g,'')
  .replace('<body>', '<body><img hidden src="/hold">')
  .replace('<head>', '<head><script>('+exercise.toString()+')()</script>')
let done, hold
const result = new Promise(resolve=>{done=resolve})
const server = createServer(async (req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:")
  if(req.url==='/hold'){ hold=res; return }
  if(req.url==='/done'){
    let body=''
    for await (const chunk of req) body+=chunk
    res.end('ok')
    done(JSON.parse(body))
  } else if(req.url==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    // Edge clamps small headless windows. A same-origin frame gives the exact CSS viewport.
    res.end(`<!doctype html><style>body{margin:0}iframe{border:0;display:block}</style><iframe src="/app" width="${width}" height="${height}"></iframe>`)
  } else if(req.url==='/app'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end(index)
  } else if(/^\/assets\/[\w-]+\.(js|css)$/.test(req.url)){
    res.setHeader('Content-Type',req.url.endsWith('css')?'text/css':'text/javascript')
    res.end(await readFile(new URL(req.url.slice(1),root)))
  } else {res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const exe = process.env.BROWSER_BIN || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const child = spawn(exe,['--headless=new','--dump-dom','--no-default-browser-check','--disable-gpu','--no-first-run','--disable-background-networking','--disable-sync',
  '--user-data-dir='+directory,'--window-size='+[width+60,height+140].join(','),'http://127.0.0.1:'+server.address().port+'/'],
  {windowsHide:true,stdio:['ignore','ignore','pipe']})
const timer=setTimeout(()=>done({error:'Browser timeout'}),30000)
child.on('error',e=>done({error:e.message}))
child.stderr.resume()
child.on('exit',code=>{if(code) done({error:'Browser exited '+code})})
try {
  const report = await result
  console.log(report)
  assert.equal(report.ok,true)
} finally {
  clearTimeout(timer)
  hold?.end()
  server.close()
  await new Promise(resolve=>setTimeout(resolve,1800))
  server.closeAllConnections()
  if(child.pid && child.exitCode===null){
    const closed=once(child,'exit')
    child.kill()
    await closed
  }
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.match(basename(directory), /^accesspath-ui-[A-Za-z0-9]{6}$/)
  await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:250}).catch(error=>{
    if (!['EBUSY','EPERM'].includes(error.code)) throw error
    console.warn('Temporary profile still locked by browser; cleanup deferred.')
  })
}
