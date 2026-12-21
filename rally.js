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
  function place(car,i,offset=0){
    const [x,y]=point(i),a=angle(i)
    Object.assign(car,{x:x-offset*Math.sin(a),y:y+offset*Math.cos(a),a,speed:0,index:i})
  }
  function advance(car,dt){
    const bot=car.id<0
    let {gas,steer}=car
    if(bot){
      const [x,y]=point(car.index+5)
      const error=Math.atan2(y-car.y,x-car.x)-car.a
      steer=Math.max(-1,Math.min(1,Math.sin(error)*4))
      gas=car.speed<(car.id===-1?191:166)-Math.abs(steer)*45?1:0
    }
    const turn=3.45*Math.min(1,.25+Math.abs(car.speed)/85)
    car.a+=steer*turn*dt*(car.speed<0?-1:1)
    car.speed+=(gas*(gas*car.speed<0?450:260)-car.speed*(gas?1:1.9))*dt
    car.speed=Math.max(-95,Math.min(252,car.speed))
    car.x+=Math.cos(car.a)*car.speed*dt
    car.y+=Math.sin(car.a)*car.speed*dt
    let distance=Infinity,next=car.index
    for(let i=car.index-6;i<=car.index+6;i++){
      const [x,y]=point(i),d=(car.x-x)**2+(car.y-y)**2
      if(d<distance){distance=d;next=i}
    }
    car.index=next
    if(distance>39**2){
      const [x,y]=point(next),scale=39/Math.sqrt(distance)
      car.x=x+(car.x-x)*scale
      car.y=y+(car.y-y)*scale
      car.speed*=.91
    }
  }
  function race(near){
    let cars=[],mode='',start=0,clock=0,ended=0
    const drivers=new Map()
    function clear(){
      cars=[];drivers.clear();mode='';start=clock=ended=0
    }
    function add(id,name){
      const car={id,name,gas:0,steer:0,finish:0}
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
      if(!car){
        if(!['time','bots','multi'].includes(action)||cars.length>=8||
           mode&&(mode!=='multi'||action!=='multi'||start))return
        mode=action
        p.walk=0
        drivers.set(p,add(p.id,p.name))
        if(mode==='bots'){add(-1,'Välk');add(-2,'Turbo')}
        if(mode!=='multi')start=now+3000
        return
      }
      if(action==='start'&&mode==='multi'&&!start&&drivers.size>=2){start=now+3000;return}
      if(car.finish||ended)return
      if(action==='reset'&&start&&now>=start)place(car,car.index)
      if(/^drive:-?[01],-?[01]$/.test(action)){
        ;[car.gas,car.steer]=action.slice(6).split(',').map(Number)
        car.until=now+450
      }
    }
    function tick(players,now){
      for(const p of drivers.keys())if(players.get(p.id)!==p||!near(p))remove(p)
      if(ended&&now-ended>20000)clear()
      if(start&&!ended&&now>=start){
        clock=Math.max(clock,start,now-300)
        while(clock<now){
          const ms=Math.min(15,now-clock)
          clock+=ms
          for(const car of cars){
            if(car.finish)continue
            if(car.until<clock)car.gas=car.steer=0
            advance(car,ms/1000)
            if(car.index>=size*laps){car.finish=clock-start;car.speed=0}
          }
          for(let i=0;i<cars.length;i++)for(let j=0;j<i;j++){
            const a=cars[i],b=cars[j]
            if(a.finish||b.finish)continue
            const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)
            if(d>=19||!d)continue
            const push=(19-d)/2/d
            a.x+=dx*push;a.y+=dy*push;b.x-=dx*push;b.y-=dy*push
          }
        }
        if(cars.every(c=>c.finish)||now-start>=180000||cars.some(c=>c.finish&&now-start-c.finish>30000))ended=now
      }
      return {mode,start,ended,cars:cars.map(({id,name,x,y,a,index,finish})=>({id,name,x,y,a,index,finish}))}
    }
    return {tick,command}
  }
  return {path,size,angle,point,laps,race}
})()
if(typeof module!=='undefined')module.exports=Rally
