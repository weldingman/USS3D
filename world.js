const World=(()=>{
  // Branch joints in world coordinates, followed by their parent index.
  const nodes=[[0,545,0,-1],[-12,380,0,0],[12,228,0,1],[0,85,0,2]]
  for(let tier=1;tier<=3;tier++)for(const side of [-1,1]){
    const w=[0,342,295,190][tier], y=nodes[tier][1], z=side*30
    nodes.push([side*w*.48,y-18,z,tier],[side*w,y-61,z*2,nodes.length])
  }
  const grove=[[0,0,0],[0,0,850],[810,0,415]]
  const hiveBase=[190,290,730],hiveClearance=34
  const nectarCapacity=5
  const flightArea={radius:1450,turnWidth:260,ceiling:-640,climbZone:150,floor:289}
  const orchardRadius=1050
  function honeyMeter(game,now){
    const progress=Math.max(0,now-game.start)/(1800-game.hits*150)
    const position=1-Math.abs(1-progress%2)
    const center=[.62,.35,.72][game.hits],radius=.15-game.hits*.015
    return {position,center,radius,inside:Math.abs(position-center)<=radius}
  }
  function flowerGrowth(bed,i){
    return Math.max(0,Math.min(1,(weather.thaw-bed.birth-i*.018)/.20))
  }
  function meadow(){
    const flowerBeds=[]
    const hash=n=>{const x=Math.sin(87.71*n+2.3)*43758.54;return x-Math.floor(x)}
    const [hx,,hz]=hiveBase
    for(let i=0;i<620;i++){
      const x=270+(hash(i*7)-.5)*2100,z=425+(hash(i*7+1)-.5)*2100
      if(Math.hypot(x-270,z-425)>1030)continue
      if(grove.some(([a,,b])=>Math.hypot(x-a,z-b)<85))continue
      if([rallyIsland,noticeBoard,chessBoard].some(([a,,b])=>Math.hypot(x-a,z-b)<170))continue
      const channel=channelAt(x)
      if(channel&&Math.abs(z-channel.center)<channel.width+48)continue
      if(Math.abs(x-hx)<90&&Math.abs(z-hz)<70)continue
      flowerBeds.push({id:i,x,z,birth:.26+.46*hash(i*7+2),phase:hash(i*7+3)*6.28,
        color:['#fff9df','#ffbb42','#ff79a7','#b59aff','#f95452'][i%5]})
    }
    return flowerBeds
  }
  function canLandBee(p){
    if(!p?.bee||p.flower||p.comb)return false
    const [x,y,z]=p.body.x
    return y>=260&&Math.hypot(x-270,z-425)<=orchardRadius&&!riverAt(x,z)&&!grove.some(([a,,b])=>Math.hypot(x-a,z-b)<60)&&
      ![hiveBase,noticeBoard,chessBoard,rallyIsland].some(([a,,b])=>Math.abs(x-a)<65&&Math.abs(z-b)<45)
  }
  function atHive(p){
    if(!p?.body?.ground||p.apple>=0||p.flight||p.falling||p.bee)return false
    const [x,y,z]=p.body.x
    return y===290&&Math.abs(x-hiveBase[0])<=75&&z>=hiveBase[2]+25&&z<=hiveBase[2]+145
  }
  const noticeBoard=[270,290,1275]
  const rallyIsland=[270,290,-395]
  function nearRally(p){
    return !p?.bee&&!!p?.body?.ground&&p.apple<0&&!p.flight&&!p.falling&&
      Math.hypot(...p.body.x.map((v,i)=>v-rallyIsland[i]))<=116
  }
  const chessBoard=[-470,290,425]
  function nearChess(p){
    return !p?.bee&&!!p?.body?.ground&&p.apple<0&&!p.flight&&!p.falling&&
      Math.hypot(...p.body.x.map((v,i)=>v-chessBoard[i]))<=108
  }
  const hedge={radius:135,halfWidth:14}
  function nearBoard(p){
    if(p?.bee||!p?.body?.ground||p.apple>=0||p.flight||p.falling)return false
    const [x,y,z]=p.body.x
    return Math.hypot(x-noticeBoard[0],y-noticeBoard[1],z-noticeBoard[2])<=95
  }
  const ends=[5,7,9,11,13,15]
  const points=nodes.map(([x,y,z])=>[x+z*.18,y-z*.12])
  const cells=[]
  const key=(x,y,z)=>[x,y,z].join(',')
  for(let z=-2;z<=2;z++)for(let y=0;y<7;y++)for(let x=-3;x<=3;x++){
    if(x*x+(y-2.8)**2+1.65*z*z<=12.6 && !(x===0&&y===0))cells.push(key(x,y,z))
  }
  const core=['0,2,0','0,3,0','0,4,0']
  const anchors=['-1,0,0','1,0,0','0,1,0']
  // The same cross sections define the shoreline, current and map silhouette.
  // X decreases downstream, from the plunge pool to the western meadow edge.
  const weather={winter:true,coverMs:30000,thaw:0,snow:1}
  const riverSections=(()=>{
    const bends=[[1320,425,65],[1160,485,68],[980,660,81],[790,692,59],
      [580,566,73],[365,356,78],[210,352,56],[8,466,67],
      [-160,393,74],[-344,218,82],[-505,174,59],[-685,271,69],[-850,285,58]]
    const sections=[]
    for(let i=0;i<bends.length-1;i++){
      const a=bends[Math.max(0,i-1)],b=bends[i],c=bends[i+1],d=bends[Math.min(i+2,bends.length-1)]
      for(let j=0;j<8;j++){
        const t=j/8
        const [x,z,r]=b.map((v,k)=>v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*v-3*c[k]+d[k]-a[k]))))
        const n=sections.length
        sections.push([x,z,r+3*Math.sin(n*1.7)+2*Math.cos(n*.65)])
      }
    }
    sections.push(bends[bends.length-1])
    return sections
  })()

  // Interpolate the actual banks. Following the same fractional width keeps a
  // drifting swimmer in the channel even when a bend narrows.
  const iceEdge=riverSections[4][0]
  // The ice retreats downstream one river section at a time.
  weather.edge=iceEdge
  function setThaw(value){
    weather.thaw=Math.max(0,Math.min(1,value))
    weather.snow=Math.max(0,1-weather.thaw/.75)
    const melt=Math.max(0,Math.min(1,(weather.thaw-.18)/.62))
    weather.winter=melt<1
    weather.edge=riverSections[4+Math.floor((riverSections.length-5)*melt)][0]
  }
  function channelAt(x){
    let lo=0,hi=riverSections.length-1
    if(x>riverSections[lo][0]||x<riverSections[hi][0])return null
    while(hi-lo>1){
      const mid=(hi+lo)>>1
      if(riverSections[mid][0]>=x)lo=mid
      else hi=mid
    }
    const [a,b,r]=riverSections[lo],[c,d,s]=riverSections[hi]
    const t=(x-a)/(c-a),width=r+(s-r)*t
    return {center:b+(d-b)*t,width,slope:(d-b)/(c-a),widen:(s-r)/(c-a)}
  }
  function riverAt(x,z){
    const channel=channelAt(x)
    if(!channel)return null
    const {center,width}=channel
    const f=(z-center)/width
    if(Math.abs(f)>=1)return null
    const slope=channel.slope+channel.widen*f
    const speed=(1.03-.65*f*f)*Math.min(1,Math.max(0,(x+760)/75))
    const dx=-speed/Math.hypot(1,slope)
    return {open:!weather.winter||x>=weather.edge,dx,dz:dx*slope,depth:Math.min(49,(1-Math.abs(f))*width*2)}
  }
  const bridges=[{x:0,z:464},{x:890,z:690}]
  const bridgeWidth=32,bridgeLength=136
  function bridgeHeight(offset){
    const t=Math.min(1,Math.abs(offset)/bridgeLength)
    return 42*(1-t**4)
  }
  function bridgeAt(x,z){
    return bridges.find(b=>Math.abs(x-b.x)<=bridgeWidth&&Math.abs(z-b.z)<bridgeLength)
  }
  // Sweep a 32-unit clearance around each river segment, including the snout.
  function bankLimits(x){
    let north=Infinity,south=-Infinity
    for(let i=1;i<riverSections.length;i++){
      const [a,b,r]=riverSections[i-1],[c,d,s]=riverSections[i]
      if(x-32>a||x+32<c)continue
      for(const u of [Math.min(a,x+32),Math.max(c,x-32)]){
        const t=(u-a)/(c-a),z=b+(d-b)*t,w=r+(s-r)*t+32
        north=Math.min(north,z-w)
        south=Math.max(south,z+w)
      }
    }
    return [north,south]
  }
  const groundY=255
  const flightTime=i=>Math.sqrt(2*(groundY-fruitCenter(i)[1])/535)
  const landingTime=i=>flightTime(i)*1.36+.45
  const shape=new Set(cells)
  const dirs=[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0],[0,0,-1],[0,0,1]]
  function route(from,to){
    const chain=i=>i<0?[]:[i,...chain(nodes[i][3])]
    const a=chain(from),b=chain(to)
    const common=a.find(i=>b.includes(i))
    return [...a.slice(0,a.indexOf(common)+1),...b.slice(0,b.indexOf(common)).reverse()].slice(1)
  }
const joints=nodes.map(([x,y,z],i)=>{
  if(i<4)return [x,y-262,[0,8,-12,4][i]]
  const limb=Math.floor((i-4)/2)
  const angle=[.36,-.49,-.93,.84,.68,-.72][limb]
  return [x*Math.cos(angle),y-262,Math.abs(x)*Math.sin(angle)]
})
  const radii=i=>i<4?[[36,25],[25,17],[17,9]][i-1]:ends.includes(i)?[12,6]:[17,12]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const sub=(a,b)=>a.map((x,i)=>x-b[i])
  const plus=(a,b,t)=>a.map((x,i)=>x+b[i]*t)
  const unit=a=>a.map(x=>x/(Math.hypot(...a)||1))
  const tangent=(a,n)=>unit(plus(a,n,-dot(a,n)))
  const limbs=joints.slice(1).map((b,j)=>{
    const i=j+1,a=joints[nodes[i][3]],d=sub(b,a)
    const [r,s]=radii(i)
    return {i,a,d,r,dr:s-r,len:dot(d,d)}
  })
  // Smooth union of tapered limbs. Project each short stride onto the bark.
  function bark(x){
    let distance=Infinity,normal,limb,along,nearest=Infinity
    for(const l of limbs){
      const offset=sub(x,l.a)
      const t=Math.max(0,Math.min(1,dot(offset,l.d)/l.len))
      const radial=plus(offset,l.d,-t)
      const d=Math.hypot(...radial)-l.r-l.dr*t
      if(d<nearest){nearest=d;limb=l.i;along=t}
      if(d>=distance+6)continue
      const n=plus(unit(radial),l.d,t>0&&t<1?-l.dr/l.len:0)
      const h=Math.min(1,.5+.5*(distance-d)/6)
      normal=h===1?n:plus(normal,sub(n,normal),h)
      distance=h===1?d:distance+(d-distance)*h-6*h*(1-h)
    }
    return {distance,n:unit(normal),limb,along}
  }
  function attach(x,forward){
    let hit=bark(x)
    for(let k=0;k<8&&Math.abs(hit.distance)>.001;k++){
      x=plus(x,hit.n,-hit.distance)
      hit=bark(x)
    }
    const {n,limb,along}=hit
    if(Math.abs(dot(n,forward))>.998)forward=Math.abs(n[1])<.9?[0,-1,0]:[1,0,0]
    return {x,n,forward:tangent(forward,n),limb,along}
  }
  // Continuous rounded hull just outside the voxel skin.
  const fruitCenter=i=>plus(joints[ends[i%ends.length]],[0,1,0],65)
  const axes=[40,40,32]
  function onPeel(i,x,forward){
    const center=fruitCenter(i)
    const offset=sub(x,center)
    const scale=Math.hypot(...offset.map((v,k)=>v/axes[k]))
    const n=unit(offset.map((v,k)=>v/(axes[k]*axes[k])))
    if(Math.abs(dot(n,forward))>.998)forward=Math.abs(n[1])<.9?[0,-1,0]:[1,0,0]
    return {x:plus(center,offset,1/scale),n,forward:tangent(forward,n),peel:i}
  }
  const blocks=cells.map(k=>({k,pos:k.split(',').map(Number)}))
  // Return the first uneaten cube intersected by the sight line.
  function pickBlock(i,eye,dir,gone){
    const origin=sub(eye,fruitCenter(i))
    let best=Infinity,hit=null
    for(const {k,pos} of blocks){
      if(gone.has(k))continue
      let lo=0,hi=Infinity
      for(let j=0;j<3;j++){
        const d=dir[j]||1e-12
        const c=pos[j]*10-(j===1?28:0)-origin[j]
        const a=(c-5)/d,b=(c+5)/d
        lo=Math.max(lo,Math.min(a,b))
        hi=Math.min(hi,Math.max(a,b))
      }
      if(hi>=lo&&lo<best){best=lo;hit=k}
    }
    return hit
  }
  function crawl(body,f,r){
    const {x,n,forward}=body
    const [a,b,c]=forward,[u,v,w]=n
    const right=[v*c-w*b,w*a-u*c,u*b-v*a]
    const dest=plus(plus(x,forward,f),right,r)
    const next=body.peel===undefined?attach(dest,forward):onPeel(body.peel,dest,forward)
    // Parallel transport keeps the view upright relative to the local surface.
    next.forward=unit(plus(forward,plus(n,next.n,1),-dot(forward,next.n)/(1+dot(n,next.n))))
    return next
  }
  const bottomFirst=blocks.slice().sort((a,b)=>b.pos[1]-a.pos[1])
  function bottomLayer(gone){
    return bottomFirst.find(block=>!gone.has(block.k))?.pos[1]??6
  }
  function fruitRock(i,time,deadline){
    if(!deadline)return [0,0,0]
    const remaining=Math.max(0,(deadline-time)/1000)
    const amplitude=.035+.49/(1+remaining/14)
    const phase=time*.0036+i*2.4
    const angle=Math.sin(phase)*amplitude,reach=38*Math.sin(angle)
    return [reach*Math.cos(i*1.7),38*(Math.cos(angle)-1),reach*Math.sin(i*1.7)]
  }
  function launchPoint(source,point,shift=[0,0,0]){
    const origin=grove[Math.floor(source/ends.length)],center=fruitCenter(source)
    return point.map((v,k)=>origin[k]+center[k]+shift[k]+v*10-(k===1?28:0))
  }
  // Both the preview and live flight advance in the same 10 ms increments.
  function flightStep(x,velocity,source,available,rockAt){
    for(let k=0;k<3;k++)x[k]+=velocity[k]*.01
    x[1]+=.5*535*.01*.01
    velocity[1]+=535*.01
    for(let i=0;i<grove.length*ends.length;i++){
      if(i===source||!available(i))continue
      const origin=grove[Math.floor(i/ends.length)],center=fruitCenter(i)
      const movement=rockAt?.(i)
      const offset=x.map((v,k)=>v-origin[k]-center[k]-(movement?.[k]||0))
      if(Math.hypot(...offset.map((v,k)=>v/axes[k]))<=1)return {apple:i,offset}
    }
    // Test the same tapered branches and trunk used for climbing.
    for(const [tree,origin] of grove.entries()){
      const local=sub(x,origin)
      if(local[1]<-210||Math.abs(local[0])>365||Math.abs(local[2])>330)continue
      const hit=bark(local)
      if(hit.distance<=5)return {tree,limb:hit.limb,local}
    }
    if(x[1]>=290){x[1]=290;return {apple:-1}}
  }
  const chamber=[
    '###############',
    '#*....#C#....*#',
    '#.###.#.#.###.#',
    '#.............#',
    '###.###.###.###',
    '#...#.....#...#',
    '#.###.###.###.#',
    '#......*......#',
    '#.###.###.###.#',
    '#.....#.#.....#',
    '###.#.....#.###',
    '#...###.###...#',
    '#######E#######'
  ]
  const fireChamber=[
    '###############',
    '#*....#C#....*#',
    '#.###.#~#.###.#',
    '#.....#.#.....#',
    '###~###.###~###',
    '#.............#',
    '#.###.###.###.#',
    '#*#...~*~...#*#',
    '#.#.#######.#.#',
    '#.............#',
    '###~###.###~###',
    '#.....#.#.....#',
    '#######E#######'
  ]
  const stormChamber=[
    '###############',
    '#*..#..C..#..*#',
    '#.#~###~###~#.#',
    '#.............#',
    '#.###~###~###.#',
    '#..*..#.#..*..#',
    '#.###.#.#.###.#',
    '#.~...~*~...~.#',
    '#.###~###~###.#',
    '#.............#',
    '#~###.#~#.###~#',
    '#*..#.....#..*#',
    '#######E#######'
  ]
  const shadowChamber=[
    '###############',
    '#*....#C#....*#',
    '###~#~#~#~#~###',
    '#......*......#',
    '#~###~###~###~#',
    '#..*..#.#..*..#',
    '#.#..~#.#~..#.#',
    '#*...~~~.....*#',
    '#.#~###~###~#.#',
    '#.............#',
    '###~#~###~#~###',
    '#..*#.....#*..#',
    '#######E#######'
  ]
  const mirrorChamber=[
    '###############',
    '#*....#C#....*#',
    '#.#~#.#~#.#~#.#',
    '#....*...*....#',
    '#~###~#.#~###~#',
    '#..*..#.#..*..#',
    '#.#~#.#~#.#~#.#',
    '#..~.......~..#',
    '#~#.#~###~#.#~#',
    '#*...........*#',
    '#.#~#~###~#~#.#',
    '#..*#.....#*..#',
    '#######E#######'
  ]
  const falls=[1396,290,425]
  function atCaveDoor(p){
    if(p?.bee||p?.apple!==-1||!p.body?.ground||p.flight||p.falling)return false
    const [x,,z]=p.body.x
    return x>=falls[0]-104&&Math.abs(z-falls[2]-159)<29
  }
  function caveLevel(player){
    return player?.emerald?4:player?.sapphire?3:player?.ruby?2:player?.crowned?1:0
  }
  function newCave(player){
    const level=caveLevel(player)
    const map=[chamber,fireChamber,stormChamber,shadowChamber,mirrorChamber][level]
    const hard=level===1,storm=level===2,shadow=level===3,mirror=level===4
    return {x:7,z:11,gems:new Set(),map,hard,storm,shadow,mirror,required:map.join('').split('*').length-1,won:false}
  }
  function moveCave(run,dx,dz){
    const x=run.x+dx,z=run.z+dz,tile=run.map[z]?.[x]
    if(!tile||tile==='#'||tile==='C'&&run.gems.size<run.required)return
    run.x=x
    run.z=z
    if(tile==='C')run.won=true
    if(tile==='*')run.gems.add(x+','+z)
    return tile
  }
  return {flightArea,orchardRadius,canLandBee,honeyMeter,meadow,flowerGrowth,nectarCapacity,hiveBase,hiveClearance,atHive,chamber,falls,atCaveDoor,caveLevel,newCave,moveCave,setThaw,iceEdge,channelAt,weather,bridges,bridgeWidth,bridgeLength,bridgeHeight,bridgeAt,bankLimits,riverAt,riverSections,bottomLayer,fruitRock,launchPoint,flightStep,grove,rallyIsland,nearRally,chessBoard,nearChess,nearBoard,hedge,noticeBoard,anchors,core,groundY,flightTime,landingTime,fruitCenter,onPeel,pickBlock,joints,radii,attach,crawl,bark,nodes,ends,points,cells,key,shape,dirs,route}
})()
if(typeof module!=='undefined')module.exports=World
