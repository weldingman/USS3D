const test=require('node:test')
const assert=require('node:assert/strict')
const {command,tick,players,leave,saveWorld,restoreWorld}=require('./server')
const {meadow,setThaw,hiveBase,hiveClearance,nectarCapacity}=require('./world')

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
  const hit=()=>command(p,'drop:'+p.flower.hits+':'+p.flower.petal)
  const land=()=>command(p,'flower:'+p.bloom)
  const harvest=()=>{land();hit();hit();hit()}
  setThaw(0)
  visit(isolated[0])
  command(p,'flower:'+isolated[0].id)
  assert.ok(!p.flower)
  setThaw(1)
  visit(isolated[0],200)
  assert.equal(p.bloom,undefined)
  visit(isolated[0])
  tick()
  assert.ok(!p.nectar)
  assert.equal(p.bloom,isolated[0].id)
  const other={...p,id:2,body:{...p.body}}
  players.set(2,other)
  land()
  command(other,'flower:'+isolated[0].id)
  assert.ok(!other.flower)
  players.delete(2)
  const point=p.body.x
  command(p,'m1000,0')
  tick()
  assert.deepEqual(p.body.x,point)
  command(p,'drop:0:'+((p.flower.petal+1)%5))
  assert.equal(p.flower.hits,0)
  hit()
  command(p,'flower:cancel')
  assert.ok(!p.nectar&&!p.flower)
  visit(isolated[0])
  land()
  now+=20001
  tick()
  assert.ok(!p.nectar&&!p.flower)
  visit(isolated[0])
  land()
  hit();hit()
  assert.ok(!p.nectar)
  hit()
  assert.equal(p.nectar,1)
  assert.ok(!p.flower)
  visit(isolated[0])
  assert.equal(p.bloom,undefined)
  for(let i=1;i<nectarCapacity;i++){
    visit(isolated[i])
    harvest()
  }
  visit(isolated[nectarCapacity])
  assert.equal(p.bloom,undefined)
  assert.equal(p.nectar,nectarCapacity)
  const [x,ground,z]=hiveBase
  const doorY=ground-hiveClearance-10
  for(const height of [1,2]){
    p.body.x=[x,ground-height,z+95]
    for(let i=0;i<14;i++){
      command(p,'m1000,0')
      tick()
      assert.ok(!p.comb)
      assert.equal(p.nectar,nectarCapacity)
      assert.equal(p.body.x[1],ground-height)
    }
    assert.ok(p.body.x[2]<z-30)
    command(p,'stop')
    delete p.airVelocity
  }
  p.body.x=[x,doorY,z-28]
  tick()
  assert.equal(saveWorld().honey,0)
  p.body.x=[x,doorY,z+28]
  tick()
  assert.equal(p.comb.hits,0)
  command(p,'landBee')
  command(p,'m1000,0')
  tick()
  assert.deepEqual(p.body.x,[x,doorY,z+28])
  assert.equal(saveWorld().honey,0)
  command(p,'comb:cancel')
  tick()
  assert.ok(!p.comb)
  assert.equal(p.nectar,nectarCapacity)
  p.body.x=[x,doorY,z+28]
  tick()
  const press=ms=>{
    now=p.comb.start+ms
    const action='comb:'+p.comb.start+':'+now
    command(p,action)
    command(p,action)
  }
  press(50)
  assert.equal(p.comb.hits,0)
  assert.equal(p.comb.missed,true)
  press(1100)
  assert.equal(p.comb.hits,1)
  press(580)
  assert.equal(p.comb.hits,2)
  assert.equal(saveWorld().honey,0)
  assert.equal(p.nectar,nectarCapacity)
  press(1080)
  tick()
  assert.ok(!p.comb)
  assert.ok(!p.nectar)
  const delivered=saveWorld()
  assert.equal(delivered.honey,nectarCapacity)
  now+=20001
  visit(isolated[0])
  harvest()
  assert.equal(p.nectar,1)
  restoreWorld({...saved,honey:undefined})
  assert.equal(saveWorld().honey,0)
  restoreWorld(delivered)
  assert.equal(saveWorld().honey,nectarCapacity)
})
