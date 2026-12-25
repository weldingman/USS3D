// The browser draws the same ordered gates that the server scores.
const BeeCourse=((world,rally)=>{
  const {grove,joints,bridges,rallyIsland,chessBoard,noticeBoard,falls}=world
  const hiveTree=0,hiveNode=6
  const start=joints[hiveNode].map((v,i)=>grove[hiveTree][i]+v+.32*(joints[hiveNode+1][i]-v)+[0,33,22][i])
  const gates=[]
  function gate(label,point,r=52,vertical=r){
    gates.push({point,label,r,vertical})
  }
  function bridge(index){
    // Cross midway between the supports, below the four-unit-thick deck.
    const {x,z}=bridges[index],lane=z+34
    const y=290-(world.bridgeHeight(34)-4)/2
    gate('Silla lähenemine',[x+145,y-4,lane],41,21)
    gate('Silla alt läbi',[x,y,lane],26,16)
    gate('Jõe kohal',[x-115,y-4,lane],37,21)
  }
  function orbit(tree,angle,direction,heights,radius){
    const [x,,z]=grove[tree]
    heights.forEach((y,i)=>{
      const a=angle+direction*i*Math.PI/4
      gate('Puu '+(tree+1),[x+radius*Math.cos(a),y,z+radius*Math.sin(a)])
    })
  }
  gate('Stardikaar',[330,85,62])
  gate('Laskumine',[295,150,290])
  bridge(0)
  gate('Malelaud',[chessBoard[0]+145,181,chessBoard[2]+85])
  gate('Malelaud',[chessBoard[0]-12,160,chessBoard[2]+64],45)
  gate('Lääneserv',[-605,75,260])
  gate('Lääneserv',[-525,-45,-10])
  gate('Üle puulatvade',[-351,-215,-260])
  gate('Põhjakaar',[-183,-285,-485])
  gate('Põhjakaar',[-40,-238,-640])
  // One complete lap of the tabletop course, including the closing segment.
  const rallyLine=rally.path.map(([x,z])=>[rallyIsland[0]+(x-500)*.76,-175,rallyIsland[2]+(z-300)*.76])
  const lapStart=gates.length
  for(let i=0;i<=20;i++){
    const index=Math.round((.75+i/20)*rallyLine.length)%rallyLine.length
    gate('Õunaralli',rallyLine[index],32)
  }
  const lapEnd=gates.length-1
  gate('Laskumine',[-175,-120,-305])
  orbit(0,Math.PI*1.25,-1,[-45,42,115,148,142,65,-20,-98,-160],205)
  gate('Üle võra',[20,-365,-190])
  gate('Üle võra',[378,-305,-126])
  gate('Idakaar',[705,-170,25])
  orbit(2,-Math.PI/2,1,[-65,35,110,156,135,68,-12,-95,-155],203)
  gate('Kose poole',[1100,-40,130])
  gate('Kosk',[falls[0]-156,66,falls[2]-95])
  gate('Kosk',[falls[0]-156,152,falls[2]+101])
  gate('Jõekäär',[1160,210,698])
  bridge(1)
  gate('Lõunakaar',[680,166,952])
  gate('Lõunakaar',[551,76,1185])
  gate('Teadetahvel',[noticeBoard[0],95,noticeBoard[2]-55])
  orbit(1,Math.PI/2,1,[133,110,42,-26,-108,-170,-98,20,65],210)
  gate('Tagasitee',[-245,-65,950])
  gate('Tagasitee',[-250,-160,660])
  gate('Tagasitee',[0,-120,540])
  gate('Tagasitee',[435,-38,677])
  gate('Tagasitee',[443,5,362])
  gate('Finišisirge',[300,70,126])
  gate('Finiš',start,44)
  const sub=(a,b)=>a.map((v,i)=>v-b[i])
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0)
  const unit=v=>v.map(n=>n/Math.hypot(...v))
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
  gates.forEach((g,i)=>{
    const before=gates[i-1]?.point||start,after=gates[i+1]?.point||g.point
    const direction=sub(after,before)
    // Keep the entire bridge ring in a vertical plane across the channel.
    g.normal=g.vertical!==g.r?[-1,0,0]:unit(direction)
    g.side=unit(cross([0,1,0],g.normal))
    g.down=cross(g.normal,g.side)
  })
  function crossed(g,from,to){
    const a=sub(from,g.point),b=sub(to,g.point)
    const d=dot(a,g.normal),e=dot(b,g.normal)
    if(d*e>0||d===e)return false
    const t=d/(d-e)
    const hit=a.map((v,i)=>v+(b[i]-v)*t)
    return (dot(hit,g.side)/g.r)**2+(dot(hit,g.down)/g.vertical)**2<=1
  }
  function near(p){
    return !!p?.bee&&!p.flower&&!p.comb&&Math.hypot(...sub(p.body.x,start))<=100
  }
  function command(p,s,now){
    if(s==='course:quit'){delete p.course;return}
    if(s!=='course:start'||p.course||!near(p))return
    p.walk=0
    delete p.airVelocity
    delete p.bloom
    delete p.courseResult
    p.course={index:0,start:now,splits:[],frames:[[0,...p.body.x]]}
  }
  function advance(p,from,now){
    const run=p.course
    if(run?.frames){
      const frames=run.frames,t=now-run.start
      if(t>frames.at(-1)[0]){
        // Bound memory even if a pilot leaves the race running for hours.
        if(frames.length>=4096)run.frames=frames.filter((_,i)=>i%2===0)
        run.frames.push([t,...p.body.x.map(v=>Math.round(v*10)/10)])
      }
    }
    if(!run||!crossed(gates[run.index],from,p.body.x))return
    const time=now-run.start
    if(run.splits)run.splits[run.index]=time
    if(++run.index<gates.length)return
    p.courseBest=Math.min(p.courseBest??Infinity,time)
    p.courseResult={time,until:now+10000}
    delete p.course
    if(run.frames?.length>1)BeeCourse.onFinish?.({name:p.name||'Uss '+(p.id+1),time,splits:run.splits,frames:run.frames})
  }
  // Older recordings only contain coordinates. Recover crossings in gate order.
  function recoverSplits(frames){
    const splits=[]
    for(let i=1;i<frames.length&&splits.length<gates.length;i++){
      if(crossed(gates[splits.length],frames[i-1].slice(1),frames[i].slice(1)))splits.push(frames[i][0])
    }
    return splits
  }
  function gap(flight,run,now){
    if(!run?.splits)return null
    const elapsed=now-run.start
    for(let i=Math.min(run.index,flight.splits.length)-1;i>=0;i--){
      const ghost=flight.splits[i],pilot=run.splits[i]
      if(Number.isFinite(ghost)&&Number.isFinite(pilot)&&ghost<=elapsed&&pilot<=elapsed)
        return {gate:i+1,lead:pilot-ghost}
    }
    return null
  }
  function rank(rows,flight){
    return [...rows,flight].sort((a,b)=>a.time-b.time).slice(0,3)
  }
  function pose({frames,time},now,run){
    const elapsed=run?Math.max(0,now-run.start):now
    if(run&&elapsed>=time)return null
    const t=elapsed%time
    let lo=0,hi=frames.length-1
    while(hi-lo>1){
      const mid=(lo+hi)>>1
      if(frames[mid][0]<=t)lo=mid
      else hi=mid
    }
    const a=frames[lo],b=frames[hi],f=(t-a[0])/(b[0]-a[0])
    const [x,y,z]=sub(b,a).slice(1)
    return {point:a.slice(1).map((v,i)=>v+(b[i+1]-v)*f),
      yaw:Math.atan2(z,x),tilt:Math.atan2(y,Math.hypot(x,z))}
  }
  function trail(flight,now,run){
    const elapsed=run?now-run.start:now%flight.time
    const life=1620,points=[]
    // Sample only this lap. After the finish the remaining ribbon fades in place.
    for(let t=Math.min(elapsed,flight.time);t>=0&&elapsed-t<life;t=Math.max(0,t-90)){
      const point=t===flight.time?flight.frames.at(-1).slice(1):pose(flight,t).point
      points.push({point,strength:1-(elapsed-t)/life})
      if(!t)break
    }
    return points
  }
  return {trail,recoverSplits,gap,rank,pose,start,hiveNode,hiveTree,gates,lapStart,lapEnd,rallyLine,near,crossed,command,advance}
})(typeof module!=='undefined'?require('./world'):World,typeof module!=='undefined'?require('./rally'):Rally)
if(typeof module!=='undefined')module.exports=BeeCourse
