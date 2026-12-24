const test=require('node:test')
const assert=require('node:assert/strict')
const {command,tick,leave,players,hedgehogs}=require('./server')
// Patrol positions must not leak from one movement scenario into the next.
const initialPatrol=hedgehogs.map(h=>({...h}))
test.beforeEach(()=>{
  hedgehogs.forEach((h,i)=>Object.assign(h,initialPatrol[i]))
  for(const a of require('./server').apples)Object.assign(a,{gone:new Set(),chunks:[],reset:0,detached:0,eaten:0,fallAt:0})
})
const {attach,crawl,bark,joints}=require('./world')
function check(body){
  assert.ok(Math.abs(bark(body.x).distance)<.02)
  assert.ok(Math.abs(Math.hypot(...body.forward)-1)<.001)
}
test('walk around trunk, stop, change direction and preserve position',()=>{
  const p={node:0}
  leave(p);players.set(0,p)
  command(p,'surface')
  const start=p.body.x
  for(let i=0;i<18;i++){
    command(p,'m0,1000');tick();check(p.body)
  }
  assert.ok(p.body.x[2]<-15)
  const back=p.body.x
  command(p,'stop');tick()
  assert.deepEqual(p.body.x,back)
  command(p,'m1000,0');tick()
  assert.ok(p.body.x[1]<back[1])
  assert.notDeepEqual(p.body.x,start)
  players.clear()
})
test('circle a branch and crawl along its underside',()=>{
  const mid=joints[4].map((x,i)=>(x+joints[5][i])/2)
  let body=attach([mid[0],mid[1]-10,mid[2]],[-1,0,0])
  for(let j=0;j<29;j++){body=crawl(body,0,1);check(body)}
  assert.ok(body.x[1]>mid[1])
  const under=body.x
  for(let j=0;j<20;j++){body=crawl(body,1,0);check(body)}
  assert.ok(body.x[0]<under[0]-10)
})
test('apple skin movement leaves fruit intact until an exposed cube is chosen',()=>{
  const {land,apples}=require('./server')
  const {pickBlock}=require('./world')
  const p={node:5,score:0}
  players.set(1,p)
  land(p,0)
  const target=()=>{
    const dir=p.body.n.map(v=>-v)
    const eye=p.body.x.map((v,i)=>v-dir[i]*16)
    return pickBlock(0,eye,dir,apples[0].gone)
  }
  const first=target()
  for(let i=0;i<20;i++){command(p,'m1000,0');tick()}
  command(p,'stop')
  assert.equal(p.score,0)
  assert.equal(apples[0].gone.size,0)
  const k=target()
  assert.ok(k&&k!==first)
  const ray=p.body.n.map(v=>-v).join(',')
  command(p,'bite:'+first+':'+ray)
  assert.equal(p.score,0)
  command(p,'bite:'+k+':'+ray)
  assert.equal(p.score,10)
  assert.equal(p.pos.join(','),k)
  command(p,'peel')
  assert.equal(p.body.peel,0)
  assert.equal(apples[0].gone.size,1)
  command(p,'back')
  assert.equal(p.body.peel,undefined)
  players.clear()
})
test('last stem support drops fruit with both riders, then eating resumes',()=>{
  const {apples,land}=require('./server')
  const p={node:7,score:0,last:0},q={node:7,score:0}
  leave(p);land(q,1);players.set(0,p);players.set(1,q)
  command(p,'n7')
  assert.deepEqual(p.pos,[-1,0,0])
  for(const d of [1,0,0]){p.last=0;command(p,'d'+d)}
  assert.equal(apples[1].detached,0)
  p.last=0;command(p,'d3')
  assert.ok(apples[1].detached)
  command(q,'back');tick()
  assert.equal(q.body.peel,1)
  assert.equal(p.apple,1)
  apples[1].detached-=3000
  p.last=0;command(p,'d0')
  assert.equal(p.score,60)
  command(p,'back')
  assert.equal(p.node,0)
  command(p,'g1')
  assert.equal(p.body.peel,1)
  players.clear()
})
test('walk from fallen apple to another apple and climb the trunk',()=>{
  const {land,apples}=require('./server')
  const {fruitCenter}=require('./world')
  const p={score:0}
  players.set(0,p)
  for(const i of [0,4])apples[i].detached=Date.now()-4000
  land(p,0)
  command(p,'ground')
  assert.ok(p.body.ground)
  const [x,,z]=p.body.x,[a,,b]=p.body.forward
  const [u,,v]=fruitCenter(4)
  const angle=Math.atan2(-b*(u-x)+a*(v-z),a*(u-x)+b*(v-z))
  for(let i=0;i<60&&p.body?.ground;i++){
    command(p,'m'+Math.round(1000*Math.cos(angle))+','+Math.round(1000*Math.sin(angle)))
    tick()
  }
  assert.equal(p.apple,4)
  assert.equal(p.pos[1],6)
  assert.equal(p.score,10)
  command(p,'ground')
  for(let i=0;i<60&&p.body.ground;i++){command(p,'m1000,0');tick()}
  assert.equal(p.body.limb,1)
  const initial=p.body.x[1]
  command(p,'m1000,0');tick()
  assert.ok(p.body.x[1]<initial)
  players.clear()
})
test('walk from the first trunk to the second and eat an independent apple',()=>{
  const {apples}=require('./server')
  const p={node:0,score:0}
  leave(p);players.set(0,p)
  command(p,'surface')
  command(p,'down')
  assert.ok(p.body.ground)
  for(let i=0;i<80&&p.body.ground;i++){command(p,'m1000,0');tick()}
  assert.equal(p.tree,1)
  assert.equal(p.body.limb,1)
  const before=apples[0].gone.size
  command(p,'n5')
  for(let i=0;i<40;i++)tick()
  assert.equal(p.apple,6)
  assert.equal(apples[6].gone.size,1)
  assert.equal(apples[0].gone.size,before)
  players.clear()
})
test('player names support Estonian letters, length limits and fallback',()=>{
  const p={id:2}
  command(p,'name:  Õuna   Ülo! ')
  assert.equal(p.name,'Õuna Ülo')
  command(p,'name:1234567890123456789')
  assert.equal(p.name.length,16)
  command(p,'name:<>')
  assert.equal(p.name,'Uss 3')
})
test('each fresh cube adds a link, empty cells and leaving do not',()=>{
  const p={id:0,node:9,last:0,score:0}
  leave(p);players.set(0,p);tick()
  assert.equal(p.links.length,3)
  command(p,'n9')
  assert.equal(p.length,4)
  for(let i=0;i<5;i++){
    p.last=0;command(p,'d1');tick()
    assert.equal(p.links.length,5+i)
  }
  p.last=0;command(p,'d3');tick()
  assert.equal(p.length,9)
  command(p,'back');tick()
  assert.equal(p.links.length,9)
  assert.equal(p.score,60)
  players.clear()
})
test('turning the head while stationary leaves the body in place',()=>{
  const p={node:0}
  leave(p);command(p,'surface')
  const before=JSON.stringify(p.body)
  command(p,'look:1.5708,-0.5')
  assert.deepEqual(p.look,[1.5708,-.5])
  command(p,'look:NaN,2')
  assert.deepEqual(p.look,[1.5708,-.5])
  assert.equal(JSON.stringify(p.body),before)
  assert.equal(p.walk,0)
  command(p,'look:off')
  assert.equal(p.look,undefined)
})

function groundPlayer(id,x,z,forward){
  const p={id,node:0,score:0}
  leave(p)
  p.body={ground:true,x:[x,290,z],n:[0,-1,0],forward}
  players.set(id,p)
  return p
}
test('crossing another tail leaves both worms and their scores intact',()=>{
  const {scraps}=require('./server')
  const p=groundPlayer(0,200,200,[1,0,0])
  const rival=groundPlayer(1,216,210,[0,0,1])
  tick()
  const tail=rival.links.map(link=>link.slice())
  command(p,'m1000,0')
  tick()
  assert.deepEqual(rival.links,tail)
  assert.deepEqual([p.length,rival.length,p.score,rival.score],[3,3,0,0])
  assert.equal(scraps.size,0)
  players.clear()
})
test('a ground turn does not bite links that follow the head through its old position',()=>{
  const {scraps}=require('./server')
  const p=groundPlayer(0,200,200,[1,0,0])
  p.length=14
  tick()
  for(const drive of ['1000,0','1000,0','1000,0','1000,0','966,259','0,1000']){
    command(p,'m'+drive)
    tick()
  }
  assert.equal(p.length,14)
  assert.equal(p.score,0)
  assert.equal(scraps.size,0)
  players.clear()
})
test('reversing into your own tail cannot cut it or earn points',()=>{
  const {scraps}=require('./server')
  const p=groundPlayer(0,200,200,[1,0,0])
  tick()
  command(p,'link:live:0:1:190,290,200')
  command(p,'m-1000,0')
  tick()
  assert.deepEqual([p.length,p.links.length,p.score],[3,3,0])
  assert.equal(scraps.size,0)
  players.clear()
})
test('unequal worms pass head-on without a reset or transfer of points',()=>{
  const small=groundPlayer(1,225,200,[-1,0,0])
  const big=groundPlayer(0,200,200,[1,0,0])
  small.score=90
  big.length=7;big.score=40
  tick()
  command(small,'m1000,0');command(big,'m1000,0')
  tick();tick()
  assert.ok(big.body.x[0]>small.body.x[0])
  assert.deepEqual([big.length,big.links.length,big.score],[7,7,40])
  assert.deepEqual([small.length,small.links.length,small.score],[3,3,90])
  players.clear()
})
test('equal heads pass without cutting each other',()=>{
  const a=groundPlayer(0,200,200,[1,0,0])
  const b=groundPlayer(1,220,200,[-1,0,0])
  tick()
  command(a,'m1000,0');command(b,'m1000,0');tick();tick()
  assert.equal(a.length,3)
  assert.equal(b.length,3)
  assert.equal(a.score+b.score,0)
  players.clear()
})
test('eating the central column detaches an apple with intact stem support',()=>{
  const p={id:0,node:5,tree:2,score:0,last:0}
  leave(p);players.set(0,p);command(p,'n5')
  const a=require('./server').apples[p.apple]
  for(const d of [1,0,1,1]){p.last=0;command(p,'d'+d)}
  assert.equal(a.detached,0)
  p.last=0;command(p,'d1')
  assert.ok(a.detached)
  assert.ok(!a.gone.has('1,0,0'))
  a.detached-=3000
  command(p,'ground')
  assert.ok(p.body.ground)
  players.clear()
})

test('worms pass through loose tails without eating them',()=>{
  const {scraps}=require('./server')
  const p=groundPlayer(0,200,200,[1,0,0])
  const links=[190,195,200,205,210].map(z=>[212,290,z])
  scraps.set(-1,{id:-1,color:1,space:'orchard',links})
  tick()
  command(p,'m1000,0')
  tick()
  assert.deepEqual([...scraps.values()].map(s=>s.links),[links])
  assert.deepEqual([p.length,p.score],[3,0])
  players.clear();scraps.clear()
})

test('only the unsupported lower half falls when the last bridge is eaten',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  const a=apples[17],p={id:0,node:15,tree:2,score:0,last:0}
  leave(p);players.set(0,p)
  p.apple=17;p.pos=[-2,3,0]
  const layer=y=>cells.filter(k=>Number(k.split(',')[1])===y)
  for(const k of layer(3))if(k!=='-1,3,0'&&k!=='0,3,0')a.gone.add(k)
  command(p,'d0')
  assert.equal(a.chunks.length,0)
  p.last=0;command(p,'d0')
  assert.equal(a.detached,0)
  assert.equal(a.chunks.length,1)
  const lower=[...layer(4),...layer(5),...layer(6)]
  assert.deepEqual(new Set(a.chunks[0].blocks),new Set(lower))
  assert.ok(lower.every(k=>a.gone.has(k)))
  assert.ok(layer(2).every(k=>!a.gone.has(k)))
  assert.equal(p.score,20)
  assert.equal(p.length,5)
  players.clear()
  a.reset=1;tick()
  assert.equal(a.chunks.length,0)
  assert.equal(a.gone.size,0)
})

test('a vertical severed tail unfolds on landing and remains after a worm crosses it',()=>{
  const {dropLinks,updateFalls,scraps}=require('./server')
  dropLinks('orchard',1,[[212,100,200],[212,108,200],[212,116,200]])
  const [piece]=scraps.values()
  updateFalls(Date.now()+300)
  assert.ok(piece.links.every(v=>v[1]>116&&v[1]<290))
  updateFalls(Date.now()+2000)
  assert.deepEqual(piece.links,[[212,290,200],[220,290,200],[228,290,200]])
  const p=groundPlayer(0,200,200,[1,0,0])
  tick();command(p,'m1000,0');tick()
  assert.deepEqual([p.length,p.score],[3,0])
  assert.deepEqual([...scraps.values()][0].links,[[212,290,200],[220,290,200],[228,290,200]])
  players.clear();scraps.clear()
})

test('the free body hangs from the last apple contact, retracts and drops if cut',()=>{
  const {apples}=require('./server')
  const {cells,fruitCenter,grove}=require('./world')
  const a=apples[16]
  for(const k of cells)if(Number(k.split(',')[1])>=3)a.gone.add(k)
  const p={id:0,tree:2,node:13,score:0,last:0}
  leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
  function move(d){p.last=0;command(p,'d'+d);tick()}
  move(1);move(1);move(1)
  assert.equal(p.hanging,3)
  assert.deepEqual(p.pos,[0,6,0])
  assert.deepEqual(p.links,[[0,5,0],[0,4,0],[0,3,0]])
  tick()
  assert.equal(p.falling,false)
  move(3)
  assert.equal(p.hanging,2)
  assert.deepEqual(p.pos,[0,5,0])
  assert.equal(p.length,3)
  assert.equal(p.score,0)
  p.links.length=p.length=1
  tick()
  assert.equal(p.hanging,0)
  assert.equal(p.falling,true)
  for(let i=0;i<30;i++)tick()
  assert.equal(p.apple,-1)
  assert.equal(p.body.ground,true)
  assert.equal(p.falling,false)
  assert.equal(p.body.x[1],290)
  assert.equal(p.body.x[0],grove[2][0]+fruitCenter(16)[0])
  players.clear();a.gone.clear()
})

test('an unsupported sideways step swings down and losing the supporting block releases the worm',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  const a=apples[16]
  for(const k of cells)if(k!=='0,2,0')a.gone.add(k)
  const p={id:0,tree:2,node:13,score:0,last:0}
  leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
  command(p,'d0');tick()
  assert.equal(p.hanging,1)
  assert.deepEqual(p.pos,[0,4,0])
  assert.deepEqual(p.links[0],[0,3,0])
  a.gone.add('0,2,0');tick()
  assert.equal(p.falling,true)
  assert.equal(p.hanging,0)
  players.clear();a.gone.clear()
})

test('moving down past the last gripping link releases the entire worm',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  const a=apples[16]
  for(const k of cells)if(Number(k.split(',')[1])>=3)a.gone.add(k)
  const p={id:0,tree:2,node:13,score:0,last:0}
  leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
  for(let i=0;i<4;i++){p.last=0;command(p,'d1');tick()}
  assert.equal(p.hanging,0)
  assert.equal(p.falling,true)
  assert.equal(p.length,3)
  for(let i=0;i<30;i++)tick()
  assert.equal(p.body.x[1],290)
  assert.equal(p.falling,false)
  players.clear();a.gone.clear()
})

test('swinging preserves the grip and reaches a lower apple on the same tree',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  const a=apples[16]
  // Use fresh fruit regardless of the previous whole-apple drop test.
  const target=apples[12],old=target.detached
  target.detached=0
  for(const k of cells)if(Number(k.split(',')[1])>=3)a.gone.add(k)
  const p={id:0,tree:2,node:13,score:0,last:0,length:40}
  leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
  for(let i=0;i<34;i++){p.last=0;command(p,'d1');tick()}
  assert.equal(p.hanging,34)
  for(let step=0;step<24&&!p.body;step++){
    command(p,'swing:-1000,6')
    tick()
    if(p.body)break
    assert.deepEqual(p.links[33],[0,3,0])
    assert.ok(p.pos[0]<0)
    const path=[p.pos,...p.links.slice(0,34)]
    for(let i=1;i<path.length;i++)
      assert.ok(Math.abs(Math.hypot(...path[i].map((v,j)=>v-path[i-1][j]))-1)<1e-8)
  }
  assert.equal(p.body?.peel,12)
  assert.equal(p.apple,-1)
  assert.equal(p.hanging,0)
  assert.equal(p.length,40)
  assert.equal(p.tree,2)
  players.clear();a.gone.clear();target.detached=old
})

test('releasing an eight-link swing carries the worm to another apple or down to the meadow',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  const a=apples[16],target=apples[12],old=target.detached
  target.detached=0
  for(const k of cells)if(Number(k.split(',')[1])>=3)a.gone.add(k)
  for(const direction of [-1,1]){
    const p={id:0,tree:2,node:13,score:0,last:0,length:12}
    leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
    for(let i=0;i<8;i++){p.last=0;command(p,'d1');tick()}
    for(let i=0;i<6;i++){command(p,'swing:'+direction*1000+',6');tick()}
    assert.equal(p.hanging,8)
    command(p,'release')
    assert.equal(p.hanging,0)
    const start=p.body.x.slice(),velocity=p.flight.velocity.slice()
    assert.ok(velocity[0]*direction>0)
    command(p,'release')
    tick()
    assert.ok(Math.abs(p.body.x[0]-start[0]-velocity[0]*.09)<1e-6)
    assert.ok(Math.abs(p.body.x[1]-start[1]-velocity[1]*.09-535*.09**2/2)<1e-6)
    for(let i=0;i<50&&p.flight;i++)tick()
    assert.equal(p.flight,undefined)
    assert.equal(p.length,12)
    if(direction<0)assert.equal(p.body.peel,12)
    else{
      assert.equal(p.body.x[1],290)
      assert.ok(p.links.every(v=>v[1]===290))
    }
    players.clear()
  }
  a.gone.clear();target.detached=old
})

test('hedgehogs chase the nearest grounded worm and ignore flight, bark and apple peel',()=>{
  const {hedgehogs,hunt,land}=require('./server')
  const h=hedgehogs[0]
  Object.assign(h,{x:260,z:0})
  const near=groundPlayer(0,350,0,[1,0,0])
  const far=groundPlayer(1,450,0,[1,0,0])
  const flying=groundPlayer(2,265,0,[1,0,0])
  flying.flight={source:2,velocity:[0,0,0]}
  hunt(100)
  assert.equal(h.target,0)
  assert.equal(h.x,268)
  land(near,3)
  hunt(190)
  assert.equal(h.target,1)
  leave(far,true);command(far,'surface')
  hunt(280)
  assert.equal(h.target,null)
  players.clear()
})

test('hedgehog contact removes up to three links and grants shared bite protection',()=>{
  const {hedgehogs,hunt}=require('./server')
  const p=groundPlayer(0,260,0,[1,0,0])
  p.length=5
  p.links=Array.from({length:5},(_,i)=>[255-5*i,290,0])
  for(const h of hedgehogs)Object.assign(h,{x:235,z:0})
  hunt(1000)
  assert.equal(p.length,2)
  assert.equal(p.links.length,2)
  assert.equal(p.hedgehogBite,3)
  hunt(3999)
  assert.equal(p.length,2)
  hunt(4000)
  assert.equal(p.length,1)
  assert.equal(p.hedgehogBite,1)
  assert.equal(p.links.length,1)
  players.clear()
})

test('a hedgehog bites the link at its snout even when the head is far away',()=>{
  const {hunt,scraps}=require('./server')
  const p=groundPlayer(0,291,60,[0,0,1])
  const links=Array.from({length:16},(_,i)=>[291,290,55-5*i])
  p.links=links.slice();p.length=links.length
  hunt(1000)
  assert.deepEqual(p.links,links.slice(0,11))
  assert.equal(p.length,11)
  assert.equal(p.hedgehogBite,5)
  assert.equal(p.prickUntil,4000)
  assert.deepEqual([...scraps.values()].map(s=>s.links),[links.slice(12)])
  hunt(1100)
  assert.equal([...scraps.values()][0].links.length,4)
  hunt(1400)
  assert.equal([...scraps.values()][0].links.length,3)
  assert.equal(p.length,11)
  players.clear();scraps.clear()
})

test('hedgehogs seek loose links, split them at contact and ignore airborne and inside scraps',()=>{
  const {hunt,scraps,dropLinks}=require('./server')
  const links=[-10,-5,0,5,10].map(z=>[291,290,z])
  dropLinks('inside3',0,[[291,290,0]])
  dropLinks('orchard',0,[[291,280,0]])
  dropLinks('orchard',1,links)
  const [inside,airborne]=scraps.values()
  hunt(1000)
  const pieces=[...scraps.values()].filter(s=>s.color===1)
  assert.deepEqual(pieces.map(s=>s.links).sort((a,b)=>a[0][2]-b[0][2]),[links.slice(0,2),links.slice(3)])
  for(let i=1;i<=8;i++)hunt(1000+i*400)
  assert.deepEqual([...scraps.values()],[inside,airborne])
  dropLinks('orchard',1,[[390,290,0]])
  for(let i=0;i<80;i++)hunt(5000+i*100)
  assert.deepEqual([...scraps.values()],[inside,airborne])
  scraps.clear()
})

test('a swing can cross horizontal without bouncing off a 90 degree limit',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  for(const k of cells)if(Number(k.split(',')[1])>=3)apples[16].gone.add(k)
  const p={id:0,tree:2,node:13,score:0,last:0,length:16}
  leave(p);p.apple=16;p.pos=[0,3,0];players.set(0,p);tick()
  for(let i=0;i<8;i++){p.last=0;command(p,'d1');tick()}
  let above=false
  for(let i=0;i<30;i++){
    command(p,'swing:1000,0');tick()
    if(p.pos[1]<2.5){above=true;break}
  }
  assert.ok(above)
  assert.equal(p.hanging,8)
  players.clear()
})

test('hedgehog hunger controls pace, increases over time and permits apples only above 50%',()=>{
  const {apples,hunt}=require('./server')
  const {fruitCenter}=require('./world')
  const h=hedgehogs[0]
  groundPlayer(0,395,0,[1,0,0])
  for(const hunger of [0,100]){
    Object.assign(h,{x:260,z:0,hunger,hungerUpdated:null})
    hunt(100)
    assert.equal(h.x,260+(hunger?12:2))
  }
  players.clear()
  const [x,,z]=fruitCenter(0)
  const place=hunger=>Object.assign(h,{x,z:z-61,angle:Math.PI/2,hunger,hungerUpdated:null})
  const now=Date.now()
  apples[0].detached=now
  place(95);hunt(now)
  assert.equal(apples[0].gone.size,0)
  apples[0].detached=now-5000
  place(50);hunt(now)
  assert.equal(apples[0].gone.size,0)
  place(51);hunt(now)
  assert.equal(apples[0].gone.size,1)
  assert.equal(h.hunger,45)
  hunt(now+750)
  assert.equal(h.hunger,46)
  assert.equal(apples[0].gone.size,1)
})

test('ripening restores a fresh branch apple and preserves the fallen fruit and its rider',()=>{
  const {apples,growApples,land}=require('./server')
  const {grove,ends}=require('./world')
  const i=9,ground=i+grove.length*ends.length
  const p={id:0,score:0}
  const a=apples[i]
  a.gone.add('0,2,0')
  a.detached=Date.now()-5000
  land(p,i);players.set(0,p)
  growApples(a.detached+22000)
  assert.equal(apples[i],a)
  growApples(a.detached+45000)
  assert.equal(apples[i].detached,0)
  assert.equal(apples[i].gone.size,0)
  assert.equal(apples[ground],a)
  assert.equal(p.body.peel,ground)
  assert.equal(p.tree,1)
  command(p,'ground')
  assert.ok(p.body.ground)
  command(p,'g3')
  assert.equal(p.body.peel,ground)
  assert.equal(p.tree,1)
  players.clear()
})

test('apple countdown accelerates only on fresh bites and drops the fruit even after departure',()=>{
  const {apples,growApples,land}=require('./server')
  const p={id:0,node:5,last:0,score:0},q={id:1,node:5,score:0}
  leave(p);players.set(0,p)
  const a=apples[0]
  assert.equal(a.fallAt,0)
  const start=Date.now()
  command(p,'n5')
  assert.equal(a.eaten,1)
  assert.ok(a.fallAt>=start+120000&&a.fallAt<=Date.now()+120000)
  a.fallAt=Date.now()+60000
  command(p,'d1')
  assert.equal(a.eaten,2)
  const remaining=a.fallAt-Date.now()
  assert.ok(remaining>56000&&remaining<57000)
  const deadline=a.fallAt
  p.last=0;command(p,'d3')
  assert.equal(a.fallAt,deadline)
  command(p,'back')
  land(q,0);players.set(1,q);q.walk=1
  growApples(deadline-1)
  assert.equal(a.detached,0)
  growApples(Math.ceil(deadline))
  assert.ok(a.detached)
  assert.equal(a.fallAt,0)
  assert.equal(q.walk,0)
  assert.equal(q.body.peel,0)
  assert.equal(apples[1].detached,0)
  players.clear()
  growApples(a.detached+45000)
  assert.equal(apples[0].fallAt,0)
  assert.equal(apples[0].eaten,0)
})

test('ground contact bites only the supporting block and moving down exits to grass',()=>{
  const {apples}=require('./server')
  const {fruitCenter,cells}=require('./world')
  const a=apples[3]
  a.detached=Date.now()-4000
  const [x,,z]=fruitCenter(3)
  const p=groundPlayer(0,x-45,z,[1,0,0])
  command(p,'m1000,0');tick()
  assert.equal(p.apple,-1)
  assert.equal(p.score,0)
  tick()
  assert.equal(p.apple,3)
  assert.deepEqual(p.pos,[-1,6,0])
  assert.equal(p.score,10)
  assert.equal(p.length,4)
  assert.equal(a.fallAt,0)
  p.last=0;command(p,'d1')
  assert.equal(p.body.ground,true)
  assert.equal(p.apple,-1)
  for(const k of cells)if(k.split(',')[1]==='6')a.gone.add(k)
  p.body.x=[x-38,290,z];p.body.forward=[1,0,0]
  command(p,'m1000,0');tick()
  assert.equal(p.apple,3)
  assert.deepEqual(p.pos,[-2,5,0])
  assert.equal(p.score,20)
  command(p,'ground')
  assert.equal(p.body.ground,true)
  players.clear()
})

test('fruit sway intensifies at the same phase as its deadline approaches',()=>{
  const {fruitRock}=require('./world')
  const now=1000
  assert.deepEqual(fruitRock(0,now,0),[0,0,0])
  const amplitudes=[120,45,10,1].map(s=>Math.hypot(...fruitRock(0,now,now+s*1000)))
  assert.ok(amplitudes.every((n,i)=>!i||n>amplitudes[i-1]))
})

function enterFromGround(){
  const {apples}=require('./server')
  const {fruitCenter}=require('./world')
  const [x,,z]=fruitCenter(3)
  apples[3].detached=Date.now()-4000
  const p=groundPlayer(0,x-45,z,[1,0,0])
  p.length=8
  tick()
  command(p,'m1000,0');tick();tick()
  assert.equal(p.apple,3)
  assert.equal(p.exposed.length,9)
  return p
}
test('ground tail stays out while idle and follows one step at a time even while growing',()=>{
  const p=enterFromGround()
  const path=p.exposed.slice()
  tick();tick()
  assert.deepEqual(p.exposed,path)
  for(const [step,d] of [3,3,3,3,0,0,1,1,1].entries()){
    p.last=0;command(p,'d'+d);tick()
    assert.equal(p.length,10+step)
    assert.deepEqual(p.exposed||[],path.slice(0,8-step))
    assert.equal(p.links.length+(p.exposed?.length||0),p.length)
  }
  assert.equal(p.exposed,undefined)
  players.clear()
})

test('hedgehog can cut only the outdoor portion, leaving connected scraps on the ground',()=>{
  const {hunt,scraps}=require('./server')
  const p=enterFromGround()
  p.last=0;command(p,'d3');tick()
  const inside=p.links.slice(),outside=p.exposed.slice()
  const [x,,z]=outside[3]
  Object.assign(hedgehogs[0],{x:x-31,z,angle:0,hunger:30})
  hunt(Date.now())
  assert.deepEqual(p.links,inside)
  assert.deepEqual(p.exposed,outside.slice(0,3))
  assert.equal(p.length,inside.length+3)
  assert.equal(p.hedgehogBite,5)
  const [piece]=scraps.values()
  assert.equal(piece.space,'orchard')
  assert.deepEqual(piece.links,outside.slice(4))
  command(p,'ground')
  assert.equal(p.exposed,undefined)
  assert.equal(p.body.ground,true)
  players.clear();scraps.clear()
})

test('leaving a fallen fruit draws the tail out by distance, not time',()=>{
  const p=enterFromGround()
  for(const d of [3,3,3,3,0,0,1,1,1]){
    p.last=0;command(p,'d'+d);tick()
  }
  const inside=p.links.slice(),length=p.length
  command(p,'ground')
  assert.equal(p.trailing.apple,3)
  assert.deepEqual(p.trailing.cells,inside)
  tick();tick()
  assert.deepEqual(p.trailing.cells,inside)
  command(p,'m1000,0');tick()
  assert.equal(p.trailing.from,2)
  assert.deepEqual(p.trailing.cells,inside.slice(0,-2))
  command(p,'stop')
  const resting=p.links.slice()
  tick();tick()
  assert.deepEqual(p.links,resting)
  for(let i=0;i<8;i++){command(p,'m1000,0');tick()}
  assert.equal(p.trailing,undefined)
  assert.equal(p.length,length)
  assert.equal(p.links.length,length)
  assert.ok(p.links.every(v=>v[1]===290))
  players.clear()
})

test('turning back early keeps the already exposed tip vulnerable to hedgehogs',()=>{
  const {hedgehogs,hunt,scraps}=require('./server')
  const p=enterFromGround()
  p.last=0;command(p,'d3');tick()
  const exposed=p.exposed.slice()
  command(p,'ground')
  assert.deepEqual(p.links.slice(p.trailing.cells.length),exposed)
  assert.equal(p.links.length,p.length)
  const [x,,z]=exposed[2]
  Object.assign(hedgehogs[0],{x:x-31,z,angle:0,hunger:20})
  const protectedLinks=p.trailing.cells.slice()
  hunt(Date.now())
  assert.equal(p.length,protectedLinks.length+2)
  assert.deepEqual(p.trailing.cells,protectedLinks)
  assert.deepEqual([...scraps.values()][0].links,exposed.slice(3))
  players.clear();scraps.clear()
})

test('ripening keeps the remaining tail in the old ground fruit',()=>{
  const {apples,growApples}=require('./server')
  const {grove,ends}=require('./world')
  const p=enterFromGround()
  p.last=0;command(p,'d3');tick()
  command(p,'ground')
  const path=p.links.slice()
  growApples(apples[3].detached+45000)
  const ground=3+grove.length*ends.length
  assert.equal(p.trailing.apple,ground)
  assert.equal(p.exitApple,ground)
  tick()
  assert.deepEqual(p.links,path)
  players.clear()
})

test('ground apple passages drop to the remaining floor without hanging or swinging',()=>{
  const {apples}=require('./server')
  const a=apples[3]
  a.detached=Date.now()-4000
  for(const k of ['0,3,0','0,4,0','0,5,0','0,6,0'])a.gone.add(k)
  const p={id:0,node:11,tree:0,score:0,last:0}
  leave(p);p.apple=3;p.pos=[0,3,0];players.set(0,p);tick()
  command(p,'d1')
  assert.equal(p.hanging,0)
  command(p,'swing:1000,0');command(p,'release')
  tick();tick()
  assert.equal(p.hanging,0)
  assert.equal(p.flight,undefined)
  assert.deepEqual(p.pos,[0,6,0])
  p.last=0;command(p,'d1')
  assert.ok(p.body.ground)
  players.clear()
})

test('crossing the edge of a fallen apple returns to the meadow, not the branch',()=>{
  const p=enterFromGround()
  p.last=0;command(p,'d2')
  assert.equal(p.apple,-1)
  assert.ok(p.body.ground)
  assert.equal(p.hanging,0)
  players.clear()
})

test('pumping a hanging tail can launch the worm to another tree and continue climbing',()=>{
  const {apples}=require('./server')
  const {cells}=require('./world')
  for(const k of cells)if(Number(k.split(',')[1])>=3)apples[4].gone.add(k)
  const p={id:0,tree:0,node:13,score:0,last:0,length:30}
  leave(p);p.apple=4;p.pos=[0,3,0];players.set(0,p);tick()
  for(let i=0;i<24;i++){p.last=0;command(p,'d1');tick()}
  for(let i=0;i<23;i++){
    command(p,i<8?'swing:-191,-982':'swing:191,982')
    tick()
  }
  command(p,'release')
  assert.ok(p.flight)
  for(let i=0;i<60&&p.flight;i++)tick()
  assert.equal(p.tree,1)
  assert.equal(p.body.limb,1)
  check(p.body)
  const y=p.body.x[1]
  command(p,'m1000,0');tick()
  assert.ok(p.body.x[1]<y)
  players.clear()
})

test('the board hedge protects the worm and its trailing tail, around the entire ring',()=>{
  const {hunt}=require('./server')
  const {noticeBoard:[x,,z],hedge}=require('./world')
  const h=hedgehogs[0]
  const limit=hedge.radius+hedge.halfWidth+32
  Object.assign(h,{x,z:z-limit,angle:Math.PI/2})
  const worm=groundPlayer(0,x,z-hedge.radius+1,[0,0,1])
  worm.length=6
  worm.links=[[x,290,z-limit+31]]
  hunt(100)
  assert.equal(h.target,null)
  assert.equal(worm.length,6)
  assert.equal(worm.hedgehogBite,undefined)
  worm.links=[]
  worm.body.x=[x,290,z+hedge.radius+50]
  for(let i=1;i<=20;i++){
    hunt(100+i*90)
    assert.equal(h.target,0)
    assert.ok(Math.hypot(h.x-x,h.z-z)>=limit-1e-6)
  }
  players.clear()
})

test('river carries an idle worm around bends, even when submerged',t=>{
  const {weather}=require('./world')
  weather.winter=false
  t.after(()=>{weather.winter=true})
  const {riverAt}=require('./world')
  const p=groundPlayer(0,1250,440,[1,0,0])
  t.after(()=>players.clear())
  p.safeUntil=Infinity
  command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.ok(p.body.x[0]<1250&&p.body.x[1]>318)
  const [x,,z]=p.body.x
  command(p,'m1000,0')
  tick()
  assert.ok(p.body.x[0]>x)
  command(p,'stop')
  for(let i=0;i<95;i++){
    tick()
    assert.ok(riverAt(p.body.x[0],p.body.x[2]))
  }
  assert.ok(p.body.x[2]>z+130)
  assert.ok(p.body.x[1]>318)
  command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.equal(p.body.x[1],290)
})
test('swimming ashore surfaces the worm and disables diving on land',t=>{
  const {weather}=require('./world')
  weather.winter=false
  t.after(()=>{weather.winter=true})
  const {riverAt}=require('./world')
  const p=groundPlayer(0,790,692,[0,0,1])
  t.after(()=>players.clear())
  p.safeUntil=Infinity
  command(p,'dive')
  for(let i=0;i<7;i++)tick()
  assert.ok(p.body.x[1]>318)
  for(let i=0;i<10;i++){command(p,'m1000,0');tick()}
  assert.equal(riverAt(p.body.x[0],p.body.x[2]),null)
  assert.equal(p.body.x[1],290)
  command(p,'stop')
  command(p,'dive')
  const pos=p.body.x.slice()
  tick()
  assert.deepEqual(p.body.x,pos)
  assert.ok(!p.body.diving)
})

test('both bridges carry a dry worm across while swimmers drift underneath',t=>{
  const {weather}=require('./world')
  weather.winter=false
  t.after(()=>{weather.winter=true})
  const {bridges,bridgeLength,riverAt}=require('./world')
  assert.equal(bridges.length,2)
  t.after(()=>players.clear())
  for(const {x,z} of bridges){
    const p=groundPlayer(0,x,z-bridgeLength-4,[0,0,1])
    p.safeUntil=Infinity
    for(let i=0;i<10;i++){command(p,'m1000,0');tick()}
    assert.equal(p.body.bridge,true)
    assert.ok(p.body.x[1]<255)
    const atRest=p.body.x.slice()
    command(p,'stop');command(p,'dive');tick()
    assert.deepEqual(p.body.x,atRest)
    assert.ok(!p.body.diving)
    for(let i=0;i<12;i++){command(p,'m1000,0');tick()}
    assert.equal(p.body.x[0],x)
    assert.ok(p.body.x[2]>z+bridgeLength)
    assert.equal(p.body.x[1],290)
    assert.ok(!p.body.bridge)
    const swimmer=groundPlayer(0,x+40,z,[1,0,0])
    swimmer.safeUntil=Infinity
    command(swimmer,'dive')
    for(let i=0;i<15;i++)tick()
    assert.ok(swimmer.body.x[0]<x-32)
    assert.ok(swimmer.body.x[1]>318)
    assert.ok(riverAt(swimmer.body.x[0],swimmer.body.x[2]))
  }
})

test('hedgehogs stay on dry banks and ignore swimming worms',t=>{
  const {hunt}=require('./server')
  const {riverAt}=require('./world')
  t.after(()=>players.clear())
  const h=hedgehogs[0],p=groundPlayer(0,210,352,[1,0,0])
  Object.assign(h,{x:210,z:321,angle:Math.PI/2,hunger:100})
  hunt(100)
  assert.ok(!riverAt(h.x,h.z))
  assert.equal(h.target,null)
  assert.equal(p.hedgehogBite,undefined)
  p.body.x=[210,290,530]
  for(let i=1;i<=80;i++){
    hunt(100+i*90)
    assert.ok(h.z<352)
    assert.ok(!riverAt(h.x,h.z))
    assert.ok(!riverAt(h.x+31*Math.cos(h.angle),h.z+31*Math.sin(h.angle)))
  }
})

test('ice supports returning swimmers, blocks dives and slows a sliding worm to rest',t=>{
  const {weather,riverAt}=require('./world')
  assert.equal(weather.winter,true)
  const p=groundPlayer(0,790,692,[1,0,0])
  t.after(()=>players.clear())
  p.safeUntil=Infinity
  p.body.diving=true
  p.body.x[1]=339
  tick()
  assert.deepEqual(p.body.x,[790,290,692])
  command(p,'dive')
  tick()
  assert.ok(!p.body.diving)
  assert.deepEqual(p.body.x,[790,290,692])
  command(p,'m1000,0');tick()
  const x=p.body.x[0]
  command(p,'stop');tick()
  assert.ok(p.body.x[0]>x)
  for(let i=0;i<8;i++)tick()
  const end=p.body.x.slice()
  assert.ok(riverAt(end[0],end[2]))
  assert.equal(end[1],290)
  assert.equal(end[2],692)
  tick()
  assert.deepEqual(p.body.x,end)
})

test('fresh snow tracks follow moving worms and expire even when they stop',t=>{
  const {recentTracks}=require('./server')
  const {weather}=require('./world')
  recentTracks(Infinity)
  t.after(()=>{players.clear();recentTracks(Infinity)})
  const p=groundPlayer(0,200,200,[1,0,0])
  const q=groundPlayer(1,270,240,[0,0,1])
  const ice=groundPlayer(2,790,692,[1,0,0])
  for(const worm of [p,q,ice])command(worm,'m1000,0')
  tick()
  const wormTracks=now=>recentTracks(now).filter(mark=>mark[5]!=='paw')
  const history=wormTracks(Date.now())
  assert.deepEqual(history.map(mark=>mark.slice(1)),[[200,200,214,200],[270,240,270,254]])
  const stamp=history[0][0]
  for(const worm of [p,q,ice])command(worm,'stop')
  tick()
  assert.equal(wormTracks(stamp+weather.coverMs-1).length,2)
  assert.equal(wormTracks(stamp+weather.coverMs).length,0)
})

test('the waterfall opening lets a worm swim under ice and return without breaking through',t=>{
  const {iceEdge,riverAt}=require('./world')
  const p=groundPlayer(0,1280,433,[-1,0,0])
  t.after(()=>players.clear())
  p.safeUntil=Infinity
  command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.equal(p.body.x[1],339)
  for(let i=0;i<16;i++){command(p,'m1000,0');tick()}
  assert.ok(p.body.x[0]<iceEdge-120)
  command(p,'stop');command(p,'dive');tick()
  assert.equal(p.body.diving,true)
  assert.equal(p.body.x[1],339)
  assert.ok(riverAt(p.body.x[0],p.body.x[2]))
  for(let i=0;i<30&&p.body.x[0]<iceEdge;i++){command(p,'m-1000,0');tick()}
  assert.ok(p.body.x[0]>=iceEdge)
  command(p,'stop');command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.equal(p.body.x[1],290)
  assert.ok(!p.body.iceSwim)
})
test('walking hedgehogs leave alternating prints that expire under fresh snow',t=>{
  const {recentTracks}=require('./server')
  const {weather}=require('./world')
  recentTracks(Infinity)
  t.after(()=>{players.clear();recentTracks(Infinity)})
  for(const h of hedgehogs)h.chewUntil=Infinity
  const h=hedgehogs[0]
  Object.assign(h,{x:200,z:0,angle:0,hunger:100,chewUntil:0})
  groundPlayer(0,425,0,[1,0,0])
  for(let i=0;i<5;i++)tick()
  const marks=recentTracks(Date.now())
  assert.ok(marks.length>=4)
  assert.ok(marks.every((mark,i)=>mark[5]==='paw'&&(!i||mark[2]*marks[i-1][2]<0)))
  const last=marks.at(-1)[0]
  h.chewUntil=Infinity
  const count=marks.length
  tick()
  assert.equal(marks.length,count)
  assert.equal(recentTracks(last+weather.coverMs).length,0)
})

test('thaw releases a worm on the ice into moving water without interrupting a dive',t=>{
  const {setThaw}=require('./world')
  t.after(()=>{players.clear();setThaw(0)})
  const p=groundPlayer(0,790,692,[1,0,0])
  p.safeUntil=Infinity
  tick()
  assert.equal(p.body.x[0],790)
  setThaw(.55)
  tick()
  assert.ok(p.body.x[0]<790)
  command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.ok(p.body.x[1]>318)
  setThaw(1)
  tick()
  assert.ok(p.body.x[1]>318)
  assert.ok(!p.body.iceSwim)
  command(p,'dive')
  for(let i=0;i<8;i++)tick()
  assert.equal(p.body.x[1],290)
})

test('hedgehogs ignore the head and tail during every cave run, then hunt again outside',t=>{
  const {hunt}=require('./server')
  t.after(()=>players.clear())
  const p=groundPlayer(0,1298,584,[1,0,0]),h=hedgehogs[0]
  p.length=6
  p.links=[[1258,290,584]]
  for(const reward of ['crowned','ruby','sapphire','emerald','diamond']){
    command(p,'cave:enter')
    for(const x of [1267,1227,1190]){
      Object.assign(h,{x,z:584,angle:0,target:p.id,hunger:20})
      hunt(100)
      assert.equal(h.target,null)
      assert.equal(p.length,6)
      assert.equal(p.hedgehogBite,undefined)
    }
    command(p,'cave:exit')
    Object.assign(h,{x:1190,z:584,angle:0})
    hunt(100)
    assert.equal(h.target,p.id)
    p[reward]=true
  }
  Object.assign(h,{x:1267,z:584,angle:0})
  hunt(100)
  assert.equal(p.hedgehogBite,3)
})

test('three full turns in front of the long hive unlock flight in either direction',t=>{
  t.after(()=>players.clear())
  for(const sign of [-1,1]){
    const p={node:0,id:0}
    leave(p)
    players.set(0,p)
    p.body={ground:true,x:[190,290,670],forward:[0,0,-1],n:[0,-1,0]}
    const look=(i,pitch=0)=>command(p,'look:'+Math.atan2(Math.sin(i*Math.PI/4),Math.cos(i*Math.PI/4)).toFixed(4)+','+pitch)
    for(let i=0;i<=24;i++)look(sign*i)
    assert.ok(!p.bee)
    p.body.x=[190,290,815]
    for(let i=1;i<=8;i++)look(sign*i)
    p.body.x=[190,290,920]
    tick()
    assert.equal(p.spin,undefined)
    p.body.x=[190,290,815]
    for(let i=1;i<=16;i++)look(sign*i)
    for(let i=15;i>=0;i--)look(sign*i)
    assert.ok(!p.bee)
    for(let i=1;i<24;i++)look(sign*i)
    assert.ok(!p.bee)
    look(sign*24)
    assert.equal(p.bee,true)
    const height=p.body.x[1]
    look(0,-.7)
    command(p,'m1000,0')
    tick()
    assert.ok(p.body.x[1]<height&&p.body.x[2]<815)
    const peak=p.body.x[1]
    look(0,.7)
    tick()
    assert.ok(p.body.x[1]>peak&&p.body.x[1]<height)
    tick()
    assert.ok(p.body.x[1]>height)
    command(p,'landBee')
    assert.ok(p.bee,'cannot turn into a worm in midair')
    p.body.x=[190,270,815]
    command(p,'landBee')
    assert.ok(!p.bee)
    assert.equal(p.body.x[1],290)
    assert.equal(p.length,3)
  }
})

test('nectar slows acceleration and climbing, increases coasting and preserves hover',t=>{
  t.after(()=>players.clear())
  const {nectarCapacity}=require('./world')
  const bees=[0,2,nectarCapacity].map((nectar,id)=>{
    const p={node:0,id}
    leave(p)
    Object.assign(p,{nectar,bee:true,body:{ground:true,x:[270,100,425],forward:[0,0,-1],n:[0,-1,0]}})
    players.set(id,p)
    return p
  })
  const drive=(pitch,steps)=>{
    for(let i=0;i<steps;i++){
      for(const p of bees){
        command(p,'look:0,'+pitch)
        command(p,'m1000,0')
      }
      tick()
    }
  }
  const [light,mid,full]=bees
  drive(0,1)
  assert.ok(light.body.x[2]<mid.body.x[2]&&mid.body.x[2]<full.body.x[2])
  const first=-light.airVelocity[2]
  drive(0,11)
  assert.ok(-light.airVelocity[2]>first)
  const start=bees.map(p=>p.body.x[2])
  for(const p of bees)command(p,'stop')
  for(let i=0;i<25;i++)tick()
  const coast=bees.map((p,i)=>start[i]-p.body.x[2])
  assert.ok(coast[2]>coast[1]&&coast[1]>coast[0]&&coast[0]>0)
  assert.ok(bees.every(p=>!p.airVelocity&&p.body.x[1]===100))
  drive(-1.57,8)
  assert.ok(light.body.x[1]<mid.body.x[1]&&mid.body.x[1]<full.body.x[1])
  drive(0,5)
  command(full,'look:1.5708,0')
  command(full,'m0,1000')
  tick()
  assert.ok(full.airVelocity[0]>0&&full.airVelocity[2]<0)
  drive(1.57,45)
  assert.ok(bees.every(p=>p.body.x[1]===289.75&&p.airVelocity[1]===0))
  drive(-1.57,1)
  assert.ok(bees.every(p=>p.body.x[1]<289.75))
})

test('bees cross the walking boundary and bank continuously along the flight perimeter',t=>{
  t.after(()=>players.clear())
  const {flightArea,orchardRadius,nectarCapacity,canLandBee}=require('./world')
  for(const nectar of [0,nectarCapacity]){
    const p={node:0,id:0}
    leave(p)
    players.set(0,p)
    Object.assign(p,{bee:true,nectar,body:{ground:true,x:[270,270,425-orchardRadius+15],forward:[0,0,-1],n:[0,-1,0]}})
    const radius=()=>Math.hypot(p.body.x[0]-270,p.body.x[2]-425)
    for(let i=0;i<65;i++){
      const before=p.body.x
      command(p,'m1000,0')
      tick()
      assert.ok(radius()<=flightArea.radius+.001)
      if(i>5){
        assert.ok(radius()>orchardRadius)
        assert.ok(p.body.x[0]>=before[0]-.001)
        assert.ok(Math.hypot(...p.airVelocity)>10)
        assert.equal(canLandBee(p),false)
      }
    }
    assert.ok(p.body.x[0]>900)
    const [x,,z]=p.body.x
    p.body.forward=[(270-x)/radius(),0,(425-z)/radius()]
    for(let i=0;i<35;i++){command(p,'m1000,0');tick()}
    assert.ok(radius()<orchardRadius)
  }
})

test('climbing slows near the raised ceiling and descent remains possible',t=>{
  t.after(()=>players.clear())
  const {flightArea}=require('./world')
  const p={node:0,id:0}
  leave(p)
  players.set(0,p)
  Object.assign(p,{bee:true,body:{ground:true,x:[270,-450,425],forward:[0,0,-1],n:[0,-1,0]}})
  command(p,'look:0,-1.5708')
  for(let i=0;i<35;i++){command(p,'m1000,0');tick()}
  assert.ok(p.body.x[1]<-480&&p.body.x[1]>=flightArea.ceiling)
  assert.ok(Math.abs(p.airVelocity[1])<2)
  const top=p.body.x[1]
  command(p,'look:0,1.5708')
  command(p,'m1000,0')
  tick()
  assert.ok(p.body.x[1]>top)
})

test('a loaded bee can skim the grass, hover and climb again without landing',t=>{
  t.after(()=>players.clear())
  const {flightArea,nectarCapacity}=require('./world')
  const p={node:0,id:0}
  leave(p)
  players.set(0,p)
  Object.assign(p,{bee:true,nectar:nectarCapacity,body:{ground:true,x:[420,245,600],forward:[0,0,1],n:[0,-1,0]}})
  command(p,'look:0,0.65')
  for(let i=0;i<15;i++){
    command(p,'m1000,0')
    tick()
    assert.ok(p.body.x[1]<=flightArea.floor)
  }
  assert.equal(p.body.x[1],flightArea.floor)
  assert.equal(290-p.body.x[1],.25)
  const start=p.body.x[2]
  for(let i=0;i<5;i++){command(p,'m1000,0');tick()}
  assert.ok(p.body.x[2]>start+50)
  command(p,'stop')
  for(let i=0;i<20;i++)tick()
  assert.equal(p.body.x[1],flightArea.floor)
  assert.ok(p.bee)
  assert.equal(p.nectar,nectarCapacity)
  command(p,'look:0,-1')
  command(p,'m1000,0')
  tick()
  assert.ok(p.body.x[1]<flightArea.floor)
})

test('steep descent reaches the grass without being deflected early, on and off the course',t=>{
  t.after(()=>players.clear())
  const {flightArea}=require('./world')
  for(const racing of [false,true]){
    const p={node:0,id:0}
    leave(p)
    players.set(0,p)
    Object.assign(p,{bee:true,body:{ground:true,x:[420,240,600],forward:[0,0,-1],n:[0,-1,0]}})
    if(racing)p.course={index:1,start:Date.now()}
    command(p,'look:0,1.5708')
    for(let i=0;i<18;i++){
      const high=p.body.x[1]<=flightArea.floor-8
      command(p,'m1000,0')
      tick()
      if(high)assert.ok(Math.abs(p.body.x[2]-600)<.01)
    }
    assert.equal(p.body.x[1],289.75)
    assert.ok(p.body.x[2]<550)
    assert.ok(p.bee)
  }
})
