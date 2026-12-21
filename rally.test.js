const test=require('node:test')
const assert=require('node:assert/strict')
const Rally=require('./rally')
const {nearRally,rallyIsland,hedge}=require('./world')
function setup(){
  const race=Rally.race(nearRally),players=new Map()
  for(let id=0;id<3;id++)players.set(id,{id,name:'Uss '+id,apple:-1,body:{ground:true,x:rallyIsland.slice()}})
  return {players,act:(id,cmd,t=100)=>race.command(players.get(id),cmd,t),read:t=>race.tick(players,t)}
}
test('rally requires a nearby worm and at least two players for a multiplayer start',()=>{
  const {players,act,read}=setup()
  players.get(0).body.x[0]+=200
  act(0,'multi')
  assert.equal(read(100).cars.length,0)
  players.get(0).body.x[0]-=200
  act(0,'multi');act(0,'start')
  assert.equal(read(200).start,0)
  act(1,'multi');act(2,'start');act(1,'multi')
  assert.equal(read(250).start,0)
  act(1,'start',300);act(2,'multi')
  const startX=read(3100).cars[0].x
  act(0,'drive:1,0',3200)
  assert.equal(read(3299).cars[0].x,startX)
  const grid=read(3500)
  assert.equal(grid.cars.length,2)
  assert.ok(grid.cars[0].x>startX)
  act(0,'reset',3600)
  assert.equal(read(3600).cars[0].index,grid.cars[0].index)
  players.delete(0)
  assert.equal(read(3700).cars.length,1)
  act(1,'leave')
  assert.equal(read(3800).mode,'')
})
test('computer cars finish three laps and a stationary car cannot win',()=>{
  const {act,read}=setup()
  act(0,'bots')
  let result
  for(let t=100;t<90000;t+=90){
    result=read(t)
    if(result.ended)break
  }
  assert.ok(result.ended)
  assert.equal(result.cars[0].finish,0)
  for(const car of result.cars.slice(1)){
    assert.ok(car.finish>0)
    assert.ok(car.index>=Rally.laps*Rally.size)
  }
})
test('a human can drive a full race with steering inputs alone',()=>{
  const {act,read}=setup()
  act(0,'time')
  let result
  for(let t=100;t<120000;t+=90){
    result=read(t)
    if(result.ended)break
    const car=result.cars[0],[x,y]=Rally.point(car.index+5)
    const error=Math.sin(Math.atan2(y-car.y,x-car.x)-car.a)
    act(0,'drive:1,'+(Math.abs(error)<.12?0:Math.sign(error)),t)
  }
  assert.ok(result.cars[0].finish>0)
})
test('rally hedge excludes hedgehogs',()=>{
  const {hedgehogs,hunt}=require('./server')
  const h=hedgehogs[0],[x,,z]=rallyIsland
  Object.assign(h,{x,z})
  hunt(100)
  assert.ok(Math.hypot(h.x-x,h.z-z)>hedge.radius+hedge.halfWidth)
})
test('a late arrival cannot join mid-race and leaving the island removes a driver',()=>{
  const {act,read,players}=setup()
  act(0,'multi');act(1,'multi');act(0,'start')
  act(2,'multi',4000)
  assert.deepEqual(read(4000).cars.map(c=>c.id),[0,1])
  players.get(0).body.x[0]+=200
  assert.deepEqual(read(4100).cars.map(c=>c.id),[1])
  act(1,'leave')
  act(2,'time',4300)
  assert.equal(read(4350).mode,'time')
})
