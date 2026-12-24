const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {EventEmitter}=require('node:events')
const {identify,storage}=require('./worms')
const {leave,command}=require('./server')

function browser(){
  const req={headers:{}}
  identify(req,{setHeader(k,v){if(k==='Set-Cookie')req.headers.cookie=v.split(';')[0]}})
  return req
}
function setup(t){
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-save-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const players=new Map()
  let store=storage(dir)
  function join(req){
    const ws=new EventEmitter()
    ws.close=code=>{ws.code=code}
    return {p:store.join(req,ws,players,leave),ws}
  }
  return {join,players,restart(){store.flush();players.clear();store=storage(dir)}}
}

test('rejoining restores score, length and location even if the old slot is occupied',t=>{
  const {join,players,restart}=setup(t),req=browser()
  const {p,ws}=join(req)
  command(p,'name:Õun')
  command(p,'surface')
  command(p,'down')
  Object.assign(p,{score:80,length:11,walk:Date.now()+1000,tree:1})
  assert.ok(p.body.ground)
  ws.emit('close')
  assert.equal(players.size,0)
  restart()
  const other=join(browser()).p
  command(other,'name:Õun')
  assert.equal(other.score,0)
  const restored=join(req).p
  assert.notEqual(restored.id,other.id)
  assert.equal(restored.name,'Õun')
  assert.equal(restored.length,11)
  assert.equal(restored.score,80)
  assert.equal(restored.tree,1)
  assert.equal(restored.walk,0)
  assert.deepEqual(restored.body,p.body)
})

test('reload replaces the old connection without duplicating or losing the worm',t=>{
  const {join,players,restart}=setup(t),req=browser()
  const {p,ws}=join(req)
  p.length=13
  p.score=100
  command(p,'surface')
  const next=join(req).p
  ws.emit('close')
  assert.equal(ws.code,4001)
  assert.equal(players.size,1)
  assert.equal(players.get(p.id),next)
  assert.deepEqual(next.body,p.body)
  next.apple=0
  next.node=5
  restart()
  const restored=join(req).p
  assert.equal(restored.apple,-1)
  assert.equal(restored.node,0)
  assert.equal(restored.body,null)
  assert.equal(restored.length,13)
  assert.equal(restored.score,100)
})

test('only the worm that reaches the unlocked crown keeps it after leaving and reconnecting',t=>{
  const {join,restart}=setup(t),req=browser()
  const {p}=join(req)
  const route='ulluuurrlllllluurruulluuddrrrrrrrrrrrruuddlllllluu'
  function walk(steps){
    command(p,'cave:enter')
    for(const step of steps)command(p,'cave:'+step)
    command(p,'cave:exit')
  }
  walk(route)
  assert.ok(!p.crowned)
  p.body={ground:true,x:[1298,290,584],n:[0,-1,0],forward:[0,0,-1]}
  walk('ulluuurruurruulluu')
  assert.ok(!p.crowned)
  walk(route)
  assert.equal(p.crowned,true)
  restart()
  assert.ok(!join(browser()).p.crowned)
  assert.equal(join(req).p.crowned,true)
})

test('reconnecting in flight preserves bee form and nectar without stale motion or minigames',t=>{
  const {join,restart}=setup(t),req=browser()
  const {p}=join(req)
  Object.assign(p,{bee:true,nectar:4,airVelocity:[3,2,1],walk:Date.now()+500,
    body:{ground:true,x:[150,65,880],n:[0,-1,0],forward:[0,0,-1]}})
  const live=join(req).p
  assert.ok(live.bee)
  assert.equal(live.nectar,4)
  assert.equal(live.airVelocity,undefined)
  assert.equal(live.walk,0)
  live.flower={until:Date.now()+10000}
  restart()
  const restored=join(req).p
  assert.ok(restored.bee)
  assert.equal(restored.nectar,4)
  assert.deepEqual(restored.body,p.body)
  assert.equal(restored.flower,undefined)
})

test('the next gate, running clock and camera survive live replacement and disk recovery',t=>{
  const {join,restart}=setup(t),req=browser()
  const {p}=join(req)
  const course={index:42,start:Date.now()-42000}
  Object.assign(p,{bee:true,course,look:[1.2,-.3],nectar:2,
    body:{ground:true,x:[-145,-160,-145],n:[0,-1,0],forward:[0,0,-1]}})
  const live=join(req)
  assert.deepEqual(live.p.course,course)
  assert.deepEqual(live.p.look,p.look)
  live.ws.emit('close')
  restart()
  const restored=join(req).p
  assert.deepEqual(restored.course,course)
  assert.deepEqual(restored.body,p.body)
  assert.deepEqual(restored.look,p.look)
  assert.equal(restored.nectar,2)
  command(restored,'course:quit')
  restart()
  assert.ok(!join(req).p.course)
})
