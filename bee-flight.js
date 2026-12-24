// Both sides simulate only steering. The server owns position, gates and records.
const BeeFlight=((world,beeCourse)=>{
  const {flightArea,nectarCapacity}=world
  const tickMs=90,maxSteps=34,windowMs=maxSteps*tickMs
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
    // Keep steep descents on target until the last wing length above the grass.
    const transition=vertical>0?8:45
    const glide=Math.max(0,1-Math.max(0,gap)/transition)*.65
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

  function stunt(p,kind){
    if(!p.bee||p.flower||p.comb||p.stunt||!['left','right','loop'].includes(kind))return
    const trick={kind,tick:0,total:kind==='loop'?24:14}
    if(kind==='loop'){
      const [x,y,z]=p.body.x
      const yaw=p.look?.[0]||0,[a,,b]=p.body.forward
      const c=Math.cos(yaw),s=Math.sin(yaw)
      const dx=a*c-b*s,dz=b*c+a*s
      const radius=Math.min((72-16*(p.nectar||0)/nectarCapacity)*(p.course ? .45 : 1),
        (y-flightArea.ceiling)/2)
      if(radius<20||[-radius,radius].some(d=>Math.hypot(x+d*dx-270,z+d*dz-425)>flightArea.radius))return
      Object.assign(trick,{origin:[x,y,z],yaw,dx,dz,radius})
    }
    delete p.bloom
    p.stunt=trick
  }
  function step(p,now){
    const from=p.body.x
    const trick=p.stunt
    if(trick)trick.tick++
    if(trick?.kind==='loop'){
      const {origin:[x,y,z],dx,dz,radius,tick,total}=trick
      const angle=2*Math.PI*tick/total
      const distance=radius*Math.sin(angle)
      const next=tick===total?trick.origin.slice():[x+dx*distance,y-radius*(1-Math.cos(angle)),z+dz*distance]
      p.airVelocity=next.map((v,i)=>v-from[i])
      p.body.x=next
    }else beeStep(p,now)
    if(trick&&trick.tick>=trick.total)delete p.stunt
    if(p.course)beeCourse.advance(p,from,now)
    p.beeTime=now
  }
  function apply(p,sample,now){
    const [f,r,yaw,pitch]=sample
    const length=Math.max(1000,Math.hypot(f,r))
    p.drive=[f/length,r/length]
    p.walk=f||r?now+tickMs:0
    p.look=[yaw,pitch]
    step(p,now)
  }
  function replay(p,samples,now){
    if(!p.bee||p.flower||p.comb||!Number.isFinite(p.beeTime)||!Array.isArray(samples))return
    const count=Math.min(maxSteps,Math.floor((now-p.beeTime)/tickMs))
    if(samples.length>count||!samples.every(s=>Array.isArray(s)&&s.length===4&&
      s.every(Number.isFinite)&&Math.abs(s[0])<=3000&&Math.abs(s[1])<=3000&&
      Math.abs(s[2])<=Math.PI+.001&&Math.abs(s[3])<=Math.PI/2+.001))return
    for(const sample of samples)apply(p,sample,p.beeTime+tickMs)
    p.walk=0
  }
  return {stunt,step,apply,replay,tickMs,maxSteps,windowMs}
})(typeof module!=='undefined'?require('./world'):World,typeof module!=='undefined'?require('./bee-course'):BeeCourse)
if(typeof module!=='undefined')module.exports=BeeFlight
