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

test('settings affect steering, acceleration, top speed and drivetrain; the start locks them',()=>{
  function run(tune,steer=0,ticks=8,late=''){
    const {act,read}=setup()
    act(0,'tune:'+tune)
    act(0,'time')
    if(late)act(0,'tune:'+late,3200)
    let car
    for(let i=0;i<ticks;i++){
      const now=3100+i*90
      act(0,'drive:1,'+(i>=5?steer:0),now)
      car=read(now+90).cars[0]
    }
    return car
  }
  assert.ok(run('100,100,125,awd').x>run('100,100,75,awd').x)
  assert.ok(run('100,125,100,awd',0,17).x>run('100,75,100,awd',0,17).x)
  assert.ok(run('125,100,100,awd',1).a>run('75,100,100,awd',1).a)
  assert.ok(run('100,100,100,rwd',1).a>run('100,100,100,awd',1).a)
  assert.ok(run('100,100,100,awd',1).a>run('100,100,100,fwd',1).a)
  assert.deepEqual(run('100,100,75,awd',0,8,'125,125,125,rwd'),run('100,100,75,awd'))
  assert.deepEqual(run('999,999,999,xyz'),run('125,125,125,awd'))
})
test('boost drains only while held and resumes from a partial charge',()=>{
  const {act,read}=setup()
  act(0,'time')
  act(0,'drive:1,0,1',3100)
  act(0,'drive:1,0',3400)
  assert.equal(read(3500).cars[0].charge,80)
  act(0,'drive:1,0,1',3550)
  act(0,'drive:1,0',3700)
  assert.equal(read(3800).cars[0].charge,70)
})
test('only forward travel through the blue zone replenishes boost',()=>{
  const {act,read}=setup()
  act(0,'time')
  let drainUntil=3400
  let zone=0,partial=false
  for(let t=3100;t<26000;t+=45){
    const c=read(t).cars[0]
    const [from,to]=Rally.chargeZones[zone]
    if(c.index<=from&&t>drainUntil+45)assert.ok(c.charge<100)
    if(c.charge>0&&c.charge<100)partial=true
    if(c.index>=to){
      assert.ok(partial)
      assert.equal(c.charge,100)
      drainUntil=t+300
      if(++zone===2)break
      partial=false
    }
    const i=c.index+5,[x,y]=Rally.point(i),a=Rally.angle(i)
    const error=Math.sin(Math.atan2(y+24*Math.cos(a)-c.y,x-24*Math.sin(a)-c.x)-c.a)
    act(0,'drive:1,'+(Math.abs(error)<.09?0:Math.sign(error))+(t<drainUntil?',1':''),t)
  }
  assert.equal(zone,2)
})
test('practice times separate laps and keeps finish-line settings when retuned',()=>{
  const race=Rally.race(()=>true,true),p={id:0,name:'Test'},players=new Map([[0,p]])
  race.command(p,'test',100)
  race.command(p,'tune:100,100,100,awd,110,coupe,#345abc',100)
  let start=100
  for(let t=100;t<60000;t+=60){
    const {cars:[c],lap}=race.tick(players,t)
    if(lap.start!==start){
      assert.equal(lap.previous,lap.start-start)
      assert.equal(lap.frames[0][0],0)
      assert.ok(lap.frames.length>100)
      assert.equal(lap.frames.at(-1)[0],lap.previous)
      assert.ok(Math.abs(Rally.ghostPose(lap.frames,lap.previous).x-c.x)<.1)
      assert.ok(lap.previous>5000)
      if(lap.number===3){
        assert.equal(lap.setup.body,'pickup')
        return
      }
      start=lap.start
      race.command(p,'tune:100,100,100,awd,100,pickup,#123abc',t)
      assert.equal(lap.setup.body,'coupe')
      assert.equal(lap.setup.frontGrip,110)
    }
    const [x,y]=Rally.point(c.index+5)
    const error=Math.sin(Math.atan2(y-c.y,x-c.x)-c.a)
    race.command(p,'drive:1,'+(Math.abs(error)<.12?0:Math.sign(error)),t)
  }
  assert.fail('second lap did not finish')
})
test('private practice allows live tuning without restarting or timing out',()=>{
  function run(grip){
    const race=Rally.race(()=>true,true),p={id:0,name:'Test'},players=new Map([[0,p]])
    race.command(p,'test',100)
    race.command(p,'drive:1,0',100)
    const before=race.tick(players,400).cars[0]
    assert.ok(before.speed>0)
    race.command(p,'tune:100,100,100,awd,'+grip+',formula,#ff00aa',400)
    assert.deepEqual(race.tick(players,400).cars[0],{...before,body:'formula',paint:'#ff00aa'})
    race.command(p,'drive:1,1',400)
    const car=race.tick(players,550).cars[0]
    assert.ok(!race.tick(players,181000).ended)
    return car.a
  }
  assert.ok(run(125)>run(75))
})
test('shared race rejects practice and locks validated custom paint and body at start',()=>{
  const {act,read}=setup()
  act(0,'test')
  assert.equal(read(100).cars.length,0)
  act(0,'tune:100,100,100,fwd,110,pickup,#123abc')
  act(0,'time')
  act(0,'tune:100,100,100,fwd,75,coupe,#ffffff')
  const car=read(3100).cars[0]
  assert.equal(car.body,'pickup')
  assert.equal(car.paint,'#123abc')
  assert.deepEqual(Rally.tuning({body:'unknown',paint:'red',grip:300}),{...Rally.tuning(),frontGrip:125,rearGrip:125})
})
test('inside line bypasses both outer charging strips',()=>{
  const {act,read}=setup()
  act(0,'time')
  act(0,'drive:1,0,1',3100)
  act(0,'drive:1,0',3400)
  for(let t=3400;t<30000;t+=45){
    const c=read(t).cars[0]
    assert.equal(c.charge,80)
    if(c.index>=Rally.size)return
    const i=c.index+5,[x,y]=Rally.point(i),a=Rally.angle(i)
    const error=Math.sin(Math.atan2(y-20*Math.cos(a)-c.y,x+20*Math.sin(a)-c.x)-c.a)
    act(0,'drive:1,'+(Math.abs(error)<.09?0:Math.sign(error)),t)
  }
  assert.fail('lap did not finish')
})
test('ghost replay interpolates by elapsed time and stops at the finish',()=>{
  const frames=[[0,10,50,3],[120,30,40,-3],[400,90,20,0]]
  const midway=Rally.ghostPose(frames,60)
  assert.equal(midway.x,20)
  assert.equal(midway.y,45)
  assert.ok(Math.abs(midway.a-Math.PI)<1e-6)
  assert.equal(Rally.ghostPose(frames,260).x,60)
  assert.equal(Rally.ghostPose(frames,401),null)
})
test('grip migrates from a single slider and each axle changes handling independently',()=>{
  const old=Rally.tuning({grip:85})
  assert.equal(old.frontGrip,85)
  assert.equal(old.rearGrip,85)
  const limited=Rally.tuning({frontGrip:30,rearGrip:130,top:50})
  assert.equal(limited.frontGrip,50)
  assert.equal(limited.rearGrip,125)
  assert.equal(limited.top,75)
  function turn(front,rear){
    const {act,read}=setup()
    act(0,'tune:100,100,100,awd,'+front+',rally,#123456,'+rear)
    act(0,'time')
    act(0,'drive:1,0',3100)
    read(3400)
    act(0,'drive:1,1',3400)
    return read(3650).cars[0]
  }
  const normal=turn(100,100)
  assert.ok(turn(50,100).a<normal.a)
  assert.ok(turn(100,50).y<normal.y)
})

test('bot race responds on the next frame and keeps a tap between broadcasts',()=>{
  const {act,read}=setup()
  act(0,'bots')
  act(0,'drive:1,0',3100)
  const car=read(3370).cars[0]
  act(0,'drive:1,1',3370)
  const frame=read(3386)
  assert.ok(frame.cars[0].a>car.a)
  act(0,'drive:1,0',3410)
  const after=read(3460).cars[0]
  assert.ok(after.a>car.a)
  assert.equal(read(3550).cars[0].a,after.a)
})

test('spectators see all three local cars without entering a shared race',()=>{
  const {players,act,read}=setup(),feed=Rally.tableFeed(nearRally)
  const driver=players.get(0),other=players.get(1)
  act(0,'tune:100,100,100,awd,100,formula,#123456,100')
  act(0,'bots')
  const cars=read(3100).cars,frame=Rally.tableFrame(cars)
  assert.ok(Buffer.byteLength('table:'+frame)<=256)
  feed.update(driver,frame,3100)
  const first=feed.read(players,3100)
  assert.deepEqual(first.map(c=>c.id),[0,-1,-2])
  assert.equal(first[0].body,'formula')
  assert.equal(first[0].paint,'#123456')
  act(0,'drive:1,1',3100)
  feed.update(driver,Rally.tableFrame(read(3300).cars),3300)
  const next=feed.read(players,3300)
  assert.notEqual(next[0].x,first[0].x)
  const mid=Rally.tableMotion(first,next,.5)
  assert.equal(mid[0].x,(first[0].x+next[0].x)/2)
  feed.update(other,frame,3350)
  assert.equal(feed.read(players,3350)[0].id,0)
  feed.update(driver,'',3360)
  assert.equal(feed.read(players,3360)[0].id,1)
  assert.equal(feed.read(players,4400),undefined)
  feed.update(driver,'[null,null,[0,0,0],[1,1,1],[99999,0,0]]',4500)
  assert.equal(feed.read(players,4500),undefined)
  feed.update(driver,frame,4600)
  driver.body.x[0]+=200
  assert.equal(feed.read(players,4610),undefined)
  feed.update(other,frame,4700)
  players.delete(1)
  assert.equal(feed.read(players,4710),undefined)
})

for(const mode of ['time','multi'])test(mode+' stays local and replays the same three laps with delayed packets',()=>{
  const {act,read}=setup(),sent=[]
  act(0,mode)
  if(mode==='multi'){act(1,'multi');act(0,'start')}
  const local=Rally.localDriver(3100,msg=>sent.push(msg))
  const grid=read(3000).cars[0]
  local.sync(grid,3000,100)
  local.input('drive:1,0',100)
  act(0,sent.shift(),3050)
  assert.equal(local.sample(190).x,grid.x)
  act(0,'run:3100:10000:drive:1,0,1',3100)
  assert.equal(read(3100).cars[0].charge,100)
  local.input('drive:1,-1',200)
  const turn=local.sample(216)
  assert.ok(turn.a<grid.a)
  local.input('drive:1,0',216)
  local.sync({...grid,x:0,a:8},3250,320)
  assert.equal(local.sample(320).a,turn.a)
  assert.ok(local.sample(320).x>grid.x)
  let car
  for(let time=350;time<120000;time+=45){
    car=local.sample(time)
    if(!car.finish){
      const [x,y]=Rally.point(car.index+5)
      const error=Math.sin(Math.atan2(y-car.y,x-car.x)-car.a)
      local.input('drive:1,'+(Math.abs(error)<.12?0:Math.sign(error)),time)
    }
    const now=time+2900
    if(time%315===35||car.finish){
      for(const msg of sent.splice(0))act(0,msg,now)
    }
    const remote=read(now).cars[0]
    if(car.finish){
      assert.equal(remote.finish,car.finish)
      assert.deepEqual([remote.x,remote.y,remote.a],[car.x,car.y,car.a])
      break
    }
    local.sync(remote,now,time)
  }
  assert.ok(car.finish>0)
})

test('local boost release and steering replay with the same remaining charge',()=>{
  const {act,read}=setup()
  act(0,'time')
  let now=3100
  const local=Rally.localDriver(3100,msg=>act(0,msg,now))
  local.sync(read(now).cars[0],now,now)
  local.input('drive:1,0,1',now)
  local.input('drive:1,-1,1',now+=150)
  local.input('drive:1,-1',now+=150)
  const car=local.sample(now+=150)
  const replay=read(now).cars[0]
  assert.ok(Math.abs(car.charge-80)<1e-8)
  assert.equal(replay.charge,car.charge)
  assert.equal(replay.boostHeld,false)
  assert.equal(replay.x,car.x)
})
