const test=require('node:test')
const assert=require('node:assert/strict')
const {tick,players,leave,saveWorld,restoreWorld}=require('./server')
const {meadow,setThaw,hiveBase,nectarCapacity}=require('./world')

test('bees share blooming patches and turn their cargo into persistent honey only at the entrance',t=>{
  let now=Date.now()
  t.mock.method(Date,"now",()=>now)
  const beds=meadow()
  const isolated=beds.filter(b=>beds.every(c=>b===c||Math.hypot(b.x-c.x,b.z-c.z)>85))
  const p={node:0,id:1}
  leave(p)
  p.bee=true
  p.body={ground:true,forward:[0,0,-1],n:[0,-1,0]}
  players.set(1,p)
  const saved=saveWorld()
  t.after(()=>{players.clear();setThaw(0);restoreWorld(saved)})
  const visit=(bed,y=270)=>{
    p.body.x=[bed.x,y,bed.z]
    tick()
  }
  setThaw(0)
  visit(isolated[0])
  assert.ok(!p.nectar)
  setThaw(1)
  visit(isolated[0],200)
  assert.ok(!p.nectar)
  visit(isolated[0])
  tick()
  assert.equal(p.nectar,1)
  const other={...p,id:2,nectar:0}
  players.set(2,other)
  tick()
  assert.equal(other.nectar,0)
  players.delete(2)
  for(let i=1;i<=nectarCapacity;i++)visit(isolated[i])
  assert.equal(p.nectar,nectarCapacity)
  const [x,,z]=hiveBase
  p.body.x=[x,270,z-28]
  tick()
  assert.equal(saveWorld().honey,0)
  p.body.x=[x,270,z+28]
  tick()
  tick()
  assert.ok(!p.nectar)
  const delivered=saveWorld()
  assert.equal(delivered.honey,nectarCapacity)
  now+=20001
  visit(isolated[0])
  assert.equal(p.nectar,1)
  restoreWorld({...saved,honey:undefined})
  assert.equal(saveWorld().honey,0)
  restoreWorld(delivered)
  assert.equal(saveWorld().honey,nectarCapacity)
})
