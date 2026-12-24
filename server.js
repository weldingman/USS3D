const http = require('node:http')
const fs = require('node:fs')
const {WebSocketServer} = require('ws')
const sessions=new Map()
const tableFeed=require('./rally').tableFeed(require('./world').nearRally)
const rally=require('./rally').race(require('./world').nearRally)
const chessFile=__dirname+'/.chess.json'
const chess=require('./chess-table')(data=>{
  try{
    fs.writeFileSync(chessFile+'.tmp',JSON.stringify(data))
    fs.renameSync(chessFile+'.tmp',chessFile)
    remote?.changed(chessFile)
  }catch(error){console.error('Malepartii salvestamine ebaõnnestus',error.code)}
})
const {identify,identity,storage}=require('./worms')
const remote=require.main===module?require('./persistence')(__dirname):null
const worms=storage(__dirname+'/.worms',remote?.changed)

const beeCourse=require('./bee-course')
const routes = new Map([['/bee-course.js','bee-course.js'],['/rally.js','rally.js'],['/rally-ui.js','rally-ui.js'],['/chess-ui.js','chess-ui.js'],['/world.js','world.js'],['/','index.html'],['/game.js','game.js'],['/p5.js','node_modules/p5/lib/p5.min.js']])
const server = http.createServer((req,res)=>{
  if(req.url==="/messages")return board(req,res)
  if(req.url==='/')identify(req,res)
  const path = routes.get(req.url)
  if(!path) return res.writeHead(404).end()
  res.setHeader('Content-Type',path.endsWith('.js')?'application/javascript':'text/html; charset=utf-8')
  fs.createReadStream(__dirname+'/'+path).pipe(res)
})
const wss = new WebSocketServer({server,maxPayload:256})
let boardPosts
const boardInk={}
let board
function openBoard(){return require('./board')(__dirname+'/messages.json',token=>sessions.get(token),posts=>{
  boardPosts=posts
  const update=JSON.stringify({boardPosts})
  for(const client of wss.clients)if(client.readyState===1)client.send(update)
},(side,bits)=>{
  boardInk[side]=bits
  const update=JSON.stringify({boardInk:{[side]:bits}})
  for(const client of wss.clients)if(client.readyState===1)client.send(update)
},remote?.saveBoard,Boolean(process.env.RENDER&&!remote))}
const {bottomLayer,fruitRock,launchPoint,flightStep,grove,hedge,rallyIsland,chessBoard,noticeBoard,anchors,core,groundY,landingTime,fruitCenter,onPeel,pickBlock,joints,attach,crawl,nodes,ends,cells,shape,key,dirs,route,points}=require('./world')
const players=new Map()
const slots=grove.length*ends.length
const growTime=45000
const fallDelay=120000
const freshApple=()=>({gone:new Set(),chunks:[],reset:0,detached:0,eaten:0,fallAt:0})
// The second bank holds the fallen crop once its replacement ripens.
const apples=Array.from({length:slots*2},()=>freshApple())
const treeOf=i=>Math.floor((i%slots)/ends.length)
function appleAt(p,node){
  const slot=ends.indexOf(node)
  return slot<0?-1:p.tree*ends.length+slot
}
const swings=new WeakMap()
function leave(p,fall=false){
  delete p.course
  delete p.courseResult
  delete p.comb
  delete p.flower
  delete p.bloom
  delete p.airVelocity
  delete p.bee
  delete p.nectar
  delete p.spin
  swings.delete(p)
  delete p.exposed
  delete p.trailing
  delete p.exitApple
  delete p.caughtLimb
  p.tree??=0
  p.length??=3
  if(fall||apples[p.body?.peel??p.apple]?.detached)p.node=0
  p.apple=-1
  p.hanging=0
  p.falling=false
  delete p.flight
  delete p.fallSpeed
  p.path=[]
  p.progress=0
  p.body=null
  p.walk=0
}
// A face-connected component hangs only while it reaches a stem support.
function releaseChunks(a){
  const remaining=new Set(cells.filter(k=>!a.gone.has(k)))
  while(remaining.size){
    const first=remaining.values().next().value
    remaining.delete(first)
    const blocks=[first]
    let bottom=0
    for(const k of blocks){
      const [x,y,z]=k.split(',').map(Number)
      bottom=Math.max(bottom,y)
      for(const [u,v,w] of dirs){
        const neighbor=key(x+u,y+v,z+w)
        if(remaining.delete(neighbor))blocks.push(neighbor)
      }
    }
    if(blocks.some(k=>anchors.includes(k)))continue
    for(const k of blocks)a.gone.add(k)
    a.chunks.push({blocks,bottom,start:Date.now()})
  }
}
function detachApple(i,now){
  const a=apples[i]
  a.releaseOffset=fruitRock(i,now,a.fallAt)
  a.detached=now
  a.fallAt=0
  for(const rider of players.values()){
    if(rider.body?.peel===i)rider.walk=0
    if(rider.apple===i){
      swings.delete(rider)
      rider.hanging=0
      rider.falling=false
    }
  }
}
function fallRate(eaten){
  return 1+8*Math.max(0,eaten-1)/(cells.length-1)
}
function accelerateFall(a,now){
  // Preserve elapsed progress. Only future time runs at the new rate.
  const remaining=a.fallAt?Math.max(0,a.fallAt-now)*fallRate(a.eaten):fallDelay
  a.eaten++
  a.fallAt=now+remaining/fallRate(a.eaten)
}
function bite(p,pos){
  const a=apples[p.apple]
  if(a.gone.has(key(...pos)))return
  p.pos=pos
  p.hanging=0
  a.gone.add(key(...pos))
  p.score+=10
  p.length++
  traceTail(p)
  if(!a.detached){
    const now=Date.now()
    accelerateFall(a,now)
    if(a.fallAt<=now||[anchors,core].some(group=>group.every(k=>a.gone.has(k))))detachApple(p.apple,now)
    else releaseChunks(a)
  }
  if(a.gone.size===cells.length)finishApple(p.apple)
}
function finishApple(finished){
  const a=apples[finished]
  a.fallAt=0
  a.reset=(a.detached||Date.now())+growTime
  for(const p of players.values())if(p.trailing?.apple===finished){
    p.links=flattenLinks([p.body.x,...p.links],5).slice(1)
    delete p.trailing
  }
  for(const other of players.values())if(other.apple===finished||other.body?.peel===finished){
    if(a.detached)toGround(other,finished)
    else leave(other)
  }
}
function enter(p){
  const i=appleAt(p,p.node)
  if(i<0||apples[i].reset||apples[i].detached)return
  p.apple=i
  const entry=cells.filter(k=>!apples[i].gone.has(k)).map(k=>k.split(",").map(Number)).sort(([x,y,z],[a,b,c])=>Math.abs(z)-Math.abs(c)||y-b||Math.abs(x)-Math.abs(a))[0]
  p.pos=[entry[0],entry[1]-1,entry[2]]
  p.falling=false
  bite(p,entry)
}
function solid(a,x,y,z){
  const k=key(x,y,z)
  return shape.has(k)&&!a.gone.has(k)
}
function grip(a,[x,y,z]){
  // Ignore the fractional, coiled starter links until they occupy a real cell.
  return shape.has(key(x,y,z))&&dirs.some(([u,v,w])=>solid(a,x+u,y+v,z+w))
}
function settle(p){
  const a=apples[p.apple]
  const [x,y,z]=p.pos
  if(a.detached){
    // Ground fruit supports the worm at its lowest remaining layer.
    // Hollow passages can drop it to that floor, never into a swing.
    swings.delete(p)
    p.hanging=0
    if(!shape.has(key(x,y,z))){toGround(p,p.apple);return}
    const floor=bottomLayer(a.gone)
    p.falling=y<floor&&!solid(a,x,y+1,z)&&(p.falling||!grip(a,p.pos))
    return
  }
  if(solid(a,x,y+1,z)||(!p.hanging&&!p.falling&&grip(a,p.pos))){
    p.hanging=0
    p.falling=false
    return
  }
  const anchor=p.links.findIndex(v=>grip(a,v))
  if(anchor<0){
    p.hanging=0
    p.falling=true
    return
  }
  let [u,v,w]=p.links[anchor]
  let span=anchor+1
  if(solid(a,u,v+1,w)){
    // A solid ledge blocks the vertical line directly under the grip.
    // Keep the first unsupported segment over its edge.
    ;[u,v,w]=anchor?p.links[anchor-1]:p.pos
    span--
  }
  // Swing only the free portion down. Stop at a shelf of uneaten blocks.
  let free=0
  const floor=3+Math.floor((290-fruitCenter(p.apple)[1]-2)/10)
  while(free<span&&v+free<floor&&!solid(a,u,v+free+1,w))free++
  p.hanging=free===span?anchor+1:0
  p.falling=false
  p.pos=[u,v+free,w]
  p.tailHead=p.pos.slice()
  for(let i=0;i<anchor;i++)p.links[i]=[u,v+Math.max(0,free-i-1),w]
}
// Two angular coordinates in the horizontal plane, measured from vertical.
function rockingCenter(i,now){
  const shift=fruitRock(i,now,apples[i].fallAt)
  return fruitCenter(i).map((v,k)=>v+shift[k])
}
function swing(p,now){
  const s=swings.get(p)
  if(!s)return
  if(!p.hanging||apples[p.apple].detached){swings.delete(p);return}
  const pivot=p.links[p.hanging-1]
  const length=p.pos[1]-pivot[1]
  if(length<=0)return
  const origin=rockingCenter(p.apple,now)
  const targets=[]
  for(let slot=0;slot<ends.length;slot++){
    const i=p.tree*ends.length+slot
    if(i===p.apple||apples[i].detached||apples[i].reset)continue
    targets.push([i,rockingCenter(i,now)])
  }
  // Substeps keep a fast swing from passing through a peel between snapshots.
  let previousHead
  for(let step=0;step<9;step++){
    const angle=Math.hypot(...s.angle)
    const gravity=53.5/length
    for(let k=0;k<2;k++){
      const drive=now<s.until?s.drive[k]:0
      const restoring=angle?Math.sin(angle)*s.angle[k]/angle:0
      s.speed[k]+=.01*(gravity*(drive*.93-restoring)-.38*s.speed[k])
      s.angle[k]+=.01*s.speed[k]
    }
    const a=Math.hypot(...s.angle)
    // Gravity slows the swing on the way up without reflecting at horizontal.
    const tilt=a,scale=tilt?Math.sin(tilt)/tilt:1
    const dir=[s.angle[0]*scale,Math.cos(tilt),s.angle[1]*scale]
    const point=n=>pivot.map((v,k)=>v+dir[k]*n)
    const head=point(length)
    for(const [i,center] of targets){
      const offset=head.map((v,k)=>origin[k]+10*v-(k===1?28:0)-center[k])
      if(Math.hypot(offset[0]/40,offset[1]/40,offset[2]/32)<=1){
        land(p,i,offset)
        traceTail(p)
        return
      }
    }
    if(step===7)previousHead=head
    if(step===8){
      // Convert the final 10 ms of tangential motion from cells to world units/s.
      s.velocity=head.map((v,k)=>(v-previousHead[k])*1000)
      p.pos=head
      p.tailHead=head.slice()
      for(let j=0;j<length-1;j++)p.links[j]=point(length-j-1)
    }
  }
}
function releaseSwing(p){
  const source=p.apple
  if(!p.hanging||source<0||apples[source].detached)return
  const velocity=swings.get(p)?.velocity||[0,0,0]
  const shift=fruitRock(source,Date.now(),apples[source].fallAt)
  const x=launchPoint(source,p.pos,shift),links=p.links.map(v=>launchPoint(source,v,shift))
  leave(p,true)
  p.flight={source,velocity,time:Date.now()}
  p.body={ground:true,x,n:[0,-1,0],forward:[0,0,-1]}
  p.tailSpace='orchard'
  p.tailHead=x.slice()
  p.links=links
}
function fly(p){
  const {source,velocity}=p.flight
  const x=p.body.x
  const available=i=>!apples[i].detached&&!apples[i].reset
  for(let step=0;step<9;step++){
    p.flight.time=(p.flight.time??Date.now())+10
    const hit=flightStep(x,velocity,source,available,i=>apples[i].fallAt?fruitRock(i,p.flight.time,apples[i].fallAt):null)
    if(hit){
      if(hit.apple>=0){land(p,hit.apple,hit.offset);return}
      if(hit.tree!==undefined){
        // Face up the trunk or inward along the branch after grabbing it.
        const end=joints[hit.limb],start=joints[nodes[hit.limb][3]]
        const axis=end.map((v,k)=>(v-start[k])*(hit.limb<=3?1:-1))
        const size=Math.hypot(...axis)
        const heading=axis.map(v=>v/size)
        p.tree=hit.tree
        p.body=attach(hit.local,heading)
        if(p.body.along>.975)p.caughtLimb=p.body.limb
        p.node=p.body.along>.5?p.body.limb:nodes[p.body.limb][3]
        p.walk=0
        delete p.flight
        return
      }
      traceTail(p)
      p.links=flattenLinks([x,...p.links],5).slice(1)
      delete p.flight
      return
    }
    traceTail(p)
  }
}
function drop(p){
  if(p.body?.ground){
    p.fallSpeed+=4.33
    p.body.x[1]=Math.min(290,p.body.x[1]+p.fallSpeed)
    if(p.body.x[1]===290){p.falling=false;delete p.fallSpeed}
    return
  }
  const [x,y,z]=p.pos
  const a=apples[p.apple]
  if(solid(a,x,y+1,z)||a.detached&&y>=bottomLayer(a.gone)){p.falling=false;return}
  if(a.detached){
    p.pos=[x,y+1,z]
    traceTail(p)
    return
  }
  if(y>=6){
    const [u,v,w]=fruitCenter(p.apple),[ox,,oz]=grove[p.tree]
    leave(p,true)
    p.body={ground:true,x:[ox+u+x*10,Math.min(290,v+2+(y-3)*10),oz+w+z*10],
      n:[0,-1,0],forward:[0,0,-1]}
    p.falling=true
    p.fallSpeed=10
    return
  }
  // With no grip, the whole body falls instead of leaving a new tail trail.
  p.pos=[x,y+1,z]
  p.links=p.links.map(([u,v,w])=>[u,v+1,w])
  p.tailHead=p.pos.slice()
}
function land(p,i,offset=[0,-1,0]){
  leave(p)
  p.tree=treeOf(i)
  p.node=ends[i%ends.length]
  const x=fruitCenter(i).map((v,k)=>v+offset[k])
  p.body=onPeel(i,x,[0,0,1])
}
function inFlight(i){
  return !!apples[i]?.detached&&(Date.now()-apples[i].detached)<landingTime(i)*1000
}
function groundCell(i,[x,y,z]){
  const [u,,v]=fruitCenter(i),[ox,,oz]=grove[treeOf(i)]
  return [ox+u+x*10,285+(y-bottomLayer(apples[i].gone))*10,oz+v+z*10]
}
function insideLink(p,j){
  const t=p.trailing
  return t&&j>=t.from&&j<t.from+t.cells.length
}
function trimTrailing(p){
  const t=p.trailing
  if(!t)return
  t.cells.length=Math.max(0,Math.min(t.cells.length,p.length-t.from))
  if(!t.cells.length)delete p.trailing
}
function toGround(p,i){
  const [x,,z]=fruitCenter(i)
  const distance=Math.hypot(x,z)
  const forward=[-x/distance,0,-z/distance]
  const exiting=p.apple===i&&p.tailSpace==='inside'+i&&!apples[i].reset
  const cells=exiting?p.links.slice():[]
  const outside=exiting?p.exposed||[]:[]
  leave(p,true)
  const origin=grove[p.tree]
  if(exiting){
    const head=groundCell(i,p.pos)
    head[1]=290
    p.body={ground:true,x:head,n:[0,-1,0],forward}
    p.exitApple=i
    p.tailHead=head.slice()
    p.tailSpace='orchard'
    p.links=[...cells.map(v=>groundCell(i,v)),...outside]
    if(cells.length)p.trailing={apple:i,from:0,cells,distance:0,last:head.slice()}
    return
  }
  p.body={ground:true,x:[origin[0]+x+forward[0]*59,290,origin[2]+z+forward[2]*59],n:[0,-1,0],forward}
}
function dismount(p){
  const [x,,z]=p.body.x
  const length=Math.hypot(x,z)||1
  const forward=[x/length,0,z/length],origin=grove[p.tree]
  leave(p,true)
  p.body={ground:true,x:[origin[0]+forward[0]*125,290,origin[2]+forward[2]*125],n:[0,-1,0],forward}
}
const {setThaw,channelAt,weather,riverAt,bridgeAt,bridgeHeight,bankLimits}=require('./world')
const seasonClock=require('./season')()
function updateWeather(){
  setThaw(seasonClock(players.size>0,Date.now()))
}
const glide=new WeakMap()
function groundStep(p,walking){
  const [f,r]=walking?p.drive:[0,0],[a,,b]=p.body.forward
  const [px,py,pz]=p.body.x,channel=p.body.bridge?null:riverAt(px,pz)
  if(weather.winter&&p.body.iceSwim&&channel){
    // Stay below the ice and inside the sloping banks until back in open water.
    const current=channel.open?0:.32
    const depth=py-290
    const minX=depth<34||!p.body.diving?Math.max(-725,weather.edge):-725
    const x=Math.max(minX,Math.min(1319,px+2.25*(a*f-b*r)+current*channel.dx))
    const {center,width}=channelAt(x)
    const limit=width*(1-.46*Math.min(1,depth/38))-.1
    const z=center+Math.max(-limit,Math.min(limit,pz-center+2.25*(b*f+a*r)+current*channel.dz))
    const next=Math.max(0,Math.min(49,depth+(p.body.diving?1.35:-1.35)))
    p.body.x=[x,290+next,z]
    if(!next&&!p.body.diving){delete p.body.iceSwim;delete p.body.diving}
    return false
  }
  const flow=weather.winter&&!channel?.open?null:channel
  const speed=2.25,drift=walking ? .6 : 1
  let dx=speed*(a*f-b*r),dz=speed*(b*f+a*r)
  if(weather.winter&&channel&&!channel.open){
    if(!walking){
      const last=glide.get(p.body)
      if(!last)return true
      dx=last[0]*.89;dz=last[1]*.89
    }
    if(Math.hypot(dx,dz)>.08)glide.set(p.body,[dx,dz])
    else glide.delete(p.body)
  }else glide.delete(p.body)
  const x=px+dx+drift*(flow?.dx??0)
  const z=pz+dz+drift*(flow?.dz??0)
  const [rx,,rz]=rallyIsland
  const gap=(u,v)=>Math.max(Math.abs(u-rx)-60,Math.abs(v-rz)-40)
  if(gap(x,z)<0&&gap(x,z)<gap(p.body.x[0],p.body.x[2]))return true
  const [cx,,cz]=chessBoard
  const distance=(u,v)=>Math.max(Math.abs(u-cx),Math.abs(v-cz))
  if(distance(x,z)<44&&distance(x,z)<distance(p.body.x[0],p.body.x[2]))return true
  const [bx,,bz]=noticeBoard
  if(Math.abs(x-bx)<55&&Math.abs(z-bz)<13&&
    Math.max(Math.abs(x-bx)-55,Math.abs(z-bz)-13)<
    Math.max(Math.abs(p.body.x[0]-bx)-55,Math.abs(p.body.x[2]-bz)-13))return true
  for(const [tree,[ox,,oz]] of grove.entries()){
    if(Math.hypot(x-ox,z-oz)<58){
      delete p.exitApple
      p.tree=tree
      p.body=attach([x-ox,248,z-oz],[0,-1,0])
      p.walk=0
      return true
    }
  }
  for(let i=0;i<apples.length;i++){
    if(!apples[i].detached||apples[i].reset||inFlight(i))continue
    const [ox,,oz]=grove[treeOf(i)]
    const [u,,v]=fruitCenter(i)
    const dx=x-u-ox,dz=z-v-oz
    if(i===p.exitApple){
      if(Math.hypot(dx,dz)<=34)continue
      delete p.exitApple
    }
    if(Math.hypot(dx,dz)>48)continue
    const gone=apples[i].gone,bottom=bottomLayer(gone)
    // Only the remaining bottom faces touch the meadow. Allow walking
    // under the overhang until the head actually reaches one of them.
    for(const block of fruitBlocks){
      if(block.y!==bottom||gone.has(block.k))continue
      const gapX=Math.max(0,Math.abs(dx-block.x)-5)
      const gapZ=Math.max(0,Math.abs(dz-block.z)-5)
      if(Math.hypot(gapX,gapZ)>6)continue
      // Finish the ground step before changing coordinate systems. The
      // previous head becomes the first exposed link after this bite.
      p.body.x=[x,290,z]
      traceTail(p)
      const outside=[p.tailHead,...p.links]
      leave(p)
      p.exposed=outside
      p.tree=treeOf(i)
      p.node=ends[i%ends.length]
      p.apple=i
      p.last=Date.now()
      const entry=[block.x/10,bottom,block.z/10]
      p.tailSpace='inside'+i
      p.tailHead=entry.slice()
      p.links=[]
      bite(p,entry)
      return true
    }
  }
  const scale=Math.min(1,orchardRadius/Math.hypot(x-270,z-425))
  const u=270+(x-270)*scale,v=425+(z-425)*scale
  // Swimmers keep their depth under the span. Only a dry approach boards it.
  const bridge=bridgeAt(u,v)
  if(bridge&&(p.body.bridge||!channel&&Math.abs(v-bridge.z)>100)){
    p.body.bridge=true
    p.body.x=[u,290-bridgeHeight(v-bridge.z),v]
    return false
  }
  delete p.body.bridge
  const nextWater=riverAt(u,v)
  const water=weather.winter&&!nextWater?.open?null:nextWater
  if(!water)delete p.body.diving
  const bottom=water?.depth??0
  const target=p.body.diving?bottom:0
  const current=py-290
  const rise=Math.max(-1.35,Math.min(1.35,target-current))
  const depth=Math.max(0,Math.min(bottom,current+rise))
  p.body.x=[u,290+depth,v]
  return false
}
const scraps=new Map()
let nextScrap=1
function flattenLinks(links,spacing){
  // Lay steep sections out along the ground instead of stacking their links.
  const floor=[]
  let ux=1,uz=0
  for(const [i,[x,y,z]] of links.entries()){
    if(!i){floor.push([x,290,z]);continue}
    const [a,b,c]=links[i-1],horizontal=Math.hypot(x-a,z-c)
    if(horizontal>.1){ux=(x-a)/horizontal;uz=(z-c)/horizontal}
    const length=Math.min(spacing,Math.hypot(horizontal,y-b))
    const prev=floor[i-1]
    floor.push([prev[0]+ux*length,290,prev[2]+uz*length])
  }
  return floor
}
function dropLinks(space,color,links){
  if(!links.length)return
  const id=nextScrap++
  if(space.startsWith('skin')){
    const i=Number(space.slice(4)),origin=grove[treeOf(i)]
    const dy=apples[i].detached?groundY-2+(6-bottomLayer(apples[i].gone))*10-fruitCenter(i)[1]:0
    links=links.map(([x,y,z])=>[x+origin[0],y+dy,z+origin[2]])
    space='orchard'
  }
  const piece={id,space,color,links:links.map(v=>v.slice())}
  scraps.set(id,piece)
  if(space!=='orchard'||links.every(v=>v[1]===290))return
  const floor=flattenLinks(links,8)
  // Keep the entire strand together when it lands against the trunk.
  for(const [x,,z] of grove){
    const near=floor.find(([u,,v])=>Math.hypot(u-x,v-z)<60)
    if(!near)continue
    const d=Math.hypot(near[0]-x,near[2]-z)
    const nx=d?(near[0]-x)/d:1,nz=d?(near[2]-z)/d:0
    const shift=60-Math.min(...floor.map(([u,,v])=>(u-x)*nx+(v-z)*nz))
    for(const v of floor){v[0]+=nx*shift;v[2]+=nz*shift}
  }
  falls.set(piece,{from:piece.links,floor,start:Date.now(),height:Math.max(1,...links.map(v=>290-v[1]))})
}
const falls=new Map()
function updateFalls(now){
  for(const [piece,{from,floor,start,height}] of falls){
    const t=Math.min(1,267.5*((now-start)/1000)**2/height)
    piece.links=t===1?floor:from.map((v,i)=>v.map((n,j)=>n+(floor[i][j]-n)*t))
    if(t===1)falls.delete(piece)
  }
}
function eatLink(space,source,loose,i){
  const color=loose?source.color:source.id
  if(source.trailing){
    const t=source.trailing
    const cut=space==='orchard'?i:t.from+i
    const end=t.from+t.cells.length
    if(cut<t.from)dropLinks('orchard',color,source.links.slice(cut+1,t.from))
    if(cut<end)dropLinks('inside'+t.apple,color,t.cells.slice(Math.max(0,cut+1-t.from)))
    dropLinks('orchard',color,source.links.slice(Math.max(end,cut+1)))
    source.links.length=source.length=cut
    trimTrailing(source)
    return
  }
  if(source.exposed){
    if(space==='orchard'){
      dropLinks(space,color,source.exposed.slice(i+1))
      source.exposed.length=i
      source.length=source.links.length+i
      if(!i)delete source.exposed
      return
    }
    // Cutting the inside portion disconnects everything outside as well.
    dropLinks('orchard',color,source.exposed)
    delete source.exposed
  }
  dropLinks(space,color,source.links.slice(i+1))
  if(loose){
    scraps.delete(source.id)
    dropLinks(space,color,source.links.slice(0,i))
  }else{
    source.links=source.links.slice(0,i)
    source.length=i
  }
}
const caveRuns=new WeakMap()
const {atCaveDoor,newCave,moveCave}=require('./world')
function caveCommand(p,action){
  if(action==='exit'||!atCaveDoor(p))return caveRuns.delete(p)
  if(action==='enter')return caveRuns.set(p,newCave(p))
  const run=caveRuns.get(p)
  if(!run)return
  if(action==='hit'){run.x=7;run.z=11;return}
  const step={u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]}[action]
  if(!Array.isArray(step))return
  const tile=moveCave(run,...step)
  if(tile==='C'){
    if(run.mirror)p.diamond=true
    else if(run.shadow)p.emerald=true
    else if(run.storm)p.sapphire=true
    else if(run.hard)p.ruby=true
    else p.crowned=true
  }
  if(tile==='E')caveRuns.delete(p)
}
const {flightArea,orchardRadius,canLandBee,honeyMeter,atHive,hiveBase,meadow,flowerGrowth,nectarCapacity}=require('./world')
const beds=meadow(),pickedBeds=new Map()
let honey=0
function nearestFlower(p){
  const [x,y,z]=p.body.x
  if(y<240||p.nectar>=nectarCapacity)return
  let nearest,range=25
  for(const bed of beds){
    if(pickedBeds.has(bed.id)||Math.abs(x-bed.x)>46||Math.abs(z-bed.z)>46)continue
    for(let i=0;i<4;i++){
      const growth=flowerGrowth(bed,i)
      if(growth<=.45)break
      const angle=bed.phase+i*2.4
      const top=290-(16+5*Math.sin(angle))*growth
      const u=bed.x+i*7*Math.cos(angle),v=bed.z+i*7*Math.sin(angle)
      const distance=Math.hypot(x-u,y-top,z-v)
      if(distance>range)continue
      if([...players.values()].some(other=>other.flower?.bed===bed.id))break
      nearest={bed:bed.id,color:bed.color,point:[u,top-5,v]}
      range=distance
    }
  }
  return nearest
}
function takeOff(p){
  const fromHive=!!p.comb
  delete p.comb
  delete p.flower
  delete p.bloom
  p.walk=0
  p.body.x=[p.body.x[0],232,p.body.x[2]+(fromHive?65:0)]
}
function flowerCommand(p,s,now){
  const game=p.flower
  if(!game){
    const target=nearestFlower(p)
    if(!target||s!=='flower:'+target.bed)return
    delete p.airVelocity
    p.body.x=target.point
    p.walk=0
    delete p.bloom
    p.flower={bed:target.bed,color:target.color,until:now+20000,hits:0,petal:Math.floor(Math.random()*5)}
    return
  }
  if(now>=game.until||s==='flower:cancel')return takeOff(p)
  if(s!=='drop:'+game.hits+':'+game.petal)return
  if(++game.hits===3){
    pickedBeds.set(game.bed,now+20000)
    p.nectar=(p.nectar||0)+1
    takeOff(p)
  }else game.petal=(game.petal+1+Math.floor(Math.random()*4))%5
}
function combCommand(p,s,now){
  const game=p.comb
  if(s==='comb:cancel')return takeOff(p)
  const match=/^comb:(\d+):(\d+)$/.exec(s)
  if(!match||Number(match[1])!==game.start)return
  // Judge the frame the player saw, allowing for the network round trip.
  const at=Number(match[2])
  if(at<game.start||at<now-450||at>now+50)return
  const {inside}=honeyMeter(game,at)
  if(inside&&++game.hits===3){
    honey+=p.nectar
    delete p.nectar
    return takeOff(p)
  }
  game.missed=!inside
  game.start=now+250
}
function forage(p,now){
  const [x,y,z]=p.body.x
  const [hx,hy,hz]=hiveBase
  if(p.nectar&&z>=hz&&Math.hypot(x-hx,y-(hy-20),z-(hz+28))<=55){
    p.walk=0
    delete p.bloom
    delete p.airVelocity
    p.body.x=[hx,hy-20,hz+28]
    p.comb={start:now,hits:0}
    return
  }
  p.bloom=nearestFlower(p)?.bed
}
function turnAtHive(p,yaw){
  if(!atHive(p)||!p.look){delete p.spin;return}
  const delta=yaw-p.look[0]
  // Unwrap the camera heading across ±π. Reversing unwinds the turn.
  p.spin=(p.spin||0)+Math.atan2(Math.sin(delta),Math.cos(delta))
  if(Math.abs(p.spin)<6*Math.PI-.0002)return
  delete p.spin
  p.bee=true
  p.walk=0
  p.body.x=[p.body.x[0],210,p.body.x[2]]
}
function easeFlightEdge(body,target,x,y,z){
  const {radius,turnWidth,ceiling,climbZone}=flightArea
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
  if(target[1]<0)target[1]*=smooth((y-ceiling)/climbZone)
  const distance=Math.hypot(x-270,z-425)
  if(distance<=radius-turnWidth)return target
  const nx=(x-270)/distance,nz=(z-425)/distance
  const outward=target[0]*nx+target[2]*nz
  if(outward<.001)return target
  // Turn the flight frame with the thrust. A held direction then follows
  // one continuous arc instead of alternating sides on a head-on approach.
  const side=target[2]*nx-target[0]*nz
  const turn=smooth((distance-radius+turnWidth)/turnWidth)
  const angle=(side<0?-1:1)*Math.min(.21*turn,Math.atan2(outward,Math.abs(side))+.06)
  const c=Math.cos(angle),s=Math.sin(angle)
  const rotate=([u,h,v])=>[u*c-v*s,h,u*s+v*c]
  body.forward=rotate(body.forward)
  return rotate(target)
}
function beeStep(p,now){
  // Velocity is in world units per 90 ms tick, independent of camera turns.
  const powered=p.walk>now
  if(!powered&&!p.airVelocity)return
  const [f,r]=powered?p.drive:[0,0],[a,,b]=p.body.forward
  const [yaw,pitch]=p.look||[0,0]
  const [x,y,z]=p.body.x
  const forward=f*Math.cos(yaw)+r*Math.sin(yaw)
  const vertical=forward*Math.sin(pitch)
  // At a height limit, redirect steep forward input along the surface.
  // Otherwise the chase camera can face ahead while all thrust points into the ground.
  const gap=vertical>0?flightArea.floor-y:y-flightArea.ceiling
  const glide=Math.max(0,1-Math.max(0,gap)/45)*.65
  const shorten=forward*(1-Math.max(Math.cos(pitch),glide))
  const u=f-shorten*Math.cos(yaw),v=r-shorten*Math.sin(yaw)
  const load=(p.nectar||0)/nectarCapacity
  const speed=22-4*load
  // Positive Y points down. A full bee can still hover without input.
  const thrust=[speed*(a*u-b*v),vertical*(vertical<0?20-9*load:20+2*load),speed*(b*u+a*v)]
  if(p.course){
    const {index}=p.course
    const gate=beeCourse.gates[index]
    const lap=index>=beeCourse.lapStart&&index<=beeCourse.lapEnd
    const factor=lap ? .42 : gate.vertical<=41 ? .52 : .79
    for(let i=0;i<3;i++)thrust[i]*=factor
  }
  const target=easeFlightEdge(p.body,thrust,x,y,z)
  const previous=p.airVelocity||[0,0,0]
  const response=powered ? .42-.18*load : (p.bloom!=null ? .68 : .52)-.23*load
  const velocity=previous.map((value,i)=>value+(target[i]-value)*response)
  if(!powered&&Math.hypot(...velocity)<.12){
    delete p.airVelocity
    return
  }
  const dx=x-270+velocity[0],dz=z-425+velocity[2]
  const scale=Math.min(1,flightArea.radius/Math.hypot(dx,dz))
  // Ease the descent over the last few wing lengths without braking forward flight.
  const clearance=flightArea.floor-y
  const descent=Math.min(velocity[1],Math.max(1,clearance*.48))
  const next=[270+dx*scale,Math.max(flightArea.ceiling,Math.min(flightArea.floor,y+descent)),425+dz*scale]
  // Discard blocked momentum at the ceiling, ground and orchard edge.
  p.airVelocity=next.map((value,i)=>value-p.body.x[i])
  p.body.x=next
}
function landBee(p){
  if(!canLandBee(p))return
  const [x,,z]=p.body.x
  delete p.comb
  delete p.flower
  delete p.bloom
  delete p.airVelocity
  delete p.bee
  delete p.nectar
  delete p.tailSpace
  p.body.x=[x,290,z]
  p.walk=0
  p.safeUntil=Date.now()+1500
}
function command(p,s){
  if(s.startsWith('cave:')){caveCommand(p,s.slice(5));return}
  if(s.startsWith('table:'))return tableFeed.update(p,s.slice(6))
  if(s==='race:leave')tableFeed.update(p,'')
  if(s.startsWith('race:'))return rally.command(p,s.slice(5))
  if(s.startsWith('chess:'))return chess.command(p,s.slice(6))
  if(s==='look:off'){delete p.look;delete p.spin;return}
  if(s.startsWith('look:')){
    const angles=s.slice(5).split(',').map(Number)
    if(angles.length===2&&angles.every(Number.isFinite)&&
       Math.abs(angles[0])<=Math.PI+.001&&Math.abs(angles[1])<=Math.PI/2+.001){
      turnAtHive(p,angles[0])
      p.look=angles
    }
    return
  }
  if(s.startsWith('name:')){
    const name=s.slice(5).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').trim().replace(/ +/g,' ')
    p.name=Array.from(name).slice(0,16).join('')||'Uss '+(p.id+1)
    return
  }
  if(inFlight(p.body?.peel??p.apple))return
  if(p.flight||p.falling&&p.body?.ground)return
  if(p.bee){
    if(s.startsWith('course:'))return beeCourse.command(p,s,Date.now())
    if(p.course&&(s==='landBee'||s.startsWith('flower:')))return
    if(p.comb)return combCommand(p,s,Date.now())
    if(p.flower||s.startsWith('flower:'))return flowerCommand(p,s,Date.now())
    if(s==='landBee')return landBee(p)
    if(s!=='stop'&&s!=='resume'&&!/^m-?\d{1,4},-?\d{1,4}$/.test(s))return
  }
  if(s==='dive'){
    if(!p.body?.ground||p.body.bridge||p.apple>=0)return
    const water=riverAt(p.body.x[0],p.body.x[2])
    if(!water||weather.winter&&!water.open)return
    if(weather.winter){
      p.body.iceSwim=true
      glide.delete(p.body)
    }
    p.body.diving=!p.body.diving
    return
  }
  if(s==='release'){releaseSwing(p);return}
  if(p.hanging&&/^swing:-?\d{1,4},-?\d{1,4}$/.test(s)){
    const drive=s.slice(6).split(',').map(Number)
    const magnitude=Math.max(1000,Math.hypot(...drive))
    const motion=swings.get(p)||{angle:[0,0],speed:[0,0]}
    motion.drive=drive.map(v=>v/magnitude)
    motion.until=Date.now()+230
    swings.set(p,motion)
    return
  }
  if(s==='stop'&&swings.has(p))swings.get(p).until=0
  if(s==='down'&&p.body?.limb===1&&p.body.along<.4){dismount(p);return}
  const riding=p.body?.peel??p.apple
  if((s==='ground'||s==='back')&&apples[riding]?.detached){
    toGround(p,riding)
    return
  }
  if(/^g[0-5]$/.test(s)&&p.apple<0){
    let i=p.tree*ends.length+Number(s[1])
    if(!apples[i].detached)i+=slots
    if(apples[i].detached&&!inFlight(i)&&!apples[i].reset)land(p,i)
    return
  }
  if(s==='peel'&&p.apple>=0){
    const offset=p.pos.map((v,j)=>v-(j===1?2.8:0))
    land(p,p.apple,offset)
    return
  }
  const skin=p.body?.peel
  if(skin!==undefined&&s.startsWith('bite:')){
    const [,k,ray]=s.split(':')
    if(!shape.has(k)||!ray)return
    const dir=ray.split(',').map(Number)
    if(dir.length!==3||!dir.every(Number.isFinite)||Math.abs(Math.hypot(...dir)-1)>.01)return
    const eye=p.body.x.map((v,j)=>v+16*p.body.n[j])
    if(pickBlock(skin,eye,dir,apples[skin].gone)!==k)return
    leave(p)
    p.node=ends[skin%ends.length]
    p.apple=skin
    p.pos=k.split(',').map(Number)
    bite(p,p.pos)
    return
  }
  if(s==='back'){
    const fromSkin=p.body?.peel!==undefined&&!apples[p.body.peel].detached
    leave(p)
    if(fromSkin){
      const a=joints[p.node],b=joints[nodes[p.node][3]]
      const d=b.map((v,i)=>v-a[i]),len=Math.hypot(...d)
      p.body=attach(a.map((v,i)=>v+d[i]*.16-(i===1?10:0)),d.map(v=>v/len))
    }
    return
  }
  if(p.apple>=0){
    if(p.falling||!/^d[0-5]$/.test(s)||Date.now()-p.last<75)return
    p.last=Date.now()
    if(p.hanging&&swings.has(p)){
      settle(p)
      if(p.falling)return
    }
    const pos=p.pos.map((v,i)=>v+dirs[+s[1]][i])
    if(p.hanging&&s==='d3'){
      // Retract along the suspended section without biting our own neck.
      p.pos=p.links.shift()
      p.tailHead=p.pos.slice()
      p.links.push(p.links.at(-1)||p.pos)
      p.hanging--
      return
    }
    const outside=!shape.has(key(...pos))
    if(apples[p.apple].detached&&(outside||s==='d1'&&p.pos[1]>=bottomLayer(apples[p.apple].gone))){
      toGround(p,p.apple)
      return
    }
    if(s==='d1'&&fruitCenter(p.apple)[1]+2+(pos[1]-3)*10>290)return
    if(outside&&!shape.has(key(...p.pos))&&s!=='d1')return
    if(outside||apples[p.apple].gone.has(key(...pos))){
      p.pos=pos
      p.falling=true
      traceTail(p)
      settle(p)
    }else bite(p,pos)
    return
  }
  if(s==='surface'){
    if(!p.body){
      const a=joints[p.node],b=joints[p.path[0]]||a
      const x=a.map((v,i)=>v+(b[i]-v)*p.progress)
      const axis=p.node>=4?joints[p.node].map((v,i)=>v-joints[nodes[p.node][3]][i]):[0,-1,0]
      const len=Math.hypot(...axis)
      p.body=attach([x[0],x[1]-(p.node===0?37:0),x[2]+38],axis.map(v=>v/len))
      p.path=[]
      p.progress=0
    }
    p.walk=0
    return
  }
  if(s==='stop'||s==='resume'){p.walk=0;return}
  if(p.body&&/^m-?\d{1,4},-?\d{1,4}$/.test(s)){
    const [f,r]=s.slice(1).split(',').map(Number)
    const len=Math.max(1000,Math.hypot(f,r))
    p.drive=[f/len,r/len]
    // Allow brief gaps between flight input packets. Explicit stop remains immediate.
    p.walk=Date.now()+(p.bee?550:260)
    return
  }
  if(apples[skin]?.detached)return
  if(p.body&&/^(n\d{1,2}|d[0-3])$/.test(s)){
    p.body=null
    p.walk=0
  }
  if(p.progress)return
  let target
  if(/^n\d{1,2}$/.test(s))target=Number(s.slice(1))
  if(/^d[0-3]$/.test(s)){
    const d=+s[1],parent=nodes[p.node][3]
    if(ends.includes(p.node))target=d===1?p.node:parent
    else if(p.node>=4)target=d===(nodes[p.node][0]>0?0:2)?p.node+1:parent
    else if(d===3)target=Math.min(3,p.node+1)
    else if(d===1)target=parent
    else if(p.node)target=4+(p.node-1)*4+(d===0?2:0)
  }
  if(!nodes[target])return
  p.path=route(p.node,target)
  if(!p.path.length)enter(p)
}
// Keep only recent movement on snow. Late arrivals receive the history once.
const snowTracks=[]
function recentTracks(now){
  let expired=0
  while(expired<snowTracks.length&&now-snowTracks[expired][0]>=weather.coverMs)expired++
  if(expired)snowTracks.splice(0,expired)
  return snowTracks
}
wss.on('connection',(ws,req)=>{
  const p=worms.join(req,ws,players,leave)
  if(!p)return ws.close(4000)
  chess.bind(p,identity(req))
  const {id}=p
  const boardToken=require('node:crypto').randomUUID()
  sessions.set(boardToken,p)
  updateWeather()
  ws.on('close',()=>{sessions.delete(boardToken);updateWeather()})
  ws.send(JSON.stringify({id,snowTracks:recentTracks(Date.now()),boardToken,boardPosts,boardInk}))
  ws.on('message',data=>{if(players.get(id)===p)command(p,data.toString())})
})
// Tree and ground use orchard coordinates. Inside a fruit each link follows
// the previous occupied cell. Keep a single authoritative path for late joins.
function traceTail(p){
  const skin=p.body?.peel
  const space=p.apple>=0?'inside'+p.apple:skin!==undefined?'skin'+skin:'orchard'
  const step=p.apple>=0?1:skin!==undefined?3:p.body?.ground?5:8
  const a=joints[p.node],b=joints[p.path[0]]||a
  const local=p.body?.x||a.map((v,i)=>v+(b[i]-v)*p.progress)
  const head=p.apple>=0?p.pos:p.body?.ground?local:local.map((v,i)=>v+grove[p.tree][i])
  const prior=p.tailHead
  const distance=prior?Math.hypot(...head.map((v,i)=>v-prior[i])):Infinity
  if(p.trailing&&space==='orchard'&&distance<=step*12){
    const t=p.trailing
    // Sample the outgoing path at ground-link spacing, including several
    // samples per server tick. A stationary head never pulls the tail out.
    for(let d=5-t.distance;d<=distance;d+=5){
      p.links.unshift(t.last)
      t.last=prior.map((v,k)=>v+(head[k]-v)*d/distance)
      p.links.length=Math.min(p.links.length,p.length)
      t.from++
    }
    t.distance=(t.distance+distance)%5
    trimTrailing(p)
    p.tailHead=head.slice()
  }else if(p.tailSpace!==space||distance>step*12){
    delete p.trailing
    p.tailSpace=space
    p.tailHead=head.slice()
    p.links=[]
    // Only the starting body protrudes. Longer tails uncoil as the worm moves.
    for(let i=1;i<=p.length;i++){
      const n=p.apple>=0?-Math.min(i,3)*.22:Math.min(i,3)
      p.links.push(head.map((v,j)=>v-(p.body?.forward?.[j]??(j===1?-1:0))*step*n))
    }
  }else if(p.apple>=0&&distance>0){
    p.links.unshift(prior)
    if(p.exposed){
      // Each step pulls the next link through the opening, even on a
      // growth step. The remaining links follow the same ground path.
      p.exposed.pop()
      if(!p.exposed.length)delete p.exposed
      if(p.links.length+(p.exposed?.length||0)<p.length)
        p.links.unshift(prior.map((v,k)=>(v+head[k])/2))
    }
    p.links.length=Math.min(p.length,p.links.length)
    p.tailHead=head.slice()
  }else if(distance>0){
    const steps=Math.max(1,Math.ceil(distance/step))
    for(let k=1;k<=steps;k++){
      let lead=prior.map((v,j)=>v+(head[j]-v)*k/steps)
      for(let i=0;i<p.length;i++){
        const point=p.links[i]||p.links.at(-1)||prior
        const delta=point.map((v,j)=>v-lead[j])
        const d=Math.hypot(...delta)
        if(d>step)lead=lead.map((v,j)=>v+delta[j]*step/d)
        else lead=point
        p.links[i]=lead
      }
    }
    p.tailHead=head.slice()
  }
  while(p.links.length+(p.exposed?.length||0)<p.length)p.links.push(p.links.at(-1)||head)
}
const hedgehogs=grove.map(([x,,z],i)=>({
  x:x+260*Math.cos(i*2),z:z+260*Math.sin(i*2),angle:i*2,phase:i*2,target:null,chewUntil:0,hunger:60,hungerUpdated:null
}))
function keepOnBank(h){
  const [north,south]=bankLimits(h.x)
  if(h.z>north&&h.z<south){
    h.z=h.z-north<south-h.z?north:south
    h.angle=Math.cos(h.angle)>=0?0:Math.PI
  }
}
function sheltered([x,,z]){
  return [noticeBoard,chessBoard,rallyIsland].some(([u,,v])=>Math.hypot(x-u,z-v)<=hedge.radius)
}

// Keep even the snout outside the leaves, around the entire ring.
function skirtHedge(h,x,z,speed,[bx,,bz]){
  const dx=h.x-bx,dz=h.z-bz
  const limit=hedge.radius+hedge.halfWidth+32
  if(Math.hypot(dx,dz)>=limit)return
  const side=dx*(z-bz)-dz*(x-bx)<0?-1:1
  const angle=Math.atan2(dz,dx)+side*Math.abs(speed)/limit
  h.x=bx+limit*Math.cos(angle)
  h.z=bz+limit*Math.sin(angle)
  h.angle=angle+side*Math.PI/2
}

// The mesh's snout extends 31 units in front of the body.
function closestFood(h,prey,now,bite){
  const reach=bite?31:0
  const x=h.x+reach*Math.cos(h.angle),z=h.z+reach*Math.sin(h.angle)
  let best=null,range=bite?7.5:415
  function consider(source,loose,point,index){
    if(sheltered(point)||riverAt(point[0],point[2]))return
    const d=Math.hypot(point[0]-x,point[1]-290,point[2]-z)
    if(d>=range)return
    range=d
    best={source,loose,point,index}
  }
  for(const p of prey){
    if(p.prickUntil>now||(p.body?.ground&&(sheltered(p.body.x)||riverAt(p.body.x[0],p.body.x[2]))))continue
    for(const [j,point] of (p.exposed||p.links||[]).entries())if(!insideLink(p,j))consider(p,false,point,j)
    if(!p.exposed)consider(p,false,p.body.x,-1)
  }
  for(const piece of scraps.values()){
    if(piece.space!=='orchard'||falls.has(piece))continue
    for(const [j,point] of piece.links.entries())consider(piece,true,point,j)
  }
  if(h.hunger>50){
    for(const [i,a] of apples.entries()){
      if(!a.detached||a.reset||inFlight(i))continue
      const [ox,,oz]=grove[treeOf(i)],[u,,v]=fruitCenter(i)
      const dx=ox+u-x,dz=oz+v-z
      if(Math.hypot(dx,dz)>range+40)continue
      // Eat from the near side inward, one remaining voxel per bite.
      for(const block of fruitBlocks){
        if(a.gone.has(block.k))continue
        const d=Math.hypot(dx+block.x,dz+block.z)
        if(d>=range)continue
        range=d
        best={apple:i,block:block.k,point:[ox+u+block.x,290,oz+v+block.z]}
      }
    }
  }
  return best
}
const fruitBlocks=cells.map(k=>{
  const [x,y,z]=k.split(',').map(Number)
  return {k,x:x*10,y,z:z*10}
}).sort((a,b)=>b.y-a.y)
const pawSteps=new WeakMap()
function pawTrail(h,x,z,tracks){
  const dx=h.x-x,dz=h.z-z,length=Math.hypot(dx,dz)
  if(!length||length>18)return
  const step=pawSteps.get(h)||{distance:0,side:1}
  const c=dx/length,s=dz/length
  for(let d=11-step.distance;d<=length;d+=11){
    const u=x+c*d-s*step.side*7,v=z+s*d+c*step.side*7
    if(!riverAt(u,v)&&!bridgeAt(u,v)){
      const a=Math.round(u),b=Math.round(v)
      tracks.push([a,b,a+Math.round(10*c),b+Math.round(10*s),'paw'])
    }
    step.side=-step.side
  }
  step.distance=(step.distance+length)%11
  pawSteps.set(h,step)
}
function hunt(now,tracks){
  const prey=[...players.values()].filter(p=>{
    if(caveRuns.has(p)){
      if(atCaveDoor(p))return false
      caveRuns.delete(p)
    }
    return !p.bee&&(p.exposed||p.body?.ground&&!p.flight&&!p.falling)&&!(p.safeUntil>now)
  })
  for(const [i,h] of hedgehogs.entries()){
    keepOnBank(h)
    const elapsed=h.hungerUpdated===null?0:Math.max(0,now-h.hungerUpdated)
    h.hungerUpdated=now
    h.hunger=Math.min(100,h.hunger+elapsed/750)
    if(h.chewUntil>now)continue
    const [ox,,oz]=grove[i]
    const oldX=h.x,oldZ=h.z
    const contact=closestFood(h,prey,now,true)
    const target=contact||closestFood(h,prey,now,false)
    h.target=target&&target.apple===undefined&&!target.loose?target.source.id:null
    if(!target)h.phase+=.011
    const [x,,z]=target?.point||[ox+260*Math.cos(h.phase),290,oz+260*Math.sin(h.phase)]
    const distance=Math.hypot(x-h.x,z-h.z)
    const pace=2+h.hunger*.1
    const speed=contact?0:target?Math.max(-pace,Math.min(pace,distance-31)):Math.min(pace*.375,distance)
    if(!contact&&distance>.01)h.angle=Math.atan2(z-h.z,x-h.x)
    h.x+=speed*Math.cos(h.angle)
    h.z+=speed*Math.sin(h.angle)
    // Slide around trunks, including when prey is directly opposite.
    for(const [u,,v] of grove){
      const dx=h.x-u,dz=h.z-v,d=Math.hypot(dx,dz)
      if(d>=63)continue
      const side=dx*(z-v)-dz*(x-u)<0?-1:1
      const angle=Math.atan2(dz,dx)+side*speed/63
      h.x=u+63*Math.cos(angle)
      h.z=v+63*Math.sin(angle)
      h.angle=angle+side*Math.PI/2
    }
    skirtHedge(h,x,z,speed,noticeBoard)
    skirtHedge(h,x,z,speed,chessBoard)
    skirtHedge(h,x,z,speed,rallyIsland)
    keepOnBank(h)
    if(tracks&&weather.snow>0)pawTrail(h,oldX,oldZ,tracks)
    const hit=contact||closestFood(h,prey,now,true)
    if(!hit)continue
    h.chewUntil=now+360
    h.target=null
    if(hit.apple!==undefined){
      const a=apples[hit.apple]
      a.gone.add(hit.block)
      h.hunger=Math.max(0,h.hunger-6)
      if(a.gone.size===cells.length)finishApple(hit.apple)
      continue
    }
    const {source,loose,index}=hit
    const before=loose?source.links.length:source.length
    if(index>=0)eatLink('orchard',source,loose,index)
    else{
      // A direct head hit retains the original short-tail penalty.
      source.length-=Math.min(3,Math.max(0,source.length-1))
      source.links.length=source.length
      trimTrailing(source)
    }
    if(!loose){
      source.prickUntil=now+3000
      source.hedgehogBite=before-source.length
    }
    if(loose||before>source.length)h.hunger=Math.max(0,h.hunger-18)
  }
}
function clearScraps(i){
  for(const [id,piece] of scraps)if(piece.space==='inside'+i||piece.space==='skin'+i)scraps.delete(id)
}
function growApples(now){
  for(let i=0;i<slots;i++){
    const a=apples[i],ground=i+slots
    if(a.fallAt&&now>=a.fallAt&&!a.detached&&!a.reset)detachApple(i,now)
    // A newer crop replaces the old windfall at this landing spot only
    // after any players on the previous fruit have left it.
    const occupied=apples[ground].detached&&[...players.values()].some(p=>(p.body?.peel??p.apple)===ground||p.trailing?.apple===ground)
    if(apples[ground].reset||apples[ground].detached&&a.detached&&!inFlight(i)&&!occupied){
      clearScraps(ground)
      apples[ground]=freshApple()
    }
    const ripe=a.detached?a.detached+growTime:a.reset
    if(!ripe||now<ripe)continue
    if(a.detached&&!a.reset){
      if(occupied)continue
      clearScraps(ground)
      apples[ground]=a
      for(const p of players.values()){
        if(p.trailing?.apple===i)p.trailing.apple=ground
        if(p.exitApple===i)p.exitApple=ground
        if(p.apple===i)p.apple=ground
        if(p.body?.peel===i)p.body.peel=ground
        if(p.tailSpace==='inside'+i)p.tailSpace='inside'+ground
        if(p.tailSpace==='skin'+i)p.tailSpace='skin'+ground
      }
      for(const piece of scraps.values()){
        if(piece.space==='inside'+i)piece.space='inside'+ground
        if(piece.space==='skin'+i)piece.space='skin'+ground
      }
      apples[i]=freshApple()
    }else{
      clearScraps(i)
      Object.assign(a,freshApple())
    }
  }
}
function tick(){
  const forageTime=Date.now()
  for(const [id,ready] of pickedBeds)if(ready<=forageTime)pickedBeds.delete(id)
  const tracks=[]
  updateFalls(Date.now())
  growApples(Date.now())
  for(const p of players.values()){
    if(inFlight(p.body?.peel??p.apple))continue
    if(p.bee){
      if(p.comb)continue
      if(p.flower){
        if(forageTime>=p.flower.until)takeOff(p)
      }else{
        const from=p.body.x
        beeStep(p,forageTime)
        if(p.course)beeCourse.advance(p,from,forageTime)
        else forage(p,forageTime)
      }
      continue
    }
    if(p.flight){fly(p);continue}
    if(p.falling){drop(p);continue}
    if(p.body&&p.apple<0){
      const walking=p.walk>Date.now()
      if(!weather.winter&&p.body.iceSwim)delete p.body.iceSwim
      if(weather.winter&&p.body.ground&&!p.body.bridge&&!p.body.iceSwim){
        // A saved swimmer must rejoin on top of the ice.
        delete p.body.diving
        if(p.body.x[1]>290)p.body.x[1]=290
      }
      const channel=p.body.ground&&riverAt(p.body.x[0],p.body.x[2])
      const drifting=channel?.open||p.body.iceSwim||glide.has(p.body)
      if(walking||p.body.ground&&!p.body.bridge&&drifting){
        const body=p.body,from=body.x
        for(let i=0;i<6;i++){
          if(p.body.ground){
            if(groundStep(p,walking))break
            continue
          }
          const skin=p.body.peel!==undefined
          const speed=skin?.52:1
          const previousY=p.body.x[1]
          p.body=crawl(p.body,p.drive[0]*speed,p.drive[1]*speed)
          if(skin)continue
          const {limb,along}=p.body
          if(limb===1&&along<.045&&p.body.x[1]>previousY){dismount(p);break}
          p.node=along>.5?limb:nodes[limb][3]
          if(limb!==p.caughtLimb||along<.95)delete p.caughtLimb
          if(!p.caughtLimb&&ends.includes(limb)&&along>.975&&!apples[appleAt(p,limb)].reset&&!apples[appleAt(p,limb)].detached){
            land(p,appleAt(p,limb))
            break
          }
        }
        if(weather.snow>0&&body.ground&&p.body===body&&!body.bridge&&from[1]===290){
          const [x,,z]=from,[u,,v]=body.x
          if(Math.hypot(u-x,v-z)>.1&&!(riverAt(x,z)&&riverAt(u,v))){
            tracks.push([Math.round(x),Math.round(z),Math.round(u),Math.round(v)])
          }
        }
      }
      continue
    }
    if(!p.path.length)continue
    const [x,y]=points[p.node], [u,v]=points[p.path[0]]
    p.progress+=24/Math.hypot(x-u,y-v)
    if(p.progress>=1){
      p.node=p.path.shift()
      p.progress=0
      if(!p.path.length){p.walk=0;enter(p)}
    }
  }
  for(const p of players.values()){
    if(p.spin&&!atHive(p))delete p.spin
    traceTail(p)
  }
  const now=Date.now()
  for(const p of players.values())if(p.apple>=0&&!inFlight(p.apple)){
    settle(p)
    swing(p,now)
  }
  hunt(now,tracks)
  recentTracks(now)
  for(const track of tracks)snowTracks.push([now,...track])
  const snapshots=[...players.values()].map(player=>{
    const {tailSpace,tailHead,links,...p}=player
    // A bee has no visible worm tail. Avoid shipping every hidden link each tick.
    if(p.bee)return {...p,trail:[],links:[]}
    if(p.hanging)p.launchVelocity=swings.get(player)?.velocity||[0,0,0]
    return {...p,trail:links.slice(0,5),links:links.map(v=>v.map(x=>Math.round(x*100)/100))}
  })
  for(const p of players.values())delete p.hedgehogBite
  const chunks=apples.map(a=>a.chunks.map(({blocks,bottom,start})=>({blocks,bottom,age:(now-start)/1000})))
  const growth=apples.slice(0,slots).map(a=>{
    const ripe=a.detached?a.detached+growTime:a.reset
    return ripe?Math.min(.999,Math.max(0,1-(ripe-now)/growTime)):null
  })
  const timers=apples.slice(0,slots).map(a=>{
    if(!a.fallAt||a.detached||a.reset)return null
    const left=Math.max(0,a.fallAt-now)
    return {deadline:a.fallAt,seconds:Math.ceil(left/1000),progress:left*fallRate(a.eaten)/fallDelay}
  })
  const releaseOffsets=apples.slice(0,slots).map(a=>a.releaseOffset)
  const msg=JSON.stringify({now,honey,pickedBeds:[...pickedBeds.keys()],thaw:weather.thaw,tracks,tableCars:tableFeed.read(players,now),rally:rally.tick(players,now),chess:chess.tick(players,now),releaseOffsets,timers,growth,hedgehogs,chunks,scraps:[...scraps.values()],players:snapshots,ages:apples.map(a=>a.detached?(Date.now()-a.detached)/1000:null),gone:apples.map(a=>[...a.gone])})
  for(const ws of wss.clients)if(ws.readyState===1&&ws.bufferedAmount<65536)ws.send(msg)
}
function saveWorld(){
  return {
    honey,
    apples:apples.map(a=>({...a,gone:[...a.gone]})),
    hedgehogs,scraps:[...scraps.values()].map(piece=>({...piece,links:falls.get(piece)?.floor||piece.links}))
  }
}
function restoreWorld(world){
  if(!world)return
  if(world.apples.length!==apples.length||world.hedgehogs.length!==hedgehogs.length)throw Error('Salvestatud maailm ei ühildu')
  honey=world.honey??0
  world.apples.forEach((a,i)=>{apples[i]={...a,gone:new Set(a.gone)}})
  world.hedgehogs.forEach((h,i)=>Object.assign(hedgehogs[i],h,{target:null}))
  for(const piece of world.scraps){
    scraps.set(piece.id,piece)
    nextScrap=Math.max(nextScrap,piece.id+1)
  }
}
async function start(){
  if(remote)restoreWorld(await remote.restore())
  else if(process.env.RENDER)console.warn('Upstash puudub. Renderi kohalikud salvestused võivad kaduda.')
  if(fs.existsSync(chessFile))chess.restore(JSON.parse(fs.readFileSync(chessFile,'utf8')))
  board=openBoard()
  server.listen(process.env.PORT||3000,()=>console.log('Port',server.address().port))
  let dirty=false
  const loop=setInterval(()=>{
    updateWeather()
    if(players.size)dirty=true
    tick()
  },90)
  const save=setInterval(worms.flush,5000)
  async function sync(){
    if(!remote)return
    const world=dirty?saveWorld():null
    dirty=false
    await remote.flush(world)
  }
  const timer=setInterval(()=>sync().catch(()=>console.error('Upstashi salvestus ebaõnnestus, proovin uuesti')),10000)
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{
    clearInterval(loop);clearInterval(save);clearInterval(timer)
    server.close()
    worms.flush()
    await sync()
    process.exit(0)
  })
}
if(require.main===module)start().catch(error=>{
  console.error('Mänguserveri käivitamine ebaõnnestus',error.message)
  process.exitCode=1
})
module.exports={saveWorld,restoreWorld,command,tick,recentTracks,players,leave,land,apples,scraps,dropLinks,updateFalls,hedgehogs,hunt,growApples}
