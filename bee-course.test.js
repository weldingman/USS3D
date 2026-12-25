const test=require('node:test')
const assert=require('node:assert/strict')
const course=require('./bee-course')
const {bridges,bridgeHeight,nectarCapacity,rallyIsland}=require('./world')
const {path}=require('./rally')
const {players,leave,tick,command}=require('./server')

function pilot(nectar=0){
  const p={node:0,id:0}
  leave(p)
  Object.assign(p,{bee:true,nectar,body:{x:course.start.slice(),ground:true,n:[0,-1,0],forward:[0,0,-1]}})
  return p
}

test('race starts only at the flagged hive and blocks other bee activities until quit',()=>{
  const p=pilot()
  p.body.x=[0,270,500]
  command(p,'course:start')
  assert.ok(!p.course)
  p.body.x=course.start.slice()
  command(p,'course:start')
  const run=p.course
  assert.equal(run.index,0)
  p.body.x=[190,270,815]
  command(p,'landBee')
  command(p,'course:start')
  assert.equal(p.course,run)
  assert.ok(p.bee)
  command(p,'course:quit')
  assert.ok(!p.course)
})

test('both bridges require crossing the opening and the rally lap closes on its starting gate',()=>{
  const {gates,lapStart,lapEnd,rallyLine,crossed}=course
  const under=gates.filter(g=>g.label==='Silla alt läbi')
  assert.equal(under.length,bridges.length)
  for(const [i,g] of under.entries()){
    const [x,y,z]=g.point
    assert.equal(x,bridges[i].x)
    const deck=290-bridgeHeight(z-bridges[i].z)
    assert.ok(y-g.vertical>deck+4&&y+g.vertical<290)
    assert.ok(crossed(g,[x+12,y,z],[x-8,y,z]))
    assert.ok(!crossed(g,[x+12,deck-10,z],[x-8,deck-10,z]))
    assert.ok(!crossed(g,[x+12,y,z+35],[x-8,y,z+35]))
  }
  assert.deepEqual(gates[lapStart].point,gates[lapEnd].point)
  assert.equal(rallyLine.length,path.length)
  path.forEach(([x,z],i)=>assert.deepEqual(rallyLine[i],[rallyIsland[0]+(x-500)*.76,-175,rallyIsland[2]+(z-300)*.76]))
})

test('normal movement commands complete every gate with empty and full cargo',t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  t.after(()=>players.clear())
  let flight
  course.onFinish=row=>{flight=row}
  t.after(()=>delete course.onFinish)
  for(const nectar of [0,nectarCapacity]){
    const p=pilot(nectar)
    players.set(0,p)
    command(p,'course:start')
    const start=now
    let completed=0
    for(let i=0;i<2000&&p.course;i++){
      const target=course.gates[p.course.index].point
      const [x,y,z]=target.map((v,k)=>v-p.body.x[k])
      const yaw=Math.atan2(x,-z),pitch=Math.atan2(y,Math.hypot(x,z))
      command(p,'look:'+yaw+','+pitch)
      command(p,'m'+Math.round(1000*Math.cos(yaw))+','+Math.round(1000*Math.sin(yaw)))
      now+=90
      tick()
      if(p.course?.index!==completed)completed++
    }
    assert.equal(completed,course.gates.length)
    assert.equal(p.courseResult.time,now-start)
    assert.equal(flight.time,now-start)
    assert.equal(flight.splits.length,course.gates.length)
    assert.equal(flight.splits.at(-1),flight.time)
    assert.equal(flight.frames.at(-1)[0],flight.time)
    assert.deepEqual(flight.frames[0],[0,...course.start])
    assert.equal(p.courseBest,p.courseResult.time)
    assert.equal(p.nectar,nectar)
    assert.ok(p.bee&&!p.course)
  }
})

test('steep input at both altitude limits still moves forward during a race',t=>{
  t.after(()=>players.clear())
  const {flightArea}=require('./world')
  for(const [y,pitch] of [[flightArea.floor,1.5708],[flightArea.ceiling,-1.5708]]){
    const p=pilot()
    players.set(0,p)
    command(p,'course:start')
    p.body.x=[270,y,425]
    command(p,'look:0,'+pitch)
    for(let i=0;i<8;i++){command(p,'m1000,0');tick()}
    assert.equal(p.body.x[1],y)
    assert.ok(p.body.x[2]<370)
    assert.equal(p.course.index,0)
  }
})

test('a short input delay does not kill thrust and a lost control still expires',t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  t.after(()=>players.clear())
  const p=pilot()
  players.set(0,p)
  command(p,'course:start')
  command(p,'m1000,0')
  for(let i=0;i<5;i++){
    now+=90
    const speed=Math.hypot(...(p.airVelocity||[]))
    tick()
    assert.ok(Math.hypot(...p.airVelocity)>speed)
  }
  now+=200
  const speed=Math.hypot(...p.airVelocity)
  tick()
  assert.ok(Math.hypot(...p.airVelocity)<speed)
  assert.ok(p.course)
})

test('both underpasses work from the approach ring during short outages and reject overflight',()=>{
  const flight=require('./bee-flight')
  for(const [index,gate] of course.gates.entries()){
    if(gate.label!=='Silla alt läbi')continue
    for(const above of [false,true]){
      const p=pilot()
      p.body.x=course.gates[index-1].point.slice()
      if(above)p.body.x[1]=220
      p.body.forward=[-1,0,0]
      p.course={index,start:100}
      p.beeTime=1000
      const samples=Array.from({length:20},()=>[1000,0,0,0])
      flight.replay(p,samples,2800)
      assert.ok(p.body.x[0]<gate.point[0]-32)
      assert.equal(p.course.index,above?index:index+1)
      const position=p.body.x
      flight.replay(p,samples,2800)
      assert.equal(p.body.x,position)
      flight.replay(p,[[1000,0,Infinity,0]],3000)
      assert.equal(p.body.x,position)
    }
  }
})

test('three fastest flights survive and replay at their recorded pace',()=>{
  let rows=[]
  for(const time of [800,500,700,400,900]){
    rows=course.rank(rows,{time,frames:[[0,0,0,0],[100,10,0,0],[time,10,30,0]]})
  }
  assert.deepEqual(rows.map(row=>row.time),[400,500,700])
  assert.deepEqual(course.pose(rows[0],250).point,[10,15,0])
  assert.deepEqual(course.pose(rows[0],450).point,[5,0,0])
})

test('timed ghosts start with each pilot and only loop on an idle course',()=>{
  const flight={time:400,frames:[[0,0,0,0],[400,40,0,0]]}
  const run={start:1250}
  assert.deepEqual(course.pose(flight,1250,run).point,[0,0,0])
  assert.deepEqual(course.pose(flight,1450,run).point,[20,0,0])
  assert.equal(course.pose(flight,1650,run),null)
  assert.equal(course.pose(flight,1700,run),null)
  assert.deepEqual(course.pose(flight,1700,{start:1600}).point,[10,0,0])
  assert.deepEqual(course.pose(flight,1700).point,[10,0,0])
})

test('ghost lead uses only the last gate crossed by both pilots',()=>{
  const flight={splits:[900,2300,3000]}
  const run={start:10000,index:2,splits:[1100,2000]}
  assert.equal(course.gap(flight,run,10900),null)
  assert.deepEqual(course.gap(flight,run,12000),{gate:1,lead:200})
  assert.deepEqual(course.gap(flight,run,12300),{gate:2,lead:-300})
  assert.deepEqual(course.gap(flight,run,13100),{gate:2,lead:-300})
  assert.equal(course.gap(flight,null,13100),null)
})

test('legacy ghost frames recover gate times in order',()=>{
  const frames=course.gates.flatMap(({point,normal},i)=>[-1,1].map(side=>
    [i*100+50+side*25,...point.map((v,k)=>v+side*normal[k])]))
  assert.deepEqual(course.recoverSplits(frames),course.gates.map((_,i)=>i*100+75))
})

test('ghost trail follows turns, fades after finish and never bridges laps',()=>{
  const flight={time:1800,frames:[[0,0,0,0],[900,90,0,0],[1800,90,90,0]]}
  const run={start:5000}
  const path=course.trail(flight,6350,run)
  assert.deepEqual(path[0].point,[90,45,0])
  assert.deepEqual(path[5].point,[90,0,0])
  assert.deepEqual(path.at(-1).point,[0,0,0])
  assert.ok(path.every((p,i)=>!i||p.strength<path[i-1].strength))
  assert.ok(course.trail(flight,7100,run)[0].strength<1)
  assert.deepEqual(course.trail(flight,8420,run),[])
  assert.deepEqual(course.trail(flight,1800),[{point:[0,0,0],strength:1}])
})
