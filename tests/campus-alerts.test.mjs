import test from 'node:test'
import assert from 'node:assert/strict'
import { campusAlerts } from '../src/engine/campusAlerts.ts'

const route = [[13.7556,100.625],[13.7556,100.627]]
const feature = (id,tags,coords=[13.7556,100.626]) => ({id,tags,coords})
test('Ignore distant steps, untagged crossings and inaccessible businesses',()=>{
  assert.deepEqual(campusAlerts([feature('1',{highway:'steps'},[13.7562,100.626]),
    feature('2',{highway:'crossing'}),feature('3',{amenity:'cafe',wheelchair:'no'})],route,'wheelchair'),[])
})
test('Match profile-specific tags without inferring missing signals',()=>{
  const items=[feature('1',{highway:'crossing','traffic_signals:sound':'no'}),
    feature('2',{highway:'path',wheelchair:'limited'})]
  assert.deepEqual(campusAlerts(items,route,'vision').map(a=>a.id),['1'])
  assert.deepEqual(campusAlerts(items,route,'wheelchair').map(a=>a.id),['2'])
  assert.deepEqual(campusAlerts(items,route,'mobility'),[])
})
test('Deduplicate nearby stairs and sort them along the route',()=>{
  const step=(id,lng)=>feature(id,{highway:'steps'},[13.7556,lng])
  assert.deepEqual(campusAlerts([step('a',100.626),step('b',100.62601),step('c',100.6252)],route,'vision').map(x=>x.id),['c','a'])
})
