const World=(()=>{
  // Branch joints in world coordinates, followed by their parent index.
  const nodes=[[0,545,0,-1],[-12,380,0,0],[12,228,0,1],[0,85,0,2]]
  for(let tier=1;tier<=3;tier++)for(const side of [-1,1]){
    const w=[0,342,295,190][tier], y=nodes[tier][1], z=side*30
    nodes.push([side*w*.48,y-18,z,tier],[side*w,y-61,z*2,nodes.length])
  }
  const grove=[[0,0,0],[0,0,850],[810,0,415]]
  const noticeBoard=[270,290,1275]
  const rallyIsland=[270,290,-395]
  function nearRally(p){
    return !!p?.body?.ground&&p.apple<0&&!p.flight&&!p.falling&&
      Math.hypot(...p.body.x.map((v,i)=>v-rallyIsland[i]))<=116
  }
  const chessBoard=[-470,290,425]
  function nearChess(p){
    return !!p?.body?.ground&&p.apple<0&&!p.flight&&!p.falling&&
      Math.hypot(...p.body.x.map((v,i)=>v-chessBoard[i]))<=108
  }
  const hedge={radius:135,halfWidth:14}
  function nearBoard(p){
    if(!p?.body?.ground||p.apple>=0||p.flight||p.falling)return false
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
  return {bottomLayer,fruitRock,launchPoint,flightStep,grove,rallyIsland,nearRally,chessBoard,nearChess,nearBoard,hedge,noticeBoard,anchors,core,groundY,flightTime,landingTime,fruitCenter,onPeel,pickBlock,joints,radii,attach,crawl,bark,nodes,ends,points,cells,key,shape,dirs,route}
})()
if(typeof module!=='undefined')module.exports=World
