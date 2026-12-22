;(()=>{
  const dialog=el('race'),canvas=el('circuit'),ctx=canvas.getContext('2d')
  const road=document.createElement('canvas')
  road.width=canvas.width=1500
  road.height=canvas.height=900
  ctx.scale(1.5,1.5)
  const {path,point,angle,size,laps}=Rally
  const garage=el('garage'),boost=el('boost')
  const sliders=['turn','top','accel','frontGrip','rearGrip']
  const preview=el('bodyPreview').getContext('2d')
  let practice=null,driver=null,trial=null
  let best=null,ghost=null
  try{
    const replay=JSON.parse(localStorage.getItem('rallyGhost'))
    const frames=replay?.frames
    if(Array.isArray(frames)&&frames.length>=2&&frames[0]?.[0]===0&&
       frames.every((f,i)=>Array.isArray(f)&&f.length===4&&f.every(Number.isFinite)&&(!i||f[0]>frames[i-1][0]))&&
       frames[frames.length-1][0]===replay.ms)ghost=replay
  }catch{}
  try{
    const record=JSON.parse(localStorage.getItem('rallyBestLap'))
    if(Number.isFinite(record?.ms)&&record.ms>0&&record.setup)best={ms:record.ms,setup:Rally.tuning(record.setup)}
  }catch{}
  function updateLaps(lap){
    if(lap.previous&&(!best||lap.previous<best.ms)){
      best={ms:lap.previous,setup:lap.setup}
      try{localStorage.setItem('rallyBestLap',JSON.stringify(best))}catch{}
    }
    // Older records have settings and a time but no recorded line.
    if(lap.previous&&(!ghost||lap.previous<ghost.ms)){
      ghost={ms:lap.previous,body:lap.setup.body,paint:lap.setup.paint,frames:lap.frames}
      try{localStorage.setItem('rallyGhost',JSON.stringify(ghost))}catch{}
    }
    el('ghostTime').textContent=ghost?' · Kummitus '+time(ghost.ms):' · Kummitus pärast esimest ringi'
    el('lastLap').textContent='Eelmine '+(lap.previous?time(lap.previous):'—')
    el('bestLap').textContent='Rekord '+(best?time(best.ms):'—')
    el('loadBest').hidden=!best
  }
  el('loadBest').onclick=()=>{
    if(!best||!practice)return
    for(const key of [...sliders,'drive'])el(key).value=best.setup[key]
    el('carBody').value=best.setup.body
    el('carPaint').value=best.setup.paint
    applySetup()
  }
  let bots=null,localPlayers=null,hudAt=0
  let sharing=false
  function shareTable(){
    if(bots&&!trial.ended){
      send('table:'+Rally.tableFrame(trial.cars))
      sharing=true
    }else if(sharing){
      send('table:')
      sharing=false
    }
  }
  function leaveBots(){
    if(!bots)return
    bots=localPlayers=driver=trial=null
    shareTable()
    last='';previous=current=null
  }
  function selectRace(code){
    if(code==='bots')held.clear()
    else release()
    if(code==='reset'){control(code);return}
    leaveBots()
    if(code==='bots'){
      driver={id,name:me.name}
      localPlayers=new Map([[id,driver]])
      bots=Rally.race(()=>true)
      last='';previous=current=null
    }
    tune()
    control(code)
    if(bots){
      trial=bots.tick(localPlayers,performance.now())
      sync()
    }
  }
  let local=null
  function control(action){
    if(bots)return bots.command(driver,action,performance.now())
    if(practice)practice.command(driver,action,performance.now())
    else if(local&&(action.startsWith('drive:')||action==='boost'||action==='reset')){
      local.input(action,performance.now())
    }else send('race:'+action)
  }
  function testDrive(){
    release()
    leaveBots()
    if(practice){
      practice=driver=trial=null
    }else{
      // The private circuit uses the same physics without occupying the shared race.
      driver={id,name:me.name}
      practice=Rally.race(()=>true,true)
      tune()
      control('test')
      trial=practice.tick(new Map([[id,driver]]),performance.now())
    }
    if(trial)updateLaps(trial.lap)
    dialog.classList.toggle('testing',!!practice)
    last='';previous=current=null
    sync()
  }
  let saved
  try{saved=JSON.parse(localStorage.getItem('rallySetup'))}catch{}
  const setup=Rally.tuning(saved)
  const descriptions={
    rwd:'Tagavedu · kurvis gaasi andes libiseb tagaosa välja.',
    fwd:'Esivedu · gaasi andes kipub auto kurvis otse liikuma.',
    awd:'4×4 · hea stardikiirendus ja kindel pidamine.'
  }
  function applySetup(){
    for(const key of sliders){
      setup[key]=Number(el(key).value)
      el(key+'Value').textContent=setup[key]+'%'
    }
    setup.drive=el('drive').value
    setup.body=el('carBody').value
    setup.paint=el('carPaint').value
    preview.clearRect(0,0,420,132)
    preview.save();preview.scale(4.5,4.5)
    car(preview,210/4.5,66/4.5,0,setup.paint,false,setup.body)
    preview.restore()
    if(practice)tune()
    el('garageInfo').textContent=descriptions[setup.drive]+' ⚡ Lae boosti kahe kurvi sinisel välisserval.'
    try{localStorage.setItem('rallySetup',JSON.stringify(setup))}catch{}
  }
  function tune(){
    control('tune:'+[setup.turn,setup.top,setup.accel,setup.drive,setup.frontGrip,setup.body,setup.paint,setup.rearGrip].join(','))
  }
  setup.paint??='#38e9ab'
  for(const key of [...sliders,'drive','body','paint']){
    const input=el(key==='body'?'carBody':key==='paint'?'carPaint':key)
    input.value=setup[key]
    input.oninput=applySetup
    input.onchange=()=>{applySetup();if(!practice)tune()}
  }
  boost.onclick=()=>control('boost')
  const palette=['#38e9ab','#62bcff','#ffc543','#ba93fc','#ff829b','#c1ef54','#ff8848','#faf7e2','#f24542','#4097ff']
  const color=id=>palette[id<0?7-id:id]
  const time=ms=>(ms/1000).toFixed(2).replace('.',',')+' s'
  const faces=[],held=new Set()
  let previous=null,received=0,last='',frame,heartbeat
  const round=(g,x,y,w,h,r,fill)=>{
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill()
  }
  function car(g,x,y,a,paint,active=false,body='rally'){
    g.save()
    g.translate(x,y);g.rotate(a)
    if(active){
      const flame=g.createLinearGradient(-53,0,-13,0)
      flame.addColorStop(0,'#31cdff00');flame.addColorStop(1,'#affaff')
      for(const v of [-5,5])round(g,-53,v-3,40,6,3,flame)
    }
    round(g,-17,-8,36,21,6,'#160d0a6b')
    const glass='#102437',trim='#fff8e6'
    const panel=(x,y,w,h,r,c)=>round(g,x,y,w,h,r,c)
    for(const i of [-12,8])for(const j of [-11,6]){
      panel(i,j,8,5,1.4,'#101722')
      panel(i+1,j+1,6,1,.4,'#394751')
    }
    if(body==='formula'){
      panel(-10,-8,22,16,2,glass)
      panel(-15,-6,20,12,4,paint)
      panel(-6,-4,23,8,3,paint)
      panel(13,-9,4,18,1,paint)
      panel(-17,-10,4,20,1,paint)
      panel(-15,-8,1,16,0,trim)
      panel(4,-1,12,2,1,trim)
      panel(-6,-3.6,9,7.2,3.5,glass)
      panel(-4,-2.5,5,5,2.5,'#ffb835')
    }else if(body==='pickup'){
      panel(-17,-9.5,34,19,2,paint)
      panel(-15,-8,13,16,1,glass)
      for(let j=-6;j<=6;j+=3)panel(-14,j,11,1,0,'#415261')
      panel(-1,-8,12,16,2,glass)
      panel(0,-7,7,14,1,paint)
      panel(8,-6,1,12,0,'#7dcada')
      panel(15,-9,2,18,0,'#c7d9d9')
    }else if(body==='coupe'){
      panel(-17,-8.5,35,17,7,paint)
      panel(-12,-7,21,14,6,glass)
      panel(-7,-6,11,12,4,paint)
      panel(6,-4,1,8,1,'#93cbdf')
      for(const j of [-4,2]){
        panel(-16,j,4,2,1,trim)
        panel(9,j,8,2,1,trim)
      }
    }else{
      panel(-16,-9,33,18,5,paint)
      panel(-12,-7,19,14,4,glass)
      panel(4,-5,2,10,1,'#81b5bf')
      panel(-9,-6,9,12,2,paint)
      panel(7,-2,10,4,1,trim)
      panel(-16,-9,3,18,1,'#263443')
    }
    if(body!=='formula')for(const j of [-7,4]){
      panel(14,j,3,3,1,'#fffcd7')
      panel(-16,j,2,3,.6,'#ed4434')
    }
    g.restore()
  }
  applySetup()
  function scenery(){
    const g=road.getContext('2d')
    g.scale(1.5,1.5)
    let seed=341
    const random=()=>((seed=seed*16807%2147483647)/2147483647)
    for(let i=0;i<10;i++){
      const y=i*60
      g.fillStyle=['#dc9855','#de9e5e','#d28e4b'][i%3];g.fillRect(0,y,1000,60)
      g.fillStyle='#77452680';g.fillRect(0,y,1000,2)
      for(let j=0;j<48;j++){
        g.fillStyle=random()>.5?'#ffe9b222':'#8c4c241c'
        g.fillRect(random()*1000,y+random()*60,random()*135+10,random()*2)
      }
    }
    function pencil(x,y,a,paint){
      g.save();g.translate(x,y);g.rotate(a)
      round(g,1,3,180,18,3,'#562d1f65')
      round(g,0,0,170,17,2,paint)
      g.fillStyle='#ffffff55';g.fillRect(0,3,170,4)
      g.fillStyle='#ffdbab';g.beginPath();g.moveTo(170,0);g.lineTo(198,8);g.lineTo(170,17);g.fill()
      round(g,190,6,9,4,2,'#163043')
      round(g,-10,0,14,17,2,'#fb8483');round(g,0,0,15,17,1,'#b4cecb');g.restore()
    }
    pencil(25,510,.28,'#158486');pencil(48,473,.31,'#fee05b')
    pencil(844,35,.51,'#df4439')
    g.save();g.translate(53,18);g.rotate(-.08)
    round(g,0,0,441,40,4,'#9b592d');round(g,0,-4,441,40,4,'#f1cb80')
    for(let i=0;i<55;i++){g.fillStyle='#77452a';g.fillRect(5+i*8,-4,1.5,i%5?10:21)}
    g.restore()
    const track=new Path2D()
    for(const [x,y] of path)track.lineTo(x,y)
    track.closePath()
    g.lineJoin='round'
    for(const [width,paint,dash] of [[112,'#713c22aa'],[106,'#152633'],[99,'#fcf1d1'],[99,'#e8503f',[16,16]],[85,'#374653'],[78,'#414f59'],[2,'#fffae08a',[13,16]]]){
      g.strokeStyle=paint;g.lineWidth=width;g.setLineDash(dash||[]);g.stroke(track)
    }
    g.setLineDash([])
    for(let i=0;i<size;i+=30){
      const [x,y]=point(i)
      g.save();g.translate(x,y);g.rotate(angle(i))
      g.fillStyle='#ffeab475';g.beginPath()
      for(const [a,b] of [[-9,-10],[2,-10],[12,0],[2,10],[-9,10],[1,0]])g.lineTo(a,b)
      g.fill();g.restore()
    }
    // Paint the exact interval that credits the battery on the server.
    const edge=(i,r)=>[point(i)[0]-Math.sin(angle(i))*r,point(i)[1]+Math.cos(angle(i))*r]
    for(const [from,to] of Rally.chargeZones){
      g.beginPath()
      for(let i=from;i<=to;i++)g.lineTo(...edge(i,42))
      for(let i=to;i>=from;i--)g.lineTo(...edge(i,Rally.chargeEdge))
      g.closePath()
      g.fillStyle='#007aa8';g.fill()
      g.lineWidth=3;g.strokeStyle='#7efaff';g.stroke()
      for(let i=from+3;i<to;i+=7){
        g.save();g.translate(...edge(i,25));g.rotate(angle(i)-Math.PI);g.scale(.52,.52)
        g.beginPath()
        for(const [a,b] of [[3,-26],[-16,4],[-3,4],[-8,26],[16,-6],[4,-6],[12,-26]])g.lineTo(a,b)
        g.closePath();g.fillStyle='#cfffff';g.fill()
        g.restore()
      }
    }
    g.save();g.translate(...point(0));g.rotate(angle(0))
    for(let i=0;i<3;i++)for(let j=0;j<12;j++){
      g.fillStyle=(i+j)%2?'#101e29':'#fff9e6';g.fillRect(i*7,j*7-42,7,7)
    }
    g.restore()
    for(const [x,y] of [[650,223],[698,356],[199,227],[813,394],[91,408],[943,151],[543,36]]){
      for(const [r,paint] of [[31,'#65352066'],[29,'#1c3039'],[23,'#324753'],[17,'#12212c'],[12,'#c18245']]){
        g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=paint;g.fill()
      }
    }
    g.save();g.translate(493,326);g.rotate(-.09)
    round(g,-143,-46,286,99,15,'#703b26aa');round(g,-143,-52,286,99,15,'#162f3c')
    g.textAlign='center';g.fillStyle='#ffda65';g.font='italic 1000 43px Arial';g.fillText('ÕUNARALLI',0,1)
    g.font='bold 14px monospace';g.fillStyle='#94edcc';g.fillText('3 RINGI   •   TÖÖLAUA KARIKAS',0,27)
    g.restore()
  }
  function paint(){
    if(!dialog.open)return
    if(bots){
      const time=performance.now()
      trial=bots.tick(localPlayers,time)
      if(!trial.mode)leaveBots()
      if(time>=hudAt||!bots){hudAt=time+80;shareTable();sync()}
      if(!dialog.open)return
    }
    if(practice){
      const previousLap=trial.lap
      trial=practice.tick(new Map([[id,driver]]),performance.now())
      if(previousLap!==trial.lap)updateLaps(trial.lap)
    }
    const race=trial||state.rally,now=trial?performance.now():local?local.now(performance.now()):state.now+performance.now()-received
    ctx.drawImage(road,0,0,1000,600)
    if(practice&&ghost){
      const pos=Rally.ghostPose(ghost.frames,now-race.lap.start)
      if(pos){
        ctx.save()
        ctx.globalAlpha=.6
        ctx.shadowColor='#65faff';ctx.shadowBlur=9
        car(ctx,pos.x,pos.y,pos.a,'#80faff',false,ghost.body)
        ctx.restore()
      }
    }
    const t=Math.min(1,(performance.now()-received)/90)
    for(const serverCar of race.cars){
      const own=local&&!trial&&serverCar.id===id
      const c=own?local.sample(performance.now()):serverCar
      const old=(!own&&!trial&&c.id!==id&&previous?.start===race.start&&previous.cars.find(p=>p.id===c.id))||c
      const x=old.x+(c.x-old.x)*t,y=old.y+(c.y-old.y)*t
      car(ctx,x,y,old.a+Math.atan2(Math.sin(c.a-old.a),Math.cos(c.a-old.a))*t,c.paint||color(c.id),c.boostUntil>now&&!c.finish&&!race.ended,c.body)
      const label=c.id===id?'SINA':c.name
      ctx.font='bold 14px Arial';ctx.textAlign='center'
      const w=ctx.measureText(label).width+14
      round(ctx,x-w/2,y-39,w,19,5,'#08151cea')
      ctx.fillStyle='#fff9e6';ctx.fillText(label,x,y-25)
    }
    if(!race.cars.length){
      car(ctx,460,491,0,setup.paint,false,setup.body);car(ctx,460,525,0,color(-1));car(ctx,418,491,0,color(-2))
    }
    if(!practice&&race.start&&now<race.start+750){
      const n=Math.ceil((race.start-now)/1000)
      round(ctx,389,257,220,123,20,'#102737')
      ctx.textAlign='center';ctx.fillStyle=n>0?'#ffcd57':'#62ffbf';ctx.font='italic 1000 83px Arial'
      ctx.fillText(n>0?String(n):'GO!',500,349)
    }
    frame=requestAnimationFrame(paint)
  }
  function drive(){
    const key=(a,b)=>held.has(a)||held.has(b)?1:0
    const gas=key('KeyW','ArrowUp')-key('KeyS','ArrowDown')
    const steer=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
    control('drive:'+gas+','+steer)
  }
  function release(){held.clear();if(dialog.open)drive()}
  // Replacing a focused ranking button can move keyboard focus to the document.
  function raceKey(e){
    if(!dialog.open)return
    e.stopPropagation()
    if(e.code==='Space'&&!boost.hidden){
      e.preventDefault()
      if(e.type==='keydown'&&!e.repeat&&!boost.disabled)boost.click()
      return
    }
    if(!practice&&!garage.hidden&&garage.contains(e.target)&&!held.has(e.code))return
    if(e.code==='KeyR'&&e.type==='keydown'&&!e.repeat)control('reset')
    if(!/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(e.code))return
    e.preventDefault()
    if(e.repeat)return
    if(e.type==='keydown')held.add(e.code)
    else held.delete(e.code)
    drive()
  }
  window.addEventListener('keydown',raceKey,true)
  window.addEventListener('keyup',raceKey,true)
  window.addEventListener('blur',release)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
  for(const button of dialog.querySelectorAll('[data-drive]')){
    button.onpointerdown=e=>{
      e.preventDefault();button.setPointerCapture(e.pointerId)
      held.add(button.dataset.drive);drive()
    }
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>{held.delete(button.dataset.drive);drive()}
  }
  let previousTable,currentTable
  function sync(){
    if(currentTable!==state.tableCars){
      previousTable=currentTable
      currentTable=state.tableCars
    }
    if(!dialog.open)return
    if(!World.nearRally(me)){dialog.close();return}
    const race=trial||state.rally,now=trial?performance.now():state.now
    previous=current
    current=race
    received=performance.now()
    const cars=race.cars.slice().sort((a,b)=>(a.finish||Infinity)-(b.finish||Infinity)||b.index-a.index)
    const mine=cars.find(c=>c.id===id),live=race.start&&!race.ended
    if(!trial&&live&&mine?.setup&&!mine.finish&&(race.mode==='time'||race.mode==='multi')){
      const fresh=local?.start!==race.start
      if(fresh){
        local=Rally.localDriver(race.start,action=>send('race:'+action))
        local.sync(mine,now,received)
        drive()
      }
    }else local=null
    const display=local?local.sample(received):mine
    const displayTime=local?local.now(received):now
    garage.hidden=!!live&&!practice
    boost.hidden=!live||!mine||!!mine.finish
    if(!boost.hidden){
      const left=Math.max(0,display.boostUntil-displayTime)
      const ready=display.charge===100&&!left&&displayTime>=race.start
      boost.disabled=!ready
      boost.classList.toggle('ready',ready)
      boost.style.setProperty('--charge',(left?100*left/Rally.boostMs:display.charge)+'%')
      boost.textContent=left?'⚡ '+time(left):ready?'⚡ BOOST · 100%':'⚡ '+display.charge+'%'
    }
    const position=cars.indexOf(mine)+1
    el('raceStatus').textContent=practice?'Proovisõit · Ring '+race.lap.number+' · '+time(now-race.lap.start):race.ended?(cars[0]?.finish?'Võitis '+cars[0].name:'Aeg läbi'):
      mine?.finish?'Finiš · '+time(mine.finish):live?mine?
      position+'. koht · Ring '+Math.max(1,Math.floor(display.index/size)+1)+'/'+laps+' · '+time(Math.max(0,displayTime-race.start)):'Pealtvaataja':
      race.mode==='multi'?'Stardis '+cars.length+'/8 · vaja vähemalt kahte':'Vali sõidurežiim'
    const key=JSON.stringify([race.mode,!!race.start,!!race.ended,cars.map(c=>[c.id,c.name,c.finish])])
    if(last===key)return
    last=key
    const actions=el('raceActions'),ranking=el('raceRank')
    actions.replaceChildren();ranking.replaceChildren()
    if(!mine||race.ended||practice){
      const b=document.createElement('button')
      b.className='practice'
      b.textContent=practice?'Lõpeta test':'Proovisõit'
      b.onclick=testDrive
      actions.append(b)
    }
    const action=(title,code)=>{
      const b=document.createElement('button')
      b.textContent=title;b.onclick=()=>selectRace(code)
      actions.append(b)
    }
    if(!race.mode||race.ended){
      action('Arvutite vastu','bots');action('Ajasõit','time');action('Mitmikmäng','multi')
    }else if(!race.start){
      if(!mine)action('Liitu','multi')
      else if(cars.length>=2)action('Start','start')
    }else if(mine&&!mine.finish)action('Tagasi rajale · R','reset')
    for(const [i,c] of cars.entries()){
      const label=document.createElement('span')
      label.style.color=color(c.id)
      label.textContent=(i+1)+'. '+c.name+(c.finish?' · '+time(c.finish):race.ended?' · DNF':'')
      ranking.append(label)
    }
  }
  let current=null
  function enter(){
    if(dialog.open||!World.nearRally(me)||!state.rally)return
    stopWalking()
    if(freeMouse){freeMouse=false;mouseMode()}
    last='';current=null
    dialog.showModal();sync();paint()
    heartbeat=setInterval(()=>{if(held.size)drive()},160)
  }
  dialog.onclose=()=>{
    local=null
    leaveBots()
    practice=driver=trial=null;dialog.classList.remove('testing')
    held.clear();clearInterval(heartbeat);cancelAnimationFrame(frame);send('race:leave')
  }
  el('raceClose').onclick=()=>dialog.close()
  function click(e){
    if(!World.nearRally(me))return false
    const rect=arena.getBoundingClientRect(),locked=document.pointerLockElement===arena
    if(!faces.some(poly=>hitBoard(poly,locked?0:e.clientX-rect.left-width/2,locked?0:e.clientY-rect.top-height/2)))return false
    enter();return true
  }
  let demoStart=null
  function tableCars(race,now){
    const live=race?.cars.length&&!race.ended
    if(!live&&!trial&&currentTable){
      const t=Math.max(0,Math.min(1,(now-state.received)/90))
      return Rally.tableMotion(previousTable,currentTable,t)
    }
    if(live||trial||!ghost){
      demoStart=null
      return live?race.cars:trial?.cars||null
    }
    demoStart??=now
    const pose=Rally.ghostPose(ghost.frames,(now-demoStart)%ghost.ms)
    // Older replays stored the paint only with the matching lap record.
    const paint=ghost.paint||(best?.ms===ghost.ms&&best.setup.paint)||'#80faff'
    return [{...pose,body:ghost.body,paint}]
  }
  function draw(origin,surface,camera,screen,near,eye){
    const [x,y,z]=delta3(World.rallyIsland,origin)
    // Keep the entire deck behind its cars. Stable depth ties preserve paint order
    // for the timber, road and markings even at grazing camera angles.
    const corners=[-54,54].flatMap(u=>[-34,34].map(v=>camera([x+u,y-15,z+v])[2]))
    let depth=Math.max(...corners)+6
    function face(poly,paint){
      surface(poly,paint,undefined,undefined,undefined,depth)
      if(!World.nearRally(me))return
      const vs=poly.map(camera)
      if(vs.every(v=>v[2]>near))faces.push(vs.map(screen))
    }
    function tile(u,v,h,w,d,paint){
      const poly=[[u,v],[u+w,v],[u+w,v+d],[u,v+d]].map(([a,b])=>[x+a,y-h,z+b])
      face(poly,paint)
    }
    for(const s of [-1,1]){
      function apron(lo,hi,front,side){
        if((eye[2]-z)*s>=34)face([[x-54,y-lo,z+s*34],[x+54,y-lo,z+s*34],[x+54,y-hi,z+s*34],[x-54,y-hi,z+s*34]],front)
        if((eye[0]-x)*s>=54)face([[x+s*54,y-lo,z-34],[x+s*54,y-lo,z+34],[x+s*54,y-hi,z+34],[x+s*54,y-hi,z-34]],side)
      }
      apron(0,2,'#432537','#352233')
      apron(2,12,'#995032','#75391f')
      apron(12,13,'#673321','#53271b')
      apron(13,15,'#edaa5b','#c47a3e')
    }
    if(eye[1]>=y-15)return
    for(let j=0;j<8;j++){
      tile(-54,-34+j*8.5,15,108,8.5,j%2?'#d9924b':'#df9b53')
      tile(-54,-34+j*8.5,15,108,.14,'#b97137')
    }
    for(const side of [-1,1]){
      tile(-54,side*33-1,15,108,2,'#884728')
      tile(side*53-1,-34,15,2,68,'#884728')
      for(const end of [-1,1])tile(side*53-.55,end*33-.55,15,1.1,1.1,'#ffdb85')
    }
    function edge(i,r){
      const [u,v]=point(i),a=angle(i)
      return [x+u/10-50-r*Math.sin(a),y-15,z+v/10-30+r*Math.cos(a)]
    }
    function strip(i,j,a,b,paint){
      face([edge(i,a),edge(i,b),edge(j,b),edge(j,a)],paint)
    }
    for(let i=0;i<size;i+=2){
      strip(i,i+2,-5.1,5.1,i%4?'#f8eaca':'#dc4438')
      strip(i,i+2,-4.3,4.3,'#354554')
      if(i%6===2)strip(i,i+2,-.09,.09,'#e1d8ae')
      if(Rally.chargeZones.some(([from,to])=>i>=from&&i<to)){
        strip(i,i+2,Rally.chargeEdge/10,4.3,'#12bbdb')
        if(i%4===0)strip(i,i+1,1.4,3.8,'#a2ffff')
      }
    }
    for(let i=0;i<2;i++)for(let j=0;j<10;j++)
      strip(i,i+1,(j-5)*.84,(j-4)*.84,(i+j)%2?'#fff8df':'#131e2a')
    depth=undefined
    const models=tableCars(state.rally,performance.now())||[0,94,176].map((i,n)=>({x:point(i)[0],y:point(i)[1],a:angle(i),id:[0,-1,-2][n]}))
    for(const model of models){
      const cos=Math.cos(model.a),sin=Math.sin(model.a)
      const corner=(a,b,h)=>[x+model.x/10-50+a*cos-b*sin,y-h,z+model.y/10-30+a*sin+b*cos]
      const center=corner(0,0,0)
      const dx=eye[0]-center[0],dz=eye[2]-center[2]
      const along=dx*cos+dz*sin,across=dz*cos-dx*sin
      function block(w,d,lo,hi,paint,u=0,v=0){
        const ring=h=>[corner(u-w,v-d,h),corner(u+w,v-d,h),corner(u+w,v+d,h),corner(u-w,v+d,h)]
        const base=ring(lo),top=ring(hi)
        const visible=[across<v-d,along>u+w,across>v+d,along<u-w]
        for(let i=0;i<4;i++){
          if(!visible[i])continue
          const j=(i+1)%4
          face([base[i],base[j],top[j],top[i]],paint)
        }
        if(eye[1]<y-hi)face(top,paint)
      }
      const paint=model.paint||color(model.id),formula=model.body==='formula'
      depth=camera(corner(0,0,16))[2]
      function wheels(side){
        for(const u of [-2,2])block(.72,.42,15,16.4,'#101722',u,side*1.65)
      }
      const side=across>0?1:-1
      wheels(-side)
      block(3.1,formula?1:1.6,15.35,16.65,paint)
      wheels(side)
      for(const v of [-.65,.65])block(.08,.27,15.8,16.3,along>0?'#fff7b5':'#e63338',along>0?3.1:-3.1,v)
      block(formula?.9:1.55,formula?.72:1.3,16.65,17.55,'#152c44')
      block(formula?.5:1,formula?.55:1.24,17.55,17.8,paint)
      depth=undefined
    }
    for(const s of [-1,1]){
      const u=x+s*42
      for(let h=15;h<83;h+=4)
        face([[u-.6,y-h,z],[u+.6,y-h,z],[u+.6,y-h-4,z],[u-.6,y-h-4,z]],'#cf9955')
      for(let j=0;j<4;j++)for(let k=0;k<6;k++){
        const a=u-s*k*4,b=y-83+j*4
        face([[a,b,z],[a-s*4,b,z],[a-s*4,b+4,z],[a,b+4,z]],(j+k)%2?'#fff5dc':'#192536')
      }
    }
  }
  scenery()
  window.rallyUI={enter,click,draw,sync,close(){if(dialog.open)dialog.close()},clear(){faces.length=0},get open(){return dialog.open}}
})()
