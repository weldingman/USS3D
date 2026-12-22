// The same closed centreline drives the tabletop model, race graphics and physics.
const Rally=(()=>{
  const knots=[[480,508],[724,508],[894,450],[910,320],[790,252],[748,122],[620,91],[523,166],[423,195],[309,109],[166,101],[86,206],[126,322],[252,354],[303,463]]
  const path=[]
  for(let i=0;i<knots.length;i++){
    const [a,b,c,d]=[-1,0,1,2].map(n=>knots[(i+n+knots.length)%knots.length])
    for(let j=0;j<20;j++){
      const t=j/20
      path.push(b.map((v,k)=>v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*v-3*c[k]+d[k]-a[k])))))
    }
  }
  const size=path.length,laps=3
  const point=i=>path[(i%size+size)%size]
  const angle=i=>Math.atan2(point(i+1)[1]-point(i-1)[1],point(i+1)[0]-point(i-1)[0])
  // Both bends turn left. Positive offsets lie outside the centreline.
  const chargeZones=[[40,60],[200,220]],chargeEdge=9,boostMs=1500
  const defaults={turn:100,top:100,accel:100,drive:'awd',frontGrip:100,rearGrip:100,body:'rally',paint:null}
  function tuning(value){
    const settings={...defaults}
    for(const k of ['turn','top','accel']){
      if(Number.isInteger(value?.[k]))settings[k]=Math.max(75,Math.min(125,value[k]))
    }
    for(const k of ['frontGrip','rearGrip']){
      const grip=value?.[k]??value?.grip
      if(Number.isInteger(grip))settings[k]=Math.max(50,Math.min(125,grip))
    }
    if(['awd','fwd','rwd'].includes(value?.drive))settings.drive=value.drive
    if(['rally','coupe','pickup','formula'].includes(value?.body))settings.body=value.body
    if(typeof value?.paint==='string'&&/^#[a-f0-9]{6}$/i.test(value.paint))settings.paint=value.paint
    return settings
  }
  function place(car,i,offset=0){
    const [x,y]=point(i),a=angle(i)
    Object.assign(car,{x:x-offset*Math.sin(a),y:y+offset*Math.cos(a),a,speed:0,slip:0,index:i})
  }
  function advance(car,dt,now){
    const bot=car.id<0
    let {gas,steer}=car
    if(bot){
      const [x,y]=point(car.index+5)
      const error=Math.atan2(y-car.y,x-car.x)-car.a
      steer=Math.max(-1,Math.min(1,Math.sin(error)*4))
      gas=car.speed<(car.id===-1?191:166)-Math.abs(steer)*45?1:0
    }
    const boost=now<car.boostUntil
    const {turn,top,accel,drive}=car.setup
    const front=car.setup.frontGrip/100,rear=car.setup.rearGrip/100
    const pace=Math.min(1,Math.abs(car.speed)/220)
    const load=pace*Math.max(0,gas)
    // Front drive pushes wide under power. Rear drive allows a controlled slide.
    const response=drive==='fwd'?1-.24*load:drive==='rwd'?1+.19*load:1
    const yaw=steer*3.45*turn/100*response*(1+(front-1)*pace)*Math.min(1,.25+Math.abs(car.speed)/85)
    car.a+=yaw*dt*(car.speed<0?-1:1)
    const slide=-steer*((drive==='rwd' ? .33*load/rear : 0)+Math.max(0,1-rear)*pace*1.6)
    car.slip+=(slide-car.slip)*Math.min(1,dt*7*rear)
    const traction=drive==='awd'?1:drive==='fwd' ? .94 : .9
    const power=boost&&gas>=0?1:gas
    const throttle=power*car.speed<0?450*(.6*front+.4*rear):260*accel/100*traction
    const limit=252*top/100
    const drag=power?throttle/(limit*1.03):1.9
    car.speed+=(power*throttle+(boost&&gas>=0?235:0)-car.speed*drag)*dt
    car.speed=Math.max(-95,Math.min(limit*(boost?1.4:1),car.speed))
    car.x+=Math.cos(car.a+car.slip)*car.speed*dt
    car.y+=Math.sin(car.a+car.slip)*car.speed*dt
    let distance=Infinity,next=car.index
    for(let i=car.index-6;i<=car.index+6;i++){
      const [x,y]=point(i),d=(car.x-x)**2+(car.y-y)**2
      if(d<distance){distance=d;next=i}
    }
    // Only new forward progress charges the battery, never waiting or reversing.
    for(let i=car.furthest+1;i<=next;i++){
      const n=i%size
      for(const [from,to] of chargeZones){
        if(n<=from||n>to)continue
        const [x,y]=point(n),a=angle(n)
        const offset=(car.y-y)*Math.cos(a)-(car.x-x)*Math.sin(a)
        if(offset>=chargeEdge)car.charge=Math.min(100,car.charge+100/(to-from))
      }
    }
    car.furthest=Math.max(car.furthest,next)
    car.index=next
    if(distance>39**2){
      const [x,y]=point(next),scale=39/Math.sqrt(distance)
      car.x=x+(car.x-x)*scale
      car.y=y+(car.y-y)*scale
      car.speed*=.91
    }
  }
  function pose(car,ms){
    return [ms,Math.round(car.x*10)/10,Math.round(car.y*10)/10,Math.round(car.a*1000)/1000]
  }
  function ghostPose(frames,ms){
    let lo=0,hi=frames.length-1
    if(ms<0||ms>frames[hi][0])return null
    while(hi-lo>1){
      const mid=(lo+hi)>>1
      if(frames[mid][0]<=ms)lo=mid
      else hi=mid
    }
    const [t,x,y,a]=frames[lo],[end,u,v,b]=frames[hi]
    const f=(ms-t)/(end-t)
    return {x:x+(u-x)*f,y:y+(v-y)*f,a:a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*f}
  }
  function applyInput(car,action,now,start){
    if(action==='boost'&&start&&now>=start&&car.charge>=100&&now>=car.boostUntil){
      car.charge=0
      car.boostUntil=now+boostMs
      car.speed=Math.max(0,car.speed)+65
    }
    if(action==='reset'&&start&&now>=start)place(car,car.index)
    if(action.startsWith('drive:')){
      ;[car.gas,car.steer]=action.slice(6).split(',').map(Number)
      car.until=now+450
    }
  }
  function step(car,ms,now){
    if(car.until<now)car.gas=car.steer=0
    advance(car,ms/1000,now)
  }
  // Both ends run the same fixed steps. Only the local clock advances the
  // driver's car. The server replays the ordered controls for everyone else.
  function replay(car,start,elapsed,action,record){
    while(car.elapsed<elapsed&&!car.finish){
      car.elapsed+=5
      step(car,5,start+car.elapsed)
      if(record)record(car,start+car.elapsed)
      if(car.index>=size*laps){car.finish=car.elapsed;car.speed=0}
    }
    if(action&&!car.finish)applyInput(car,action,start+car.elapsed,start)
  }
  function localDriver(start,send){
    let car,origin,last=-Infinity
    function sync(grid,stamp,time){
      if(car)return
      car={...grid,elapsed:0}
      origin=time+start-stamp
    }
    function run(time,action=''){
      if(car.finish)return
      if(time<origin&&action&&!action.startsWith('drive:'))return
      const elapsed=Math.max(0,Math.min(180000,Math.floor((time-origin)/5)*5))
      replay(car,start,elapsed,action)
      if(action||car.finish||car.elapsed-last>=80){
        send('run:'+start+':'+car.elapsed+':'+action)
        last=car.elapsed
      }
    }
    function sample(time){
      run(time)
      return {...car}
    }
    return {start,sync,sample,input:(action,time)=>run(time,action),now:time=>start+time-origin}
  }
  function race(near,practice=false){
    let cars=[],mode='',start=0,clock=0,ended=0
    let lap=null,frames=[],interval=45
    const drivers=new Map(),settings=new WeakMap()
    function clear(){
      cars=[];drivers.clear();mode='';start=clock=ended=0
    }
    function add(id,name,setup=defaults){
      const car={id,name,setup,gas:0,steer:0,finish:0,charge:100,boostUntil:0,furthest:0}
      place(car,-Math.floor(cars.length/2)*4,cars.length%2?17:-17)
      cars.push(car)
      return car
    }
    function remove(p){
      const car=drivers.get(p)
      if(!car)return
      drivers.delete(p)
      if(!car.finish&&!ended)cars=cars.filter(c=>c!==car)
      if(!drivers.size)clear()
      else if(!start)cars.forEach((c,i)=>place(c,-Math.floor(i/2)*4,i%2?17:-17))
    }
    function command(p,action,now=Date.now()){
      if(action==='leave'){remove(p);return}
      if(!near(p))return
      if(ended&&['time','bots','multi'].includes(action))clear()
      const car=drivers.get(p)
      if(action.startsWith('tune:')){
        if(start&&!ended&&!practice)return
        const [turn,top,accel,drive,front,body,paint,rear]=action.slice(5).split(',')
        const setup=tuning({turn:Number(turn),top:Number(top),accel:Number(accel),drive,frontGrip:Number(front),rearGrip:Number(rear??front),body,paint})
        settings.set(p,setup)
        if(car&&!ended)car.setup=setup
        return
      }
      if(!car){
        if(practice&&action==='test'&&!mode){
          mode='test'
          lap={number:1,start:now,previous:0,setup:null}
          start=now
          drivers.set(p,add(p.id,p.name,settings.get(p)))
          frames=[pose(drivers.get(p),0)]
          return
        }
        if(!['time','bots','multi'].includes(action)||cars.length>=8||
           mode&&(mode!=='multi'||action!=='multi'||start))return
        mode=action
        p.walk=0
        drivers.set(p,add(p.id,p.name,settings.get(p)))
        if(mode==='bots'){add(-1,'Välk');add(-2,'Turbo')}
        if(mode!=='multi')start=now+3000
        return
      }
      if(action==='start'&&mode==='multi'&&!start&&drivers.size>=2){start=now+3000;return}
      const run=/^run:(\d{1,15}):(\d{1,6}):(boost|reset|drive:-?[01],-?[01]|)$/.exec(action)
      if(run){
        const elapsed=Number(run[2])
        if(!start||Number(run[1])!==start||ended||car.finish||!['time','multi'].includes(mode)||
          elapsed%5||elapsed>180000||elapsed>Math.max(0,now-start)||elapsed<(car.elapsed??0))return
        if(now<start&&run[3]&&!run[3].startsWith('drive:'))return
        car.elapsed??=0
        replay(car,start,elapsed,run[3])
        return
      }
      if(car.elapsed!==undefined)return
      // Clients still running the previous bundle send numbered inputs.
      const legacy=/^input:([1-9]\d{0,8}):(.+)$/.exec(action)
      if(legacy){
        if(!start||!['time','multi'].includes(mode)||Number(legacy[1])<=(car.seq||0))return
        action=legacy[2]
      }
      if(!/^(?:boost|reset|drive:-?[01],-?[01])$/.test(action))return
      if(legacy||(mode==='bots'&&action.startsWith('drive:')))simulate(now)
      if(car.finish||ended)return
      if(legacy){car.seq=Number(legacy[1]);car.applied=now}
      applyInput(car,action,now,start)
    }
    function simulate(now){
      if(start&&!ended&&now>=start){
        clock=Math.max(clock,start,now-300)
        while(clock<now){
          const ms=Math.min(15,now-clock)
          clock+=ms
          for(const car of cars){
            if(car.finish||car.elapsed!==undefined)continue
            step(car,ms,clock)
            if(lap){
              const elapsed=clock-lap.start
              if(car.furthest>=lap.number*size){
                frames.push(pose(car,elapsed))
                lap={number:lap.number+1,start:clock,previous:elapsed,setup:car.setup,frames}
                frames=[pose(car,0)]
                interval=45
              }else if(elapsed-frames[frames.length-1][0]>=interval){
                frames.push(pose(car,elapsed))
                // Bound storage even when the driver parks during a long session.
                if(frames.length>=4096){
                  frames=frames.filter((_,i)=>i%2===0)
                  interval*=2
                }
              }
            }
            if(!practice&&car.index>=size*laps){car.finish=clock-start;car.speed=0}
          }
          for(let i=0;i<cars.length;i++)for(let j=0;j<i;j++){
            const a=cars[i],b=cars[j]
            if(a.finish||b.finish||a.elapsed!==undefined||b.elapsed!==undefined)continue
            const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)
            if(d>=19||!d)continue
            const push=(19-d)/2/d
            a.x+=dx*push;a.y+=dy*push;b.x-=dx*push;b.y-=dy*push
          }
        }
        if(!practice&&(cars.every(c=>c.finish)||now-start>=180000||cars.some(c=>c.finish&&now-start-c.finish>30000)))ended=now
      }
    }
    function tick(players,now){
      for(const p of drivers.keys())if(players.get(p.id)!==p||!near(p))remove(p)
      if(ended&&now-ended>20000)clear()
      simulate(now)
      return {mode,start,ended,...(practice?{lap}:{}),cars:cars.map(({id,name,x,y,a,index,finish,charge,boostUntil,setup,speed,slip,gas,steer,until,furthest,seq,applied})=>
        ({id,name,x,y,a,index,finish,charge,boostUntil,body:setup.body,paint:setup.paint,speed:Math.round(speed),
          ...(start&&(mode==='time'||mode==='multi')?{setup,speed,slip,gas,steer,until,furthest,seq,applied}:{})}))}
    }
    return {tick,command}
  }
  // The spectator feed carries only visual poses. No controls or race results.
  function tableFrame(cars){
    const poses=cars.map(({x,y,a})=>[Math.round(x*10),Math.round(y*10),Math.round(Math.atan2(Math.sin(a),Math.cos(a))*1000)])
    return JSON.stringify([cars[0].body,cars[0].paint,...poses])
  }
  function tableFeed(near){
    const feeds=new Map()
    function update(p,data,now=Date.now()){
      if(!data||!near(p)){feeds.delete(p);return}
      if(now-feeds.get(p)?.time<40)return
      let frame
      try{frame=JSON.parse(data)}catch{return}
      if(!Array.isArray(frame)||frame.length!==5)return
      const [body,paint,...poses]=frame
      if(!poses.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isInteger)&&
        v[0]>=0&&v[0]<=10000&&v[1]>=0&&v[1]<=6000&&Math.abs(v[2])<=3142))return
      const setup=tuning({body,paint})
      const cars=poses.map(([x,y,a],i)=>({id:i?-i:p.id,x:x/10,y:y/10,a:a/1000,
        body:i?'rally':setup.body,paint:i?null:setup.paint}))
      feeds.set(p,{time:now,cars})
    }
    function read(players,now){
      for(const [p,f] of feeds){
        if(now-f.time>1000||players.get(p.id)!==p||!near(p))feeds.delete(p)
      }
      return feeds.values().next().value?.cars
    }
    return {update,read}
  }
  function tableMotion(from,to,t){
    if(!from||from[0].id!==to[0].id)return to
    return to.map((c,i)=>{
      const old=from[i],d=c.a-old.a
      return {...c,x:old.x+(c.x-old.x)*t,y:old.y+(c.y-old.y)*t,
        a:old.a+Math.atan2(Math.sin(d),Math.cos(d))*t}
    })
  }
  return {localDriver,tableFrame,tableFeed,tableMotion,path,size,angle,point,laps,race,tuning,ghostPose,chargeZones,chargeEdge,boostMs}
})()
if(typeof module!=='undefined')module.exports=Rally
