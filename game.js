const el=id=>document.getElementById(id),arena=el('arena')
const {grove,nodes,ends,points,cells,shape,key,dirs,riverSections,weather}=World
const colors=['#55ffb9','#58caff','#ffd45e','#c899ff','#ff8eb6','#a7ff53','#ff9845','#ffffff']
let ws,id,me,state,unit,origin,cell,boardToken
const paper=el('paper'),note=el('note'),feedback=el('feedback')
let boardFace=null,editing=0,editVersion=0
const drafts={'-1':'',1:''}
function closePaper(){
  if(!editing)return
  finishStroke()
  drafts[editing]=note.value
  editing=0
  editVersion++
  paper.hidden=true
  note.blur()
}
function canWrite(side){
  return fpv&&World.nearBoard(me)&&Math.sign(me.body.x[2]-World.noticeBoard[2])===side
}
let spot={u:.5,v:.5}
// The visible face uses the same left-to-right coordinates on both sides.
function boardPoint(face,sx,sy){
  const {eye,axes,lens,plane}=face
  const ray=axes[2].map((n,i)=>n+(sx*axes[0][i]+sy*axes[1][i])/lens)
  const t=(plane.z-eye[2])/ray[2]
  return {u:.5+plane.side*(eye[0]+t*ray[0]-plane.x)/94,
    v:(eye[1]+t*ray[1]-plane.y+86)/54}
}
function positionText(node,{u,v}){
  node.style.left=u*100+'%'
  node.style.top=v*100+'%'
  node.style.transform='translate('+(u>.5?'-100%':'0')+','+(v>.5?'-100%':'0')+')'
  node.style.textAlign=u>.5?'right':'left'
}
function showPosts(posts){
  const list=el('posts')
  list.replaceChildren()
  posts.filter(p=>p.side===editing).map((post,i)=>({post,i})).reverse().forEach(({post,i})=>{
    const row=document.createElement('article'),author=document.createElement('b')
    row.dataset.postId=post.id
    author.textContent=post.name
    row.title=post.name+' · '+new Date(post.time).toLocaleString('et-EE')+' · '+post.message
    positionText(row,post.u==null?{u:.04,v:i%2?.9:.08}:post)
    row.append(post.message,author)
    list.append(row)
  })
}
async function loadPaper(post=false){
  const version=++editVersion
  const side=editing
  note.readOnly=post
  feedback.textContent=post?'Salvestan…':'Lohista või klõpsa · Esc sulgeb'
  try{
    const response=await fetch('/messages',post?{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token:boardToken,side,...spot,message:note.value})
    }:{})
    if(version!==editVersion)return
    if(response.status===429){feedback.textContent='Oota postituste vahel 5 sekundit.';return}
    if(!response.ok)throw Error()
    const entries=await response.json()
    if(version!==editVersion)return
    showPosts(entries)
    const temporary=response.headers.get('X-Board-Storage')==='temporary'
    if(temporary)feedback.textContent='Ajutine tahvel · serveri uinumisel võib sisu kaduda'
    if(post){
      note.value=''
      note.hidden=true
      paper.focus()
      if(!temporary)feedback.textContent='Avaldatud · Esc sulgeb'
    }
  }catch{
    if(version===editVersion)feedback.textContent=post?'Postitamine ebaõnnestus.':'Laadimine ebaõnnestus.'
  }finally{if(version===editVersion)note.readOnly=false}
}
function hitBoard(poly,x,y){
  let sign=0
  for(let i=0;i<poly.length;i++){
    const [a,b]=poly[i],[c,d]=poly[(i+1)%poly.length]
    const cross=(c-a)*(y-b)-(d-b)*(x-a)
    if(sign*cross<0)return false
    if(cross)sign=Math.sign(cross)
  }
  return sign!==0
}
function clickBoard(e){
  if(window.rallyUI?.click(e)||window.chessTable?.click(e))return
  if(!boardFace||!canWrite(boardFace.side))return
  const rect=arena.getBoundingClientRect()
  const locked=document.pointerLockElement===arena
  const sx=locked?0:e.clientX-rect.left-width/2,sy=locked?0:e.clientY-rect.top-height/2
  if(!hitBoard(boardFace.poly,sx,sy))return
  const point=boardPoint(boardFace,sx,sy)
  if(!Number.isFinite(point.u+point.v))return
  spot={u:constrain(point.u,0,1),v:constrain(point.v,0,1)}
  positionText(note,spot)
  note.hidden=false
  stopWalking()
  if(freeMouse){freeMouse=false;mouseMode()}
  editing=boardFace.side
  if(erasing)choosePen(false)
  note.hidden=false
  paper.hidden=false
  note.value=drafts[editing]
  showPosts(boardPosts)
  refreshInk()
  loadPaper()
  note.focus({preventScroll:true})
}
paper.tabIndex=-1
const ink=el('ink'),layers={},pending=[]
let boardStroke=null,erasing=false,saving=false
function choosePen(erase){
  erasing=erase
  for(const id of ['pen','eraser'])el(id).setAttribute('aria-pressed',String((id==='eraser')===erase))
  paper.style.cursor=erase?'cell':'crosshair'
  feedback.textContent=erase?'Kustutab jooni ja terveid sõnumeid':'Lohista või klõpsa · Esc sulgeb'
  note.hidden=true
  paper.focus()
}
el('pen').onclick=()=>choosePen(false)
el('eraser').onclick=()=>choosePen(true)
el('pens').onpointerdown=e=>e.stopPropagation()
function decodeInk(side,bits){
  const bytes=atob(bits),runs=[]
  for(let y=0;y<270;y++){
    let start=-1
    for(let x=0;x<=470;x++){
      const n=y*470+x,marked=x<470&&(bytes.charCodeAt(n>>3)&(1<<(n%8)))
      if(marked&&start<0)start=x
      if(!marked&&start>=0){runs.push([start,y,x]);start=-1}
    }
  }
  layers[side]=runs
  if(editing===Number(side))refreshInk()
}
function previewLine(ctx,{points,erase}){
  ctx.globalCompositeOperation=erase?'destination-out':'source-over'
  ctx.lineWidth=erase?20:3.2
  ctx.lineCap=ctx.lineJoin='round'
  ctx.strokeStyle='#162e42'
  ctx.beginPath()
  ctx.moveTo(points[0][0]+.01,points[0][1])
  for(const p of points)ctx.lineTo(...p)
  ctx.stroke()
  ctx.globalCompositeOperation='source-over'
}
function refreshInk(){
  if(!editing||!ink.getContext)return
  const ctx=ink.getContext('2d')
  ctx.clearRect(0,0,470,270)
  ctx.fillStyle='#162e42'
  for(const [x,y,end] of layers[editing]||[])ctx.fillRect(x,y,end-x,1)
  for(const item of pending)if(item.side===editing)previewLine(ctx,item)
  if(boardStroke?.drawing)previewLine(ctx,boardStroke)
}
async function saveInk(){
  if(saving)return
  saving=true
  while(pending.length){
    const item=pending[0]
    try{
      const response=await fetch('/messages',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(item)})
      if(!response.ok)throw Error()
      if(editing===item.side)feedback.textContent=response.headers.get('X-Board-Storage')==='temporary'?'Ajutine tahvel · sisu võib kaduda':'Salvestatud · Esc sulgeb'
    }catch{
      if(editing===item.side)feedback.textContent='Salvestamine ebaõnnestus.'
    }
    pending.shift()
  }
  saving=false
  refreshInk()
}
function inkPoint(e){
  const r=paper.getBoundingClientRect()
  return [constrain(Math.round((e.clientX-r.left)*470/r.width),0,469),
    constrain(Math.round((e.clientY-r.top)*270/r.height),0,269)]
}
// Use rendered bounds so text size, alignment and long messages match the editor.
function touchedPosts(points){
  const r=paper.getBoundingClientRect()
  const hits=[]
  for(const row of el('posts').children){
    const box=row.getBoundingClientRect()
    const left=(box.left-r.left)*470/r.width,right=(box.right-r.left)*470/r.width
    const top=(box.top-r.top)*270/r.height,bottom=(box.bottom-r.top)*270/r.height
    let [a,b]=points[0]
    const touched=points.some(([x,y])=>{
      const steps=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/4))
      for(let i=1;i<=steps;i++){
        const u=a+(x-a)*i/steps,v=b+(y-b)*i/steps
        const dx=Math.max(left-u,0,u-right),dy=Math.max(top-v,0,v-bottom)
        if(dx*dx+dy*dy<=100)return true
      }
      a=x;b=y
      return false
    })
    if(touched)hits.push(row.dataset.postId)
  }
  return hits
}
function finishStroke(){
  if(!boardStroke)return
  const {drawing,points,erase,side}=boardStroke
  boardStroke=null
  if(drawing){
    const remove=erase?touchedPosts(points):[]
    pending.push({points,erase,side,remove,token:boardToken})
    saveInk()
  }else{
    spot={u:points[0][0]/470,v:points[0][1]/270}
    positionText(note,spot)
    note.hidden=false
    note.focus({preventScroll:true})
  }
}
paper.oncontextmenu=e=>e.preventDefault()
paper.onkeyup=e=>e.stopPropagation()
paper.onpointerdown=e=>{
  e.stopPropagation()
  if(boardStroke||note.readOnly||e.button!==0&&e.button!==2)return
  if(e.target===note&&note.value&&e.button===0)return
  e.preventDefault()
  const erase=erasing||e.button===2
  boardStroke={id:e.pointerId,points:[inkPoint(e)],erase,side:editing,drawing:erase}
  paper.setPointerCapture(e.pointerId)
  note.hidden=true
  paper.focus()
  if(erase)refreshInk()
}
paper.onpointermove=e=>{
  if(!boardStroke||boardStroke.id!==e.pointerId)return
  const p=inkPoint(e),last=boardStroke.points.at(-1)
  if(Math.hypot(p[0]-last[0],p[1]-last[1])<(boardStroke.drawing?1:2))return
  boardStroke.drawing=true
  boardStroke.points.push(p)
  if(boardStroke.points.length===2048){
    const next={...boardStroke,points:[p]}
    finishStroke()
    boardStroke=next
  }
  refreshInk()
}
paper.onpointerup=paper.onpointercancel=paper.onlostpointercapture=e=>{
  e.stopPropagation()
  if(boardStroke?.id===e.pointerId)finishStroke()
}
paper.onkeydown=e=>{
  e.stopPropagation()
  if(e.isComposing)return
  if(e.key==='Escape')closePaper()
  if(e.key==='Enter'&&!note.hidden&&!note.readOnly&&note.value.trim())loadPaper(true)
}
const combDialog=el('combGame')
let meterFrame=null
function pressComb(){
  if(!me?.comb||meterFrame===null)return
  send('comb:'+me.comb.start+':'+meterFrame)
  meterFrame=null
}
el('fillComb').onclick=pressComb
el('leaveComb').onclick=()=>send('comb:cancel')
combDialog.oncancel=e=>{e.preventDefault();send('comb:cancel')}
function drawMeter(){
  const game=me.comb
  if(!game||!combDialog.open)return
  const now=Math.round(state.now+performance.now()-state.received)
  const meter=World.honeyMeter(game,now)
  meterFrame=now<game.start?null:now
  el('combNeedle').style.left=meter.position*100+'%'
  el('combZone').style.left=(meter.center-meter.radius)*100+'%'
  el('combZone').style.width=meter.radius*200+'%'
  el('combNeedle').classList.toggle('inside',meter.inside)
}
function syncComb(){
  const game=me.comb
  if(!game){
    if(combDialog.open)combDialog.close()
    return
  }
  if(!combDialog.open){
    stopWalking()
    drag=null
    if(document.pointerLockElement===arena)document.exitPointerLock()
    combDialog.showModal()
  }
  for(let i=0;i<3;i++)el('cell'+i).classList.toggle('filled',i<game.hits)
  el('combScore').textContent='Nektar '+me.nectar+'  ·  Kärjekannud '+game.hits+' / 3'
  el('combHelp').textContent=game.missed?'Läks mööda! Proovi kuldses alas uuesti.':
    'Vajuta nuppu, kui näidik on kuldses alas.'
  drawMeter()
}
const flowerDialog=el('flowerGame')
const petals=Array.from({length:5},(_,i)=>{
  const button=el('petal'+i)
  button.onclick=()=>pickDrop(i)
  return button
})
function pickDrop(i){
  if(me?.flower)send('drop:'+me.flower.hits+':'+i)
}
function leaveFlower(){send('flower:cancel')}
el('leaveFlower').onclick=leaveFlower
flowerDialog.oncancel=e=>{e.preventDefault();leaveFlower()}
function syncFlower(){
  const game=me.flower
  if(!game){
    if(flowerDialog.open)flowerDialog.close()
    return
  }
  if(!flowerDialog.open){
    stopWalking()
    drag=null
    if(document.pointerLockElement===arena)document.exitPointerLock()
    flowerDialog.style.setProperty('--petal',game.color)
    flowerDialog.showModal()
  }
  el('dropCount').textContent=game.hits+' / 3'
  el('dropClock').textContent=Math.max(0,Math.ceil((game.until-state.now)/1000))+' s'
  petals.forEach((button,i)=>{
    const active=game.petal===i
    button.classList.toggle('ripe',active)
    button.setAttribute('aria-label','Kroonleht '+(i+1)+(active?', nektaritilk':''))
  })
}
function send(s){if(ws?.readyState===1)ws.send(s)}
const touchUI=typeof matchMedia==='function'&&matchMedia('(any-pointer:coarse), (max-width:760px)').matches
const nickname=el('nickname')
try{nickname.value=localStorage.getItem('wormName')||''}catch{}
nickname.oninput=()=>{
  send('name:'+nickname.value)
  try{localStorage.setItem('wormName',nickname.value)}catch{}
}
nickname.onkeydown=e=>{
  e.stopPropagation()
  if(e.code==='Enter'||e.code==='Escape')nickname.blur()
}
nickname.onfocus=()=>stopWalking()
const tailLength=p=>p.length??(3+p.score/10)
const playerName=p=>(p.crowned?'👑 ':'')+(p.name||'Uss '+(p.id+1))
function showFallTimer(timer){
  const panel=el('fallTimer')
  panel.hidden=!timer
  if(!timer)return
  const {seconds,progress}=timer
  panel.style.color=seconds<=10?'#ff796b':'#ffd373'
  el('fallTime').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  el('fallBar').style.width=Math.min(100,progress*100)+'%'
}
let snowTracks=[]
// Short network gaps use the same fixed-step physics as the server. Keep
// steering samples only, so a client never submits coordinates or gate results.
let flightGap=null
function continueFlight(now){
  if(!fpv||!me?.bee||me.flower||me.comb||!state||!me.beeTime)return
  const age=now-state.received
  if(age<150||(!flightGap&&ws?.readyState===1&&age<405))return
  const {tickMs,maxSteps}=BeeFlight
  if(!flightGap){
    flightGap={stamp:me.beeTime,samples:[],from:me.body.x,to:me.body.x,start:state.received}
  }
  const gap=flightGap
  const steps=Math.min(maxSteps,Math.floor(age/tickMs))
  while(gap.samples.length<steps){
    const sample=[...flightDrive(),Math.atan2(Math.sin(lookYaw),Math.cos(lookYaw)),lookPitch]
    gap.samples.push(sample)
    gap.from=me.body.x
    gap.start=state.received+gap.samples.length*tickMs
    BeeFlight.apply(me,sample,gap.stamp+gap.samples.length*tickMs)
    gap.to=me.body.x
    if(motion){
      motion.heading=me.body.forward
      motion.oldHeading=me.body.forward
    }
  }
  if(age>450)el('status').textContent=steps===maxSteps?'Ootan ühendust…':'Lendan ühenduseta…'
}
function resumeFlight(stamp){
  continueFlight(performance.now())
  const skip=flightGap?Math.max(0,Math.round((stamp-flightGap.stamp)/BeeFlight.tickMs)):0
  send('resumeFlight:'+JSON.stringify(flightGap?.samples.slice(skip)||[]))
}
let flights=[],raceGhosts=[]
function connect(){
  ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host)
  ws.onmessage=e=>{
    const data=JSON.parse(e.data)
    if(data.flights){
      flights=data.flights
      for(const flight of flights)flight.splits??=BeeCourse.recoverSplits(flight.frames)
      if(!('id' in data))return
    }
    if(data.boardInk){
      for(const [side,bits] of Object.entries(data.boardInk))decodeInk(side,bits)
      if(!('id' in data))return
    }
    if(data.boardPosts){
      boardPosts=data.boardPosts
      if(editing)showPosts(boardPosts)
      if(!('id' in data))return
    }
    if('id' in data){
      id=data.id
      snowTracks=data.snowTracks||[]
      if(cave){cave=null;caveOpen=false;updateViewButton()}
      // During a live reconnect retain the camera and physical key/stick state.
      // Keyup, blur and touch release still clear controls while the socket is down.
      if(!me?.bee)me=null
      if(data.resume)resumeFlight(data.resume)
      if(!flightGap)motion=climbBlend=null
      tails.clear()
      boardToken=data.boardToken
      lastLook=''
      nickname.placeholder='Uss '+(id+1)
      if(nickname.value)send('name:'+nickname.value)
      return
    }
    if(data.players?.some(p=>p.id===id&&p.resuming))return
    for(const [i,h] of (data.hedgehogs||[]).entries()){
      const prev=state?.hedgehogs?.[i]
      h.from=prev?[prev.x,prev.z]:[h.x,h.z]
    }
    if(flightGap){
      const from=cameraLocation(performance.now())
      flightGap=null
      // Reconcile from the displayed point, including when a turn happened offline.
      if(motion)motion={...motion,velocity:null,from,to:from,start:performance.now(),duration:90}
    }
    state=data
    if(Number.isFinite(data.thaw)&&data.thaw!==weather.thaw){
      const snow=weather.snow
      World.setThaw(data.thaw)
      if(snow!==weather.snow)springPalette()
    }
    while(snowTracks.length&&data.now-snowTracks[0][0]>=weather.coverMs)snowTracks.shift()
    for(const track of data.tracks||[])snowTracks.push([data.now,...track])
    state.received=performance.now()
    state.ages??=ends.map(()=>null)
    const fromTrunk=me?.body?.limb===1
    const wasGround=!!me?.body?.ground
    const approach=fpv&&wasGround&&!me.flight?{eye:add3(cameraLocation(state.received),[0,-28,0]),axes:surfaceAxes()}:null
    const oldSkin=me?.body?.peel
    const previous=me?.apple
    for(const player of state.players)if(player.exposed)joinGroundTail(player)
    const lastFlower=me?.flower
    const cargo=me?.nectar
    const previousStart=me?.course?.start
    me=state.players.find(p=>p.id===id)
    // Keep the same opponents even if another pilot sets a record mid-flight.
    if(me?.course?.start!==previousStart)raceGhosts=me?.course?flights:[]
    syncFlower()
    syncComb()
    if(lastFlower&&!me.flower&&me.bee){
      const notice=el('duel')
      notice.textContent=me.nectar>(cargo||0)?'Nektar +1 · '+me.nectar+' / '+World.nectarCapacity:
        state.now>=lastFlower.until?'Aeg sai otsa · Proovi uuesti':'Korjamine katkestatud'
      notice.hidden=false
      clearTimeout(notice.timer)
      notice.timer=setTimeout(()=>notice.hidden=true,1700)
    }
    if(cargo&&me.bee&&!me.nectar){
      const notice=el('duel')
      notice.textContent='Nektarist sai mesi! +'+cargo+' · Tarus kokku '+state.honey
      notice.hidden=false
      clearTimeout(notice.timer)
      notice.timer=setTimeout(()=>notice.hidden=true,2300)
    }
    if(previous===undefined&&me.body?.ground&&!fpv)el('fpv').click()
    window.rallyUI?.sync()
    window.chessTable?.sync()
    if(editing&&!canWrite(editing))closePaper()
    preview=flightPreview(me,state)
    if(me.hedgehogBite!==undefined){
      const notice=el('duel')
      notice.textContent=(me.hedgehogBite?'Siil hammustas! −'+me.hedgehogBite+' lüli':'Siil tabas sind!')+' · Kaitse 3 s'
      notice.hidden=false
      clearTimeout(notice.timer)
      notice.timer=setTimeout(()=>notice.hidden=true,2300)
    }
    trackTails()
    const changedGround=wasGround!==!!me.body?.ground
    const inside=me.apple>=0,skin=me.body?.peel!==undefined
    if(changedGround||oldSkin!==me.body?.peel){motion=null;targetBlock=null}
    if(fpv){
      updateMotion(previous)
      if(approach&&me.body?.limb===1){
        // Ground coordinates are global, climbing coordinates are tree-local.
        climbBlend={start:state.received,eye:delta3(approach.eye,grove[me.tree]),axes:approach.axes}
        lookYaw=0
        lookPitch=.22
        if(stickF>.2||pressed.has('KeyW')||pressed.has('ArrowUp'))stepFPV(0)
        else stopWalking()
      }else if(changedGround||previous!==me.apple||oldSkin!==me.body?.peel){
        climbBlend=null
        stopWalking()
        if(!me.flight)aimForward(previous===undefined)
        if(fromTrunk&&me.body?.ground){lookYaw=0;lookPitch=-.16}
      }
    }
    arena.classList.add('drag')
    el('status').textContent='● ÜHENDATUD · '+state.players.length+'/8'
    el('score').textContent=String(me.score).padStart(3,'0')
    el('score').style.color=colors[id]
    const rank=el('rank')
    const summary=state.players.map(p=>p.id+':'+playerName(p)+':'+p.score+':'+p.length+':'+!!p.bee).join('|')
    if(rank.lastSummary!==summary){
      rank.lastSummary=summary
      rank.replaceChildren(...state.players.map(p=>{
        const item=document.createElement('span')
        item.style.color=colors[p.id]
        item.textContent=(p.bee?'🐝 ':'■ ')+playerName(p)+(p.id===id?' (sina)':'')+' '+p.score+(p.bee?' · mesilane':' · '+tailLength(p)+' lüli')
        return item
      }))
    }
    for(const name of ['near','far','back','view'])el(name).hidden=!inside||(fpv&&name!=='back')
    el('skin').hidden=!inside
    el('eat').hidden=!(fpv&&skin)
    el('release').hidden=!me.hanging||state.ages[me.apple]!==null
    el('release').textContent=touchUI?'Lase lahti':'Tühik · lase lahti'
    if(skin)el('back').hidden=false
    el('hint').textContent=skin?(fpv?'WASD · roni koorel  /  Sihi kuubikut ja vajuta tühikut  /  R · vaata alla':'B · naase õunakoorele'):fpv?(me.falling?'Kukud…':(freeMouse?'Liiguta hiirt':'Lohista vaatamiseks')+' · WASD liigub · M vahetab hiirerežiimi'):inside?(me.falling?'Kukud…':'Lohista õuna pööramiseks · Q/E liigub sügavuti · V vahetab vaadet'):(me.path.length?'Ronid mööda oksi…':'Lohista puu pööramiseks · Klõpsa oksal või õunal · R taastab eestvaate')
    if(editing)el('hint').textContent='Enter avaldab sõnumi · Esc või klõps tahvlist väljaspool sulgeb'
    const i=riding(me)
    showFallTimer(state.timers?.[i])
    if(i>=0&&state.ages[i]!==null){
      if(flying(i)){stopWalking();el('hint').textContent='Õun kukub koos ussiga…'}
      el('back').textContent=fpv?'E · Maapinnale':'Maapinnale'
      if(fpv&&!flying(i))el('hint').textContent+=' · E väljub maapinnale'
    }else el('back').textContent='↩ Puule'
    el('mode').textContent=skin?'ÕUNAKOOR · ALLES '+(cells.length-state.gone[me.body.peel].length):inside?'KIHT '+(me.pos[2]+3)+'/5 · ALLES '+(cells.length-state.gone[me.apple].length):'ÕUNAPUU'
    if(i<0)el('mode').textContent='ÕUNAPUU '+(me.tree+1)+' / '+grove.length
    if(fpv&&me.body?.limb===1&&me.body.along<.4){
      el('back').hidden=false
      el('back').textContent='E · Maapinnale'
      el('hint').textContent='E · mine maapinnale  /  W · roni üles'
    }
    if(me.body?.ground){
      el('mode').textContent=me.body.bridge?'SILD':'MAAPIND'
      el('hint').textContent=fpv?'Liigu vastu õuna alumist plokki, et süüa · Tüvelt saad üles ronida':'B · liigu maapinnal ussi vaates'
    }
    if(i>=0)el('mode').textContent+=(state.ages[i]===null?' · KINNITUS '+World.anchors.filter(k=>!state.gone[i].includes(k)).length+'/3':flying(i)?' · KUKUB':' · MAAS')
    if(i>=0&&state.ages[i]===null)el('mode').textContent+=' · SÜDAMIK '+World.core.filter(k=>!state.gone[i].includes(k)).length+'/3'
    if(touchUI){
      el('eat').textContent='Hammusta'
      if(!el('back').hidden)el('back').textContent=el('back').textContent.replace('E · ','')
      if(!flying(i))el('hint').textContent=fpv?'Liigu vasaku kangiga · Vaata paremal lohistades':inside?'Lohista õuna pööramiseks · FPV abil saad liikuda':'Lohista puud või puuduta õuna'
    }
    const swimming=inRiver()
    if(onIce()){
      el('mode').textContent='JÄÄ'
      if(fpv)el('hint').textContent='Jää on libe · peatumiseks vabasta suund veidi varem'
    }
    el('dive').hidden=!fpv||!swimming||belowIce()
    if(swimming){
      const action=me.body.diving?'Pinnale':'Sukeldu'
      el('dive').textContent=(touchUI?'':'Tühik · ')+action
      el('mode').textContent=me.body.x[1]>318?'VEE ALL':'JÕGI'
      if(weather.winter&&(!swimming.open||me.body.x[0]>=World.iceEdge)){
        el('mode').textContent=belowIce()?'JÄÄ ALL':'JÄÄAUK'
        el('hint').textContent=belowIce()?'Pinnale pääsed idas kose juures · uju mööda jõge paremale kaardiservale':'Kose juures on vaba vesi · '+action
      }else if(fpv)el('hint').textContent=(touchUI?'Uju kangiga':'WASD · uju')+' · Vool kannab läände'
    }
    if(cave?.touch){
      el('mode').textContent='KOOBAS'
      el('hint').textContent='Üks puudutus = üks samm · Hoia noolt, et liikuda pidevalt.'
    }
    if(me.apple<0&&!me.flight&&!cave)el('mode').textContent+=' · '+Math.round(-6+weather.thaw*20)+' °C'
    if(me.trailing)el('mode').textContent+=' · ÕUNAS '+me.trailing.cells.length+' LÜLI'
    if(me.exposed)el('mode').textContent+=' · VÄLJAS '+me.exposed.length+' LÜLI'
    if(state.hedgehogs?.some(h=>h.target===id)){
      el('mode').textContent='SIIL JÄLITAB SIND!'
      el('hint').textContent=me.exposed?'Siil jahib su saba! Liigu sügavamale õuna sisse':'Põgene puu või õuna otsa'
    }
    if(me.hanging){
      el('mode').textContent=swingGuide()
      el('hint').textContent=fpv?'Kiigu vaatesuunas · Vaata üles või alla ja liigu edasi, et muuta pikkust':'A/D ja Q/E kiigutavad · ↑/↓ muudab pikkust'
    }else if(me.flight){
      el('mode').textContent='LEND'
      el('hint').textContent='Uss haarab kinni oksast, tüvest või õunast'
    }else if(me.falling)el('mode').textContent='KUKUD'
    updateBeeView()
    if(me.bee){
      el('mode').textContent=me.course?'LENNURADA':'MESILANE'
      el('release').hidden=!fpv||me.bloom==null
      el('release').textContent=(touchUI?'':'Tühik · ')+'Maandu õiele'
      el('hint').textContent=me.nectar>=World.nectarCapacity?'Koorem täis · Lenda kaardil märgitud taru lennuava juurde':
        weather.thaw<=.35?'Õied avanevad lume sulades':'Lenda madalalt õie juurde ja vali „Maandu õiele“'
      if(me.course)el('hint').textContent='Lenda läbi kuldse rõnga · Sinised näitavad järgmist lõiku'
      else if(BeeCourse.near(me))el('hint').textContent='Lennurada · '+BeeCourse.gates.length+' rõngast'+(me.courseBest?' · Rekord '+courseTime(me.courseBest):'')
      else if(!me.nectar)el('hint').textContent+=' · Lennurada on 1. puu lipuga tarus'
      if(fpv&&!touchUI)el('hint').textContent+=' · Q/E täisroll · X surmasõlm'
    }else if(fpv&&World.atHive(me))el('hint').textContent='Tarus on '+(state.honey||0)+' ühikut mett · Mesilaseks saamiseks tee kolm täispööret'
  }
  ws.onclose=e=>{
    if(combDialog.open)combDialog.close()
    if(flowerDialog.open)flowerDialog.close()
    window.rallyUI?.close()
    window.chessTable?.close()
    closePaper()
    if(!me?.bee||e.code===4001)stopWalking()
    if(e.code===4001){
      el('status').textContent='Uss on teises aknas'
      me=null
      return
    }
    el('status').textContent=e.code===4000?'Puu täis':'Ühendan…'
    setTimeout(connect,me?.bee&&e.code!==4000?400:2000)
  }
}
connect()
el('near').onclick=()=>send('d4')
el('far').onclick=()=>send('d5')
let targetBlock=null
function exitFruit(){
  if(me.body?.limb===1){send('down');return}
  const i=riding(me)
  if(i>=0&&state.ages[i]!==null){
    if(flying(i))return
    if(!fpv)el('fpv').click()
    send('ground')
  }else send('back')
}
el('back').onclick=exitFruit
el('skin').onclick=()=>{
  if(!fpv)el('fpv').click()
  send('peel')
}
el('release').onclick=releaseSwing
function releaseSwing(){
  if(me?.bee){
    if(fpv&&me.bloom!=null){stopWalking();send('flower:'+me.bloom)}
    return
  }
  if(!me?.hanging)return
  stopWalking()
  send('release')
}
function onIce(){return weather.winter&&inChannel()&&!inRiver()}
function inRiver(){
  const water=inChannel()
  return water&&(!weather.winter||water.open||me.body.iceSwim)
}
function belowIce(){return weather.winter&&me.body?.iceSwim&&!inChannel()?.open}
function inChannel(){
  return !me?.bee&&me?.body?.ground&&!me.body.bridge&&!me.flight&&!me.falling&&me.apple<0&&World.riverAt(me.body.x[0],me.body.x[2])
}
el('dive').onclick=()=>{if(inRiver())send('dive')}
el('eat').onclick=()=>{
  if(!targetBlock||me?.body?.peel===undefined)return
  stopWalking()
  send('bite:'+targetBlock.k+':'+targetBlock.dir.join(','))
}
window.addEventListener('keydown',e=>{
  if(me?.comb){
    if(e.code==='Space'){
      e.preventDefault()
      if(!e.repeat)pressComb()
    }
    return
  }
  if(me?.flower){
    if(/^Digit[1-5]$/.test(e.code)&&!e.repeat)pickDrop(Number(e.code.slice(-1))-1)
    if(e.code==='Space')e.preventDefault()
    return
  }
  if(cave&&e.code==='Escape'){leaveCave();return}
  if(window.rallyUI?.open||window.chessTable?.open)return
  if(e.code==='KeyF'&&!e.repeat&&World.nearRally(me)){window.rallyUI?.enter();return}
  if(e.code==='Escape'&&window.chessTable?.playing){window.chessTable.close();return}
  if(e.code==='KeyF'&&!e.repeat&&World.nearChess(me)){window.chessTable?.enter();return}
  if(editing){if(e.key==='Escape')closePaper();return}
  if(e.code==='Space'&&(me?.bee||me?.hanging)){
    e.preventDefault()
    if(!e.repeat)releaseSwing()
    return
  }
  if(fpv&&me?.bee&&e.code==='KeyF'){
    if(!e.repeat)toggleCourse()
    return
  }
  if(fpv&&me?.bee&&e.code==='KeyG'){
    if(!e.repeat)landOnGrass()
    return
  }
  if(fpv&&me?.bee&&stuntKeys[e.code]){
    if(!e.repeat)flyStunt(stuntKeys[e.code])
    return
  }
  if(fpv&&me?.bee&&e.code==='KeyV'){
    if(!e.repeat)toggleBeeView()
    return
  }
  if(e.code==='KeyB'&&!e.repeat){el('fpv').click();return}
  if(fpv&&me&&e.code==='KeyE'&&(me.body?.limb===1||riding(me)>=0&&state.ages[riding(me)]!==null)){
    if(!e.repeat)exitFruit()
    return
  }
  if(fpv&&me){
    if(e.code==='Space'){
      e.preventDefault()
      if(!e.repeat&&inRiver())send('dive')
      else if(!e.repeat&&me.body?.peel!==undefined)el('eat').click()
      return
    }
    if(e.code==='KeyP'&&!e.repeat){
      if(me.apple>=0)send('peel')
      else if(me.body?.peel!==undefined)send('back')
    }
    if(e.code==='KeyM'&&!e.repeat)el('mouseMode').click()
    if(e.code==='KeyR')aimForward()
    if(e.code==='Escape')el('fpv').click()
    const keys=['KeyW','ArrowUp','KeyS','ArrowDown','KeyA','ArrowLeft','KeyD','ArrowRight']
    const index=keys.indexOf(e.code)
    if(index>=0){
      e.preventDefault()
      if(!e.repeat){pressed.add(e.code);held=e.code;if(cave)cave.tap=e.code;stepFPV(index>>1)}
    }
    return
  }
  if(me?.hanging){
    const drive={KeyA:[-1,0],ArrowLeft:[-1,0],KeyD:[1,0],ArrowRight:[1,0],KeyQ:[0,-1],KeyE:[0,1]}[e.code]
    if(drive){e.preventDefault();send('swing:'+drive.map(v=>v*1000).join(','));return}
  }
  const d=['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','KeyQ','KeyE','KeyD','KeyS','KeyA','KeyW'].indexOf(e.code)
  if(d>=0){e.preventDefault();send('d'+(d>=6?d-6:d))}
  if(e.code==='KeyV'&&!e.repeat)el('view').click()
  if(e.code==='KeyR')resetView()
  if(e.code==='Escape')send('back')
})
function setup(){
  createCanvas(arena.clientWidth,arena.clientHeight).parent(arena)
  pixelDensity(1)
  frameRate(fpv?60:25)
  new ResizeObserver(()=>resizeCanvas(arena.clientWidth,arena.clientHeight)).observe(arena)
}
let treeYaw=-.16,treePitch=-.12,targets=[]
let yaw=-.48,pitch=.29,drag=null,mode=0
function resetView(){
  if(fpv)return aimForward()
  if(me?.apple<0){treeYaw=0;treePitch=0}
  else {yaw=0;pitch=0}
}
el('reset').onclick=resetView
el('reset').title='Eestvaade (R)'
let chaseBee=false
const stuntKeys={KeyQ:'left',KeyE:'right',KeyX:'loop'}
const stuntButtons={left:el('rollLeft'),right:el('rollRight'),loop:el('loopBee')}
function flyStunt(kind){
  if(fpv&&me?.bee&&!me.flower&&!me.comb&&!me.stunt)send('stunt:'+kind)
}
for(const [kind,button] of Object.entries(stuntButtons))button.onclick=()=>flyStunt(kind)
const beeViewButton=el('beeView')
const grassButton=el('landGrass')
grassButton.textContent=(touchUI?'':'G · ')+'Maandu murule'
function landOnGrass(){
  if(!fpv||!World.canLandBee(me))return
  stopWalking()
  send('landBee')
}
grassButton.onclick=landOnGrass
const courseButton=el('courseButton')
let quitUntil=0
function toggleCourse(){
  if(!fpv||!me?.bee||(!me.course&&!BeeCourse.near(me)))return
  const now=performance.now()
  if(me.course&&now>=quitUntil){
    quitUntil=now+2500
    updateBeeView()
    return
  }
  quitUntil=0
  stopWalking()
  send(me.course?'course:quit':'course:start')
}
courseButton.onclick=toggleCourse
function updateBeeView(){
  for(const button of Object.values(stuntButtons)){
    button.hidden=!touchUI||!fpv||!me?.bee||!!me.flower||!!me.comb
    button.disabled=!!me?.stunt
  }
  courseButton.hidden=!fpv||(!me?.course&&!BeeCourse.near(me))
  if(!me?.course)quitUntil=0
  const action=quitUntil>performance.now()?'Kinnita katkestus':'Katkesta'
  courseButton.textContent=(touchUI?'':'F · ')+(me?.course?action:'Alusta lendu')
  grassButton.hidden=!fpv||!!me?.course||!World.canLandBee(me)
  beeViewButton.hidden=!fpv||!me?.bee
  beeViewButton.textContent=(touchUI?'':'V · ')+(chaseBee?'Silmavaade':'Jälitusvaade')
}
function toggleBeeView(){
  if(!fpv||!me?.bee||me.flower||me.comb)return
  chaseBee=!chaseBee
  updateBeeView()
}
beeViewButton.onclick=toggleBeeView
el('view').onclick=()=>{
  mode=(mode+1)%3
  el('view').textContent='Vaade · '+['3D','Röntgen','Kiht'][mode]
}
arena.onpointerdown=e=>{
  if(editing){closePaper();return}
  if(fpv&&freeMouse&&e.button===0&&document.pointerLockElement===arena){clickBoard(e);return}
  if(!me||!origin||drag||fpv&&freeMouse&&e.pointerType==="mouse")return
  const tree=me.apple<0||!!me.hanging
  drag={lookYaw,lookPitch,x:e.clientX,y:e.clientY,yaw:tree?treeYaw:yaw,pitch:tree?treePitch:pitch,id:e.pointerId,tree}
  arena.setPointerCapture(e.pointerId)
}
arena.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(dx,dy)<5)return
  drag.moved=true
  if(fpv){
    lookYaw=drag.lookYaw+dx*.012
    lookPitch=constrain(drag.lookPitch+dy*.012,-HALF_PI,HALF_PI)
  }else if(drag.tree){
    treeYaw=drag.yaw+dx*.009
    treePitch=drag.pitch-dy*.009
  }else{
    yaw=drag.yaw+dx*.012
    pitch=drag.pitch-dy*.012
  }
}
arena.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return
  if(fpv&&!drag.moved&&e.button===0)clickBoard(e)
  if(!fpv&&!drag.moved&&drag.tree&&me.apple<0){
    const rect=arena.getBoundingClientRect()
    const x=(e.clientX-rect.left-origin[0])/unit,y=(e.clientY-rect.top-origin[1])/unit
    const hit=targets.find(t=>Math.hypot(t.x-x,t.y-y)<t.r)
    if(hit)send(hit.ground?'g'+ends.indexOf(hit.id):'n'+hit.id)
  }
  drag=null
}
arena.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null}
function worm(x,y,r,c,hasCrown,ruby,sapphire,emerald,diamond){
  noStroke();fill('#09233a');circle(x,y,r*2.35)
  fill(c);circle(x,y,r*2)
  for(const a of [-.38,.38]){
    fill('white');circle(x+r*a,y-r*.2,r*.66)
    fill('#132339');circle(x+r*a+r*.05,y-r*.19,r*.36)
  }
  stroke('#17323b');strokeWeight(r*.12);noFill();arc(x,y+r*.24,r*.66,r*.48,0,PI)
  if(hasCrown){
    push()
    translate(x,y)
    scale(r)
    fill('#ffce40');stroke('#854211');strokeWeight(.08)
    beginShape()
    for(const [u,v] of [[-.7,-1.45],[-.3,-1.12],[0,-1.7],[.3,-1.12],[.7,-1.45],[.55,-.75],[-.55,-.75]])vertex(u,v)
    endShape(CLOSE)
    if(diamond){noStroke();fill('#f5ffff');quad(0,-2,-.18,-1.77,0,-1.56,.18,-1.77)}
    if(emerald){noStroke();fill('#0cfa79');circle(0,-1.47,.24)}
    if(sapphire){noStroke();fill('#32bfff');for(const u of [-.41,.41])circle(u,-1,.22)}
    if(ruby){noStroke();fill('#ed1038');circle(0,-1.05,.36)}
    pop()
  }
}
// Display the server's branch graph in three dimensions. Each pair of
// limbs fans out at a different angle around the trunk.
const {joints,radii}=World
const mix3=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const delta3=(a,b)=>a.map((v,i)=>v-b[i])
const add3=(a,b)=>a.map((v,i)=>v+b[i])
const cross3=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
const norm3=v=>v.map(n=>n/Math.hypot(...v))
function blendSeason(cold,warm,t=1-weather.snow){
  if(t<=0)return cold
  if(t>=1)return warm
  const rgb=[1,3,5].map(i=>{
    const a=parseInt(cold.slice(i,i+2),16),b=parseInt(warm.slice(i,i+2),16)
    return Math.round(a+(b-a)*t)
  })
  return 'rgb('+rgb.join(',')+')'
}
const frostLeaves=['#598497','#f5fbff','#c6e1ef','#86b0bd','#effbff','#4c7982']
const springLeaves=['#126054','#10816a','#369556','#60b355','#218253','#1c7046']
let leafPaint=frostLeaves
function springPalette(){
  leafPaint=frostLeaves.map((color,i)=>blendSeason(color,springLeaves[i]))
  cliffMesh=null
}

// Stable meadow patches let every visitor see the same flowers open.
const flowerBeds=[]
// Suspend two nests from the lower limbs, clear of the apples at their tips.
const hives=[[BeeCourse.hiveTree,BeeCourse.hiveNode],[2,4]].map(([tree,node])=>({
  tree,anchor:mix3(joints[node],joints[node+1],.32)
}))
const longHive={tree:1,anchor:delta3(add3(World.hiveBase,[0,-60,0]),grove[1])}
hives.push(longHive)
function hiveDoor(hive,origin){
  return add3(hiveTop(hive,origin),hive===longHive?[0,40,28]:[0,33,22])
}
function drawLongHive(top,surface){
  function box(x,y,z,w,h,d,front,side,lid){
    const corners=[-1,1].flatMap(b=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(
      ([a,c])=>add3(top,[x+a*w/2,y+b*h/2,z+c*d/2])))
    const face=(ids,color)=>surface(ids.map(i=>corners[i]),color)
    face([0,1,2,3],lid)
    face([7,6,5,4],side)
    face([0,4,5,1],front)
    face([2,6,7,3],front)
    face([1,5,6,2],side)
    face([3,7,4,0],side)
  }
  for(const x of [-46,46])for(const z of [-17,17])
    box(x,52,z,9,16,9,'#89512e','#61391e','#b17a43')
  for(let i=0;i<4;i++)
    box(0,12+i*10,0,112,10,48,i%2?'#e59b36':'#ffc455','#b87329','#ffda86')
  box(0,48,0,118,4,52,'#965225','#753d22','#c27c38')
  box(0,4,0,126,8,60,'#347777','#245659','#69aaa1')
  surface([[-16,37,25],[16,37,25],[16,43,25],[-16,43,25]].map(p=>add3(top,p)),'#301d14')
  box(0,45,33,41,3,18,'#94522d','#713d22','#f7ca78')
}
function hiveTop(hive,origin){
  if(hive===longHive)return add3(delta3(grove[hive.tree],origin),hive.anchor)
  return add3(delta3(grove[hive.tree],origin),sway(hive.anchor))
}
function drawHives(origin,visible,surface,onlyTree){
  for(const hive of hives){
    if(onlyTree!==undefined&&hive.tree!==onlyTree)continue
    const top=hiveTop(hive,origin)
    if(hive===longHive){
      if(visible(add3(top,[0,30,0]),78))drawLongHive(top,surface)
      continue
    }
    if(!visible(add3(top,[0,10,0]),70))continue
    const ring=(y,r)=>Array.from({length:12},(_,i)=>
      add3(top,[r*Math.cos(i*Math.PI/6),y,r*Math.sin(i*Math.PI/6)]))
    if(hive===hives[0]){
      const flag=(x,y)=>add3(top,[x,y,1])
      surface([flag(0,5),flag(3,5),flag(3,-39),flag(0,-39)],'#653a23')
      for(let u=0;u<6;u++)for(let v=0;v<4;v++){
        const a=u*7,b=v*7-39
        surface([flag(a,b),flag(a+7,b),flag(a+7,b+7),flag(a,b+7)],(u+v)%2?'#171936':'#fff7db')
      }
    }
    let prev=ring(0,4)
    for(const [y,r,color] of [[15,5,'#80502b'],[19,12,'#ffc460'],[24,15,'#eba037'],
      [26,14,'#ad621e'],[31,18,'#ffb842'],[35,16,'#cf7822'],[37,15,'#a85b1e'],
      [41,16,'#ffb842'],[46,12,'#e28a29'],[48,10,'#ad621e'],[53,0,'#ffb842']]){
      const next=ring(y,r)
      for(let i=0;i<12;i++){
        const j=(i+1)%12
        surface([prev[i],prev[j],next[j],next[i]],color)
      }
      prev=next
    }
    for(const [r,z,color] of [[6,18.3,'#894517'],[4.4,18.8,'#301d14']]){
      surface(Array.from({length:12},(_,i)=>add3(top,[r*Math.cos(i*Math.PI/6),33+r*Math.sin(i*Math.PI/6),z])),color)
    }
  }
}
function hiveFlight(flowers,time,phase,door){
  if(!door)return beeFlight(flowers,time,phase)
  const t=(time+phase)%24
  if(t<12)return beeFlight(flowers,t,0)
  const home=beeFlight(flowers,0,0)
  const u=Math.min(1,(t-12)/5,(24-t)/5)
  const pos=mix3(home,door,u*u*(3-2*u))
  const arc=Math.sin(Math.PI*u)**2
  // Approach the entrance from the front and return along a different curve.
  return add3(pos,[(t<18?24:-24)*arc,-18*arc,65*arc])
}
function meadowBeds(){
  flowerBeds.push(...World.meadow())
  for(const hive of hives){
    const [x,,z]=add3(grove[hive.tree],hive.anchor)
    const distance=bed=>Math.hypot(bed.x-x,bed.z-z)
    const nearby=flowerBeds.filter(b=>distance(b)<260&&b.z>z+30)
    nearby.sort((a,b)=>distance(a)-distance(b)).slice(0,4).forEach((bed,i)=>{
      bed.hive=hive
      bed.departure=i*6+hive.tree
    })
  }
}
// Each stop lasts three seconds, including a short pause for nectar.
function beeFlight(flowers,time,phase){
  const step=time/3+phase*5,leg=Math.floor(step)
  const t=Math.max(0,(step-leg-.3)/.7),ease=t*t*(3-2*t)
  const arc=Math.sin(Math.PI*t)**2
  // Ease new destinations away from the first flower as their petals unfold.
  function stop(i){
    const flower=flowers[i%4],start=flowers[0].point
    if(!flower)return start
    const f=Math.min(1,flower.bloom*3)
    return start.map((v,k)=>v+(flower.point[k]-v)*f)
  }
  const a=stop(leg),b=stop(leg+1)
  const [x,y,z]=a.map((v,k)=>v+(b[k]-v)*ease)
  const angle=phase+leg%4*2.4+t*2
  return [x+6*arc*Math.cos(angle),y-1.9-arc*(13+2*Math.sin(angle)),z+6*arc*Math.sin(angle)]
}
function drawBee(flowers,time,phase,surface,door,visible){
  const [x,y,z]=hiveFlight(flowers,time,phase,door)
  if(!visible([x,y,z],7))return
  const ahead=hiveFlight(flowers,time+.04,phase,door)
  beeModel([x,y,z],Math.atan2(ahead[2]-z,ahead[0]-x),time,phase,surface)
}
function stuntAngle(player,now){
  const trick=player.stunt
  if(!trick)return 0
  const start=player===me&&flightGap?flightGap.start:state?.received
  const fraction=Math.max(0,Math.min(1,(now-(start??now))/BeeFlight.tickMs))
  const t=Math.max(0,trick.tick-1+fraction)/trick.total
  return 2*Math.PI*(trick.kind==='loop'?t:(trick.kind==='left'?-1:1)*t*t*(3-2*t))
}
function drawPlayerBee(player,center,time,surface,heading=player.look?.[0]||0){
  const loop=player.stunt?.kind==='loop'
  const angle=stuntAngle(player,performance.now())
  if(loop)heading=player.stunt.yaw
  const [dx,,dz]=surfaceAxes(player.body,heading,0,null)[2]
  const tilt=Math.max(-.87,Math.min(.87,(player.airVelocity?.[1]||0)*.045))
  const slip=dot3(player.airVelocity||[0,0,0],[-dz,0,dx])
  const roll=player===me?beeRoll:Math.max(-.8,Math.min(.8,-slip*.058))
  // Near the grass the flight point represents clearance below the bee's belly.
  const y=player===me&&fpv?center[1]:(player.body.x?.[1]??center[1])
  const skim=grassSkim(y)
  const size=4-3*skim
  const lift=1.75*size*Math.max(0,Math.min(1,(y-269)/12))
  beeModel(add3(center,[0,-lift,0]),Math.atan2(dz,dx),time,player.id,surface,size,loop?-angle:tilt,player,loop?0:roll+angle)
}
function beeModel([x,y,z],yaw,time,phase,surface,size=1,tilt=0,player,roll=0){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const cosTilt=Math.cos(tilt),sinTilt=Math.sin(tilt)
  const cosRoll=Math.cos(roll),sinRoll=Math.sin(roll)
  const point=(u,vertical,side)=>{
    const h=vertical*cosRoll+side*sinRoll,v=side*cosRoll-vertical*sinRoll
    const along=u*cosTilt-h*sinTilt
    return [x+size*(c*along-s*v),y+size*(u*sinTilt+h*cosTilt),z+size*(s*along+c*v)]
  }
  const dark='#342520',gold='#ffbf19'
  const ring=(u,r)=>Array.from({length:6},(_,i)=>point(u,r*Math.sin(i*Math.PI/3),r*Math.cos(i*Math.PI/3)))
  let prev=ring(-3.8,.15)
  for(const [u,r,paint] of [[-2.6,1.3,dark],[-1.4,1.8,gold],[-.3,1.9,dark],[1.3,1.7,gold],[2.5,1.3,dark],[3.1,.1,dark]]){
    const next=ring(u,r)
    for(let i=0;i<6;i++){
      const j=(i+1)%6
      surface([prev[i],prev[j],next[j],next[i]],paint)
    }
    prev=next
  }
  const resting=player?.flower||player?.comb
  const flap=resting ? .18 : .62+.5*Math.sin(time*47+phase)
  for(const side of [-1,1]){
    if(player){
      // Bright eyes and feelers distinguish player bees from meadow visitors.
      const eye=(u,h)=>point(2.5+u,-.46+h,side*(1.12-.65*u))
      const disk=(r,offset)=>Array.from({length:8},(_,i)=>
        eye(offset+r*Math.cos(i*Math.PI/4),r*Math.sin(i*Math.PI/4)))
      surface(disk(.58,0),'#fff8df')
      surface(disk(.32,.14).map(([a,b,d])=>[a-s*side*.3,b,d+c*side*.3]),'#1d1921')
      surface([point(2,-1,.52*side),point(2.32,-1,.52*side),
        point(3.32,-2.62,1.26*side),point(3.05,-2.62,1.26*side)],dark)
      const tip=(u,h)=>point(3.18+u,-2.65+h,1.26*side)
      surface([tip(-.32,0),tip(0,-.32),tip(.32,0),tip(0,.32)],gold)
    }
    const wing=(u,r)=>point(u,-1.3-r*Math.sin(flap),side*(.6+r*Math.cos(flap)))
    surface([wing(.8,0),wing(.5,3),wing(-1,4.4),wing(-2.5,3.8),wing(-2.4,2),wing(-.6,0)],'#def7ff')
  }
}
function drawFlowers(origin,eye,visible,paintFace,time){
  if(weather.thaw<=.26)return
  if(!flowerBeds.length)meadowBeds()
  const clamp=t=>Math.max(0,Math.min(1,t))
  const empty=new Set(state?.pickedBeds)
  for(const bed of flowerBeds){
    const x=bed.x-origin[0],z=bed.z-origin[2],y=290-origin[1]
    if(weather.thaw<=bed.birth)continue
    const inView=Math.abs(x-eye[0])<=350&&Math.abs(z-eye[2])<=350&&visible([x,y-9,z],55)
    // A bee may be at its nest while its flowers are behind the camera.
    if(!inView&&!bed.hive)continue
    const surface=inView?paintFace:()=>{}
    const flowers=bed.hive||bed.phase<1.6||bed.birth<.275?[]:null
    for(let i=0;i<4;i++){
      const a=bed.phase+i*2.4
      const u=x+i*7*Math.cos(a),v=z+i*7*Math.sin(a)
      const growth=World.flowerGrowth(bed,i)
      if(!growth)continue
      const h=(16+5*Math.sin(a))*growth
      const tip=u+growth*1.6*Math.sin(time*1.5+a),top=y-h
      const side=(eye[0]-u)/Math.max(1,Math.hypot(eye[0]-u,eye[2]-v))
      const front=(eye[2]-v)/Math.max(1,Math.hypot(eye[0]-u,eye[2]-v))
      const stem=(xx,yy,r)=>[xx+r*front,yy,v-r*side]
      surface([stem(u,y,-.55),stem(u,y,.55),stem(tip,top,.45),stem(tip,top,-.45)],'#397448')
      for(const s of [-1,1])surface([stem(u,y-h*.18,0),stem(u,y-h*.42,s*3*growth),stem(u,y-h*.68,s*7*growth),stem(u,y-h*.36,s*1.1*growth)],s<0?'#62b451':'#97cd54')
      const bloom=clamp((growth-.45)/.55)
      if(!bloom)continue
      const center=[tip,top,v]
      const tilt=.45+.18*Math.sin(a)
      const petal=(t,r,lift)=>{
        const across=Math.sin(t)*r,along=Math.cos(t)*r
        const reach=along*Math.cos(tilt)+lift*Math.sin(tilt)
        return [tip+(reach*Math.cos(a)-across*Math.sin(a))*bloom,
          top+(along*Math.sin(tilt)-lift*Math.cos(tilt))*bloom,
          v+(reach*Math.sin(a)+across*Math.cos(a))*bloom]
      }
      for(let j=0;j<5;j++){
        const t=a+j*Math.PI*2/5
        surface([center,petal(t-.56,3,1),petal(t,5,1.4),petal(t+.56,3,1)],bed.color)
      }
      surface(Array.from({length:6},(_,j)=>petal(j*Math.PI/3,1.9,1.8)),empty.has(bed.id)?'#895733':me?.bee?'#fff589':'#ff912e')
      if(flowers)flowers.push({point:petal(0,0,1.8),bloom})
    }
    if(flowers?.length){
      const door=bed.hive&&hiveDoor(bed.hive,origin)
      drawBee(flowers,time,bed.departure??bed.phase,paintFace,door,visible)
    }
  }
}

const treeMesh=[],distantMesh=[]
function branch(a,b,r,s){
  const axis=norm3(b.map((v,i)=>v-a[i]))
  const u=norm3(cross3(axis,Math.abs(axis[2])>.94?[1,0,0]:[0,0,1]))
  const v=cross3(axis,u)
  const ring=(p,r)=>Array.from({length:12},(_,i)=>{
    const t=i*Math.PI/6
    return p.map((c,j)=>c+r*(u[j]*Math.cos(t)+v[j]*Math.sin(t)))
  })
  let prev=ring(a,r)
  const first=prev
  for(let k=1;k<=6;k++){
    const next=ring(mix3(a,b,k/6),r+(s-r)*k/6)
    for(let i=0;i<12;i++){
      const j=(i+1)%12
      treeMesh.push({poly:[prev[i],prev[j],next[j],next[i]],wood:i%3})
    }
    prev=next
  }
  treeMesh.push({poly:prev,wood:1})
  // Distant wood only needs one tapered span with six sides.
  for(let i=0;i<12;i+=2){
    const j=(i+2)%12
    distantMesh.push({poly:[first[i],first[j],prev[j],prev[i]],wood:i%3})
  }
  distantMesh.push({poly:prev,wood:1})
}
function makeTree(){
  randomSeed(77)
  for(let i=1;i<joints.length;i++){
    const a=joints[nodes[i][3]],b=joints[i]
    const [r,s]=radii(i)
    branch(a,b,r,s)
    if(i<3)continue
    for(let j=0;j<7;j++){
      const t=j*TWO_PI/7+random(-.3,.3)
      const tip=add3(b,[cos(t)*random(38,77),-random(18,60),sin(t)*random(38,77)])
      const mid=mix3(b,tip,.45)
      treeMesh.push({poly:[b,tip],twig:true})
      for(let k=0;k<6;k++){
        const c=mix3(mid,tip,k/5),a=t+(k%2?1:-1)*random(.7,1.4)
        const d=[cos(a)*34,random(-30,9),sin(a)*34],w=[-sin(a)*13,random(-9,9),cos(a)*13]
        const end=add3(c,d),m=mix3(c,end,.5)
        treeMesh.push({poly:[c,add3(m,w),end,m.map((x,i)=>x-w[i])],
          leaf:random([1,2,3,4,5,6])})
      }
    }
  }
  for(let i=0;i<8;i++){
    const t=i*PI/4
    branch([0,249,0],[cos(t)*115,290,sin(t)*115],20,3)
  }
  for(const [slot,n] of ends.entries()){
    const close=treeMesh.length,far=distantMesh.length
    branch(joints[n],add3(joints[n],[0,46,0]),3,2)
    for(const part of [...treeMesh.slice(close),...distantMesh.slice(far)])part.stem=slot
  }
  distantMesh.push(...treeMesh.filter(p=>p.leaf))
  for(const part of new Set([...treeMesh,...distantMesh])){
    const c=[0,1,2].map(i=>part.poly.reduce((sum,p)=>sum+p[i],0)/part.poly.length)
    part.center=c
    part.radius=17+Math.max(...part.poly.map(p=>Math.hypot(...delta3(p,c))))
  }
}
// Deform world positions only. Local voxel offsets and movement stay rigid.
let breezeTime=0
function sway([x,y,z]){
  const h=Math.max(0,(240-y)/500)
  const reach=Math.min(1,Math.hypot(x,z)/330)*Math.min(1,h*5)
  const t=breezeTime
  const wave=Math.sin(t*1.14)+.32*Math.sin(t*1.89+.6)
  const tip=Math.sin(t*1.56-x*.006+z*.004)
  return [x+8*h*h*wave+4*reach*tip,y+3*reach*tip,z+4*h*h*Math.sin(t*.92)+2*reach*wave]
}
function rock(i){
  return World.fruitRock(i,state.now+performance.now()-state.received,state.timers?.[i]?.deadline)
}
function windMesh(part,tree=me.tree){
  const poly=part.poly.map(sway)
  if(part.stem!==undefined){
    const shift=rock(tree*ends.length+part.stem)
    const top=joints[ends[part.stem]][1]
    for(const [i,v] of poly.entries()){
      const weight=Math.min(1,(part.poly[i][1]-top)/36)
      for(let j=0;j<3;j++)v[j]+=weight*shift[j]
    }
  }
  if(part.leaf){
    const [x,,z]=part.poly[0]
    const phase=breezeTime*3.4+x*.044-z*.023
    for(let i=1;i<4;i++){
      const weight=i===2?1:.5
      poly[i][1]+=weight*3*Math.sin(phase)
      poly[i][0]+=weight*2*Math.cos(phase*.83)
    }
  }
  return poly
}
function riding(p){return p.body?.peel??p.apple}
function flying(i){
  return i>=0&&state.ages[i]!==null&&state.ages[i]<World.landingTime(i)
}
function appleOffset(i){
  const n=ends[i%ends.length],age=state.ages[i]
  if(age===null)return add3(delta3(sway(joints[n]),joints[n]),rock(i))
  const t=age+(performance.now()-state.received)/1000
  const flight=World.flightTime(i),height=World.groundY-2+(6-World.bottomLayer(new Set(state.gone[i])))*10-World.fruitCenter(i)[1]
  const bounce=Math.max(0,Math.min(1,(t-flight)/(.36*flight)))
  const y=t<flight?height*(t/flight)**2:height*(1-.0324*4*bounce*(1-bounce))
  const shift=state.releaseOffsets?.[i]||[0,0,0]
  return mix3(shift,[0,0,0],Math.min(1,t/flight)).map((v,k)=>k===1?v+y:v)
}
// Fragments use their own bottom face and no longer follow the moving stem.
function chunkOffset(i,chunk){
  const age=Math.max(0,chunk.age+(performance.now()-state.received)/1000)
  const floor=290-(chunk.bottom-3)*10-5
  return [0,Math.min(floor-World.fruitCenter(i)[1]-2,267.5*age*age),0]
}
function chunkGone(chunk){
  const present=new Set(chunk.blocks)
  return new Set(cells.filter(k=>!present.has(k)))
}
let preview=null
function flightPreview(player,snapshot){
  const source=player.apple
  if(!player.hanging||!player.launchVelocity||snapshot.ages[source]!==null)return null
  const x=World.launchPoint(source,player.pos,World.fruitRock(source,snapshot.now,snapshot.timers?.[source]?.deadline))
  const velocity=player.launchVelocity.slice()
  const path=[x.slice()]
  const available=i=>snapshot.ages[i]===null&&snapshot.gone[i].length<cells.length
  for(let step=1;step<=800;step++){
    const hit=World.flightStep(x,velocity,source,available,i=>snapshot.timers?.[i]?World.fruitRock(i,snapshot.now+step*10,snapshot.timers[i].deadline):null)
    if(hit||step%3===0)path.push(x.slice())
    if(hit)return {path,apple:hit.apple,tree:hit.tree,limb:hit.limb}
  }
  return null
}
function drawFlightPreview(ctx,project,scale=1){
  if(!preview)return
  const color=preview.tree!==undefined?'#67caff':preview.apple>=0?'#64ffd0':'#ffce60'
  ctx.save()
  ctx.lineCap='round'
  ctx.beginPath()
  let end=null
  for(const point of preview.path){
    const p=project(point)
    if(p){
      if(end)ctx.lineTo(p[0],p[1])
      else ctx.moveTo(p[0],p[1])
    }
    end=p
  }
  ctx.setLineDash([.1/scale,11/scale])
  ctx.strokeStyle='#071326cc';ctx.lineWidth=6/scale;ctx.stroke()
  ctx.strokeStyle=color;ctx.lineWidth=3.5/scale;ctx.stroke()
  if(end){
    ctx.setLineDash([])
    ctx.beginPath();ctx.arc(end[0],end[1],8/scale,0,TWO_PI)
    ctx.strokeStyle='#071326';ctx.lineWidth=5/scale;ctx.stroke()
    ctx.strokeStyle=color;ctx.lineWidth=2.5/scale;ctx.stroke()
  }
  ctx.restore()
}
const cropSize=grove.length*ends.length
function appleViews(slot){
  const views=[]
  const growth=state.growth?.[slot]
  if(growth!=null){
    const scale=.1+.9*growth
    const joint=joints[ends[slot%ends.length]]
    const offset=delta3(sway(joint),joint)
    offset[1]-=22*(1-scale)
    views.push({i:slot,scale,offset,growing:true})
  }
  for(const i of [slot,slot+cropSize]){
    if(i>=cropSize&&state.ages[i]==null)continue
    if(state.gone[i].length<cells.length)views.push({i,scale:1,offset:appleOffset(i)})
  }
  return views
}
function appleColor(v,growth){
  return growth==null?[252,55-v.y*3,67]:mix3([125,216,62],[252,45,65],growth).map(Math.round)
}
function orchard(){
  if(!treeMesh.length)makeTree()
  const ctx=drawingContext,queue=[]
  const project=([x,y,z])=>rotatePoint(x,y,z,treeYaw,treePitch,1)
  const screen=joints.map(p=>project(sway(p)))
  const beeTags=[]
  drawGhosts(grove[me.tree],p=>Math.hypot(...p)<565,
    (poly,paint)=>face(poly.map(project),paint),state.now+performance.now()-state.received,
    (center,player)=>{
      const [x,y]=project(center)
      if(Math.abs(x)*unit<width/2&&Math.abs(y)*unit<height/2)beeTags.push({player,x,y})
    },[-Math.sin(treeYaw)*Math.cos(treePitch),Math.sin(treePitch),Math.cos(treeYaw)*Math.cos(treePitch)])
  for(const player of state.players){
    if(!player.bee)continue
    const center=delta3(player.body.x,grove[me.tree])
    const [x,y]=project(center)
    if(Math.hypot(...center)>565||Math.abs(x)*unit>width/2||Math.abs(y)*unit>height/2)continue
    drawPlayerBee(player,center,breezeTime,(poly,paint)=>face(poly.map(project),paint))
    beeTags.push({player,x,y})
  }
  targets=[]
  function face(poly,color,lineWidth=0){
    queue.push({poly,color,lineWidth,z:poly.reduce((s,p)=>s+p[2],0)/poly.length})
  }
  drawHives(grove[me.tree],()=>true,(poly,paint)=>face(poly.map(project),paint),me.tree)
  drawFlowers(grove[me.tree],[0,0,0],()=>true,(poly,paint)=>face(poly.map(project),paint),(state.now+performance.now()-state.received)/1000)
  for(const part of treeMesh){
    const poly=windMesh(part).map(project)
    if(part.twig){face(poly,'#79503a',3);continue}
    if(part.leaf){face(poly,leafPaint[part.leaf-1]);continue}
    const [a,b,c]=poly
    const [nx,ny,nz]=norm3(cross3(b.map((x,i)=>x-a[i]),c.map((x,i)=>x-a[i])))
    if(nz<0)continue
    const l=.65+.26*nz-.3*ny-.15*nx+.04*part.wood
    face(poly,'rgb('+[185,101,54].map(v=>Math.round(v*l)).join(',')+')')
  }
  drawHedgehogs(grove[me.tree],(poly,color)=>face(poly.map(project),color),p=>Math.hypot(...p)<565)
  const offsets=corners.map(v=>project(v.map(x=>x*5)))
  const visible=dirs.map((d,i)=>({i,n:project(d)})).filter(f=>f.n[2]>.0001)
  ends.forEach((n,slot)=>{
    for(const {i,scale,offset,growing} of appleViews(me.tree*ends.length+slot)){
      const center=add3(add3(joints[n],[0,67,0]),offset)
      const [x,y,z]=project(center)
      if(!growing)targets.push({x,y,z,r:43,id:n,fruit:true,ground:state.ages[i]!==null})
      drawApple(center,new Set(growing?[]:state.gone[i]),scale,growing?state.growth[i]:null)
      if(!growing)for(const chunk of state.chunks?.[i]||[]){
        drawApple(add3(add3(joints[n],[0,67,0]),chunkOffset(i,chunk)),chunkGone(chunk))
      }
    }
  })
  function drawApple(center,gone,scale=1,growth=null){
    const size=10*scale
    const corners2=scale===1?offsets:offsets.map(v=>v.map(n=>n*scale))
    for(const v of voxels){
      if(gone.has(v.k))continue
      const p=project(add3(center,[v.x*size,(v.y-3)*size,v.z*size]))
      for(const f of visible){
        const [dx,dy,dz]=dirs[f.i],k=key(v.x+dx,v.y+dy,v.z+dz)
        if(shape.has(k)&&!gone.has(k))continue
        const [a,b,c]=f.n,l=.78+.18*c-.29*b-.16*a
        const rgb=v.skin?appleColor(v,growth):[255,206,117]
        face(sides[f.i].map(j=>add3(p,corners2[j])),'rgb('+rgb.map(t=>Math.round(t*l)).join(',')+')')
      }
    }
  }
  for(let i=0;i<screen.length;i++){
    const [x,y,z]=screen[i]
    targets.push({x,y,z,r:24,id:i})
    if(i)for(let k=1;k<10;k++){
      const [x,y,z]=mix3(screen[nodes[i][3]],screen[i],k/10)
      targets.push({x,y,z,r:15,id:i})
    }
  }
  for(const piece of state.scraps||[]){
    if(piece.space.startsWith('inside'))continue
    drawPiece(piece,grove[me.tree],(poly,color)=>face(poly.map(project),color),p=>Math.hypot(...p)<530)
  }
  for(const player of state.players)if(player.exposed&&player.tree===me.tree){
    drawGroundTail(player,grove[me.tree],(poly,color)=>face(poly.map(project),color),()=>true)
  }
  targets.sort((a,b)=>Number(!!b.fruit)-Number(!!a.fruit)||b.z-a.z)
  ctx.save()
  ctx.lineJoin='round'
  for(const {poly,color,lineWidth} of queue.sort((a,b)=>a.z-b.z)){
    ctx.beginPath()
    for(const [x,y] of poly)ctx.lineTo(x,y)
    ctx.fillStyle=ctx.strokeStyle=color
    ctx.lineWidth=lineWidth||.65
    if(!lineWidth){ctx.closePath();ctx.fill()}
    ctx.stroke()
  }
  ctx.restore()
  if(weather.winter)orchardSnow(ctx,breezeTime)
  for(const {player,x,y} of beeTags)nameTag(player,x,y-34)
  drawFlightPreview(ctx,p=>project(delta3(p,grove[me.tree])),unit)
  for(const p of state.players.filter(p=>p.tree===me.tree&&(!p.body?.ground||p.flight)&&(p.apple<0||p.hanging||flying(p.apple))).sort((a,b)=>(a.id===id)-(b.id===id))){
    const a=screen[p.node],b=screen[p.path[0]]||a
    const pos=p.body?.x
    const [x,y]=p.apple>=0?project(add3(add3(World.fruitCenter(p.apple),appleOffset(p.apple)),[p.pos[0]*10,(p.pos[1]-3)*10,p.pos[2]*10])):
      pos?project(p.flight?delta3(pos,grove[me.tree]):p.body.peel===undefined?sway(pos):add3(pos,appleOffset(p.body.peel))):mix3(a,b,p.progress)
    const path=tails.get(p.id).path
    for(let i=path.length-1;i>0;i--){
      const [u,v]=p.apple>=0?project(add3(add3(World.fruitCenter(p.apple),appleOffset(p.apple)),
        [path[i][0]*10,(path[i][1]-3)*10,path[i][2]*10])):project(delta3(path[i],grove[p.tree]))
      segment(u,v,10-3*i/path.length,colors[p.id])
    }
    worm(x,y,14,colors[p.id],p.crowned,p.ruby,p.sapphire,p.emerald,p.diamond)
    nameTag(p,x,y-30-(p.crowned?14:0))
  }
}
// Rotate world-space voxel vertices about the apple centre, then project
// orthographically. Camera depth increases toward the viewer.
function rotatePoint(x,y,z,yawAngle=yaw,pitchAngle=pitch,size=cell){
  const u=x*Math.cos(yawAngle)+z*Math.sin(yawAngle)
  const v=z*Math.cos(yawAngle)-x*Math.sin(yawAngle)
  return [u*size,(y*Math.cos(pitchAngle)-v*Math.sin(pitchAngle))*size,
    (v*Math.cos(pitchAngle)+y*Math.sin(pitchAngle))*size]
}
const voxels=cells.map(k=>{
  const [x,y,z]=k.split(',').map(Number)
  const skin=dirs.some(([a,b,c])=>!shape.has(key(x+a,y+b,z+c)))
  return {x,y,z,k,skin}
})
const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
  [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
const sides=[[1,2,6,5],[2,3,7,6],[0,4,7,3],[0,1,5,4],[0,1,2,3],[4,5,6,7]]
function insideApple(){
  cell=58
  const gone=new Set(state.gone[me.apple])
  const projectCell=([x,y,z])=>rotatePoint(x,y-3,z)
  const head=projectCell(me.pos)
  const offsets=corners.map(v=>rotatePoint(...v).map(n=>n*.476))
  const faces=dirs.map((d,i)=>{
    const [x,y,z]=rotatePoint(...d).map(v=>v/cell)
    return {i,z,light:.77+.18*z-.26*y-.13*x}
  }).filter(f=>f.z>.0001)
  const blocks=[]
  const fallingBlocks=new Map()
  for(const chunk of state.chunks?.[me.apple]||[]){
    const dy=(chunkOffset(me.apple,chunk)[1]-appleOffset(me.apple)[1])/10
    if(dy<12)for(const k of chunk.blocks)fallingBlocks.set(k,dy)
  }
  for(const v of voxels){
    if((gone.has(v.k)&&!fallingBlocks.has(v.k))||mode===2&&v.z!==me.pos[2])continue
    const [x,y,z]=projectCell([v.x,v.y+(fallingBlocks.get(v.k)||0),v.z])
    const near=dist(x,y,head[0],head[1])/cell
    const fade=z>head[2]+2 && near<1.46
    const alpha=fade?.10:mode===1?(v.z===me.pos[2]?.84:.105):1
    const rgb=state.ages[me.apple]===null&&World.core.includes(v.k)?[201,122,55]:state.ages[me.apple]===null&&World.anchors.includes(v.k)?[255,160,20]:v.skin?[246,48+6*(3-v.y),69]:[255,211,124]
    blocks.push({x,y,z,alpha,rgb})
  }
  // Stem and leaf are attached to the top of the rotating volume.
  const base=rotatePoint(0,-2.36,0),tip=rotatePoint(.26,-4.14,.08)
  const leaf=rotatePoint(1.48,-4.36,.1)
  if(state.ages[me.apple]===null)blocks.push({z:tip[2],stem:true})
  const ctx=drawingContext
  ctx.save()
  ctx.lineJoin='round'
  for(const b of blocks.sort((a,b)=>a.z-b.z)){
    if(b.stem){
      stroke('#ac6a40');strokeWeight(13);line(...base.slice(0,2),...tip.slice(0,2))
      const [x,y]=tip,[u,v]=leaf
      noStroke();fill('#86da55')
      beginShape();vertex(x,y);bezierVertex(x+13,y-35,u-12,v-12,u,v)
      bezierVertex(u-6,v+21,x+24,y+22,x,y);endShape(CLOSE)
      continue
    }
    ctx.globalAlpha=b.alpha
    for(const f of faces){
      ctx.beginPath()
      for(const j of sides[f.i]){
        const [u,v]=offsets[j]
        ctx.lineTo(b.x+u,b.y+v)
      }
      ctx.closePath()
      ctx.fillStyle='rgb('+b.rgb.map(n=>Math.min(255,Math.round(n*f.light))).join(',')+')'
      ctx.fill()
      ctx.lineWidth=1.3
      ctx.strokeStyle='rgba(255,224,190,.33)'
      ctx.stroke()
    }
    ctx.globalAlpha=1
  }
  ctx.restore()
  for(const piece of state.scraps||[])if(piece.space==='inside'+me.apple)
    for(const v of piece.links)if(mode!==2||v[2]===me.pos[2])segment(...projectCell(v).slice(0,2),13,colors[piece.color])
  for(const p of state.players)if(p.trailing?.apple===me.apple){
    for(const v of p.trailing.cells)if(mode!==2||v[2]===me.pos[2])
      segment(...projectCell(v).slice(0,2),13,colors[p.id])
  }
  for(const p of state.players.filter(p=>p.apple===me.apple).sort((a,b)=>(a.id===id)-(b.id===id))){
    if(mode===2&&p.pos[2]!==me.pos[2])continue
    noStroke();fill(colors[p.id])
    const links=p.links||p.trail||[]
    push()
    stroke(colors[p.id]);strokeWeight(14)
    ctx.globalAlpha=.6
    links.forEach((v,i)=>{
      const prev=i?links[i-1]:p.pos
      if(mode!==2||v[2]===me.pos[2]&&prev[2]===me.pos[2])
        line(...projectCell(prev).slice(0,2),...projectCell(v).slice(0,2))
    })
    pop()
    links.forEach((v,i)=>{
      if(mode!==2||v[2]===me.pos[2]){
        const [x,y,z]=projectCell(v)
        ctx.globalAlpha=z<head[2]-10?.45:.85
        segment(x,y,16-6*i/links.length,colors[p.id])
        ctx.globalAlpha=1
      }
    })
    const [x,y]=projectCell(p.pos)
    worm(x,y,23,colors[p.id],p.crowned,p.ruby,p.sapphire,p.emerald,p.diamond)
    nameTag(p,x,y-40-(p.crowned?23:0))
  }
  // The axis guide follows the same camera as the fruit.
  push();translate(215,218);strokeWeight(2);textSize(14);textAlign(CENTER,CENTER)
  for(const [i,label,c] of [[0,'D','#ff8585'],[3,'W','#7fffd7'],[5,'E','#8bbaff']]){
    const [x,y]=rotatePoint(...dirs[i])
    stroke(c);line(0,0,x*.52,y*.52);noStroke();fill(c);text(label,x*.75,y*.75)
  }
  pop()
}
// A private chamber at the waterfall. The orchard avatar waits at the entrance.
const {falls}=World
let cave=null,awayFromDoor=true,crowned=false
function atCaveDoor(p){
  return caveOpen&&World.atCaveDoor(p)
}
const mazePad=el('mazePad')
function clearPad(){
  mazePad.querySelector?.('.active')?.classList.remove('active')
  if(cave){
    cave.padPointer=null
    cave.padKey=null
    cave.steps=[]
  }
}
function pressArrow(button){
  const key=button?.dataset?.key
  if(!key||key===cave.padKey)return
  mazePad.querySelector('.active')?.classList.remove('active')
  button.classList.add('active')
  cave.padKey=key
  // Buffer a quick second tap so a turn survives the movement cooldown.
  if(cave.steps.length===2)cave.steps.pop()
  cave.steps.push(key)
  cave.repeatAt=Infinity
}
mazePad.onpointerdown=e=>{
  e.stopPropagation()
  if(!cave?.touch||!e.target.dataset.key)return
  e.preventDefault()
  cave.padPointer=e.pointerId
  mazePad.setPointerCapture(e.pointerId)
  pressArrow(e.target)
}
mazePad.onpointermove=e=>{
  if(cave?.padPointer!==e.pointerId)return
  const button=document.elementFromPoint(e.clientX,e.clientY)
  if(mazePad.contains(button))pressArrow(button)
  else{
    mazePad.querySelector('.active')?.classList.remove('active')
    cave.padKey=null
  }
}
mazePad.onpointerup=mazePad.onlostpointercapture=mazePad.onpointercancel=e=>{
  if(cave?.padPointer!==e.pointerId)return
  mazePad.querySelector('.active')?.classList.remove('active')
  cave.padPointer=cave.padKey=null
  if(e.type==='pointercancel')cave.steps=[]
}
function updateViewButton(){
  clearPad()
  mazePad.hidden=!cave?.touch
  stick.hidden=!fpv||!!cave?.touch
  el('fpv').textContent=cave?.touch?'Välju koopast':(touchUI?'':'B · ')+(fpv?'Üldvaade':'FPV')
}
function leaveCave(){
  send('cave:exit')
  caveOpen=false
  caveDeadline=Infinity
  cave=null
  updateViewButton()
  stopWalking()
  lookYaw=-Math.PI/2
  lookPitch=0
}
function caveStep(dx,dz){
  // The entrance is one step below spawn. Touch movement must never dismiss the maze.
  if(cave.touch&&cave.map[cave.z+dz]?.[cave.x+dx]==='E')return false
  const tile=World.moveCave(cave,dx,dz)
  if(!tile)return false
  if(tile==='E'){leaveCave();return}
  send('cave:'+(dx<0?'l':dx>0?'r':dz<0?'u':'d'))
  if(tile==='C')crowned=true
  return true
}
function hotTile(x,z,t){
  if(cave.won||cave.map[z][x]!=='~')return false
  // The two halves of the mirror hall alternate their beams.
  if(cave.mirror)return (t+(x>7?800:0)+z*200)%1600<950
  if(cave.shadow)return (t+180*x+300*z)%1800<1050
  const phase=t+350*x+170*z
  return cave.storm?phase%2100<1150:phase%2800<1350
}
function caveBats(t){
  if(cave.mirror)return [
    [1,5+2*Math.cos(t*.0037)],[13,5+2*Math.sin(t*.0037)],
    [4+3*Math.sin(t*.0035),3],[10+3*Math.cos(t*.0035),3],
    [3+2*Math.cos(t*.0047),5],[11+2*Math.sin(t*.0047),5],
    [7+6*Math.cos(t*.0022),7],
    [4+3*Math.cos(t*.0034),9],[10+3*Math.sin(t*.0034),9]
  ]
  if(cave.shadow)return [
    [1,5+2*Math.sin(t*.0034)],[13,5+2*Math.cos(t*.0034)],
    [7+6*Math.cos(t*.0021),3],[7+4*Math.sin(t*.0028),7],
    [3+2*Math.cos(t*.0045),5],[11+2*Math.sin(t*.0045),5],
    [4+3*Math.sin(t*.0032),9],[10+3*Math.cos(t*.0032),9]
  ]
  if(cave.storm)return [
    [1,6+3*Math.sin(t*.003)],[13,6+3*Math.cos(t*.003)],
    [7+6*Math.cos(t*.0019),3],[7+6*Math.sin(t*.002),9],
    [3+2*Math.cos(t*.004),5],[11+2*Math.sin(t*.004),5]
  ]
  if(cave.hard)return [
    [3+2*Math.sin(t*.004),3],[11+2*Math.cos(t*.004),3],
    [7+6*Math.sin(t*.0018),5],[7+6*Math.cos(t*.0017),9],
    [7+3*Math.sin(t*.0026),7]
  ]
  return [[7+6*Math.sin(t*.00145),3],[7+6*Math.cos(t*.0012),7],[7+3*Math.sin(t*.002),10]]
}
function checkCaveHazards(t){
  if(cave.won)return
  const burned=hotTile(cave.x,cave.z,t)
  if(burned||caveBats(t).some(([x,z])=>Math.hypot(x-cave.x,z-cave.z)<.65)){
    clearPad()
    cave.burned=burned
    send('cave:hit')
    cave.x=7
    cave.z=11
    cave.hit=t+1100
    cave.next=t+450
  }
}
function playCave(t){
  expireMagic(t)
  const near=atCaveDoor(me)
  if(!near)awayFromDoor=true
  if(!fpv||!near){if(cave)leaveCave();return false}
  if(!cave&&awayFromDoor){
    caveDeadline=Infinity
    awayFromDoor=false
    stopWalking()
    crowned=!!me.crowned
    send('cave:enter')
    cave={...World.newCave(me),next:0,hit:0,touch:touchUI}
    updateViewButton()
  }
  if(!cave)return false
  checkCaveHazards(t)
  if(t>=cave.next){
    const step=cave.steps.shift()
    const repeat=cave.padKey&&t>=cave.repeatAt
    const direction=step||cave.tap||(repeat?cave.padKey:held)
    if((step&&step===cave.padKey)||repeat)cave.repeatAt=t+180
    if(direction){
      const i=['KeyW','ArrowUp','KeyS','ArrowDown','KeyA','ArrowLeft','KeyD','ArrowRight'].indexOf(direction)>>1
      cave.tap=null
      const moved=i>=0&&caveStep(...[[0,-1],[0,1],[-1,0],[1,0]][i])
      if(!cave)return false
      if(moved!==false)cave.next=t+165
      checkCaveHazards(t)
    }
  }
  drawChamber(drawingContext,t)
  return true
}
function drawChamber(ctx,t){
  ctx.save()
  ctx.fillStyle='#060913'
  ctx.fillRect(-width/2,-height/2,width,height)
  let w=width,h=height
  if(cave.touch){
    const side=width>height
    mazePad.classList.toggle('side',side)
    if(side)w-=mazePad.offsetWidth+20
    else h-=mazePad.offsetHeight+24
    ctx.translate((w-width)/2,(h-height)/2)
  }
  const size=Math.min(w/16,h/16)
  ctx.scale(size,size)
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.font='bold .62px sans-serif'
  ctx.fillStyle='#ffda87'
  const {hard,storm,shadow,mirror,won,required,gems}=cave
  const title=mirror?'Peeglikoobas':shadow?'Varjukoobas':storm?'Tormikoobas':hard?'Tulekoobas':'Julgete koobas'
  ctx.fillText(won?(mirror?'Teemant särab su kroonil!':shadow?'Smaragdid säravad su kroonil!':storm?'Safiirid säravad su kroonil!':hard?'Rubiin kaunistab sinu krooni!':'Julguse kroon on sinu!'):
    title+'   ◆   '+gems.size+' / '+required,0,-7.35)
  ctx.font='.48px sans-serif'
  ctx.fillStyle='#b9e8ef'
  const hint=won?(cave.touch?'Vajuta „Välju koopast“':'Mine tagasi rohelise noole juurde'):
    mirror?(t<cave.hit?(cave.burned?'Valguskiir! Teemandid jäid alles.':'Nahkhiir! Teemandid jäid alles.'):
      gems.size===required?'Värav avanes! Leia kuu peegel.':'Kogu 10 teemanti. Oota, kuni kiir kustub.'):
    shadow?(t<cave.hit?(cave.burned?'Ogad! Smaragdid jäid alles.':'Nahkhiir! Smaragdid jäid alles.'):
      gems.size===required?'Värav avanes! Leia varjude silm.':'Kogu 9 smaragdi. Oota, kuni ogad peituvad.'):
    storm?(t<cave.hit?(cave.burned?'Välk tabas sind! Safiirid jäid alles.':'Nahkhiir! Safiirid jäid alles.'):
      gems.size===required?'Värav avanes! Leia tormisüda.':'Kogu 7 safiiri. Astu tumedale välguplaadile.'):
    t<cave.hit?(cave.burned?'Laava! Rubiinid jäid alles.':hard?'Nahkhiir! Rubiinid jäid alles.':'Nahkhiir tabas sind! Kristallid jäid alles.'):
    gems.size===required?(hard?'Värav avanes! Mine tulekivi juurde.':'Värav avanes! Haara kroon.'):
    hard?'Kogu rubiinid. Ületa laava, kui see on tume.':'Väldi nahkhiiri ja kogu kolm kristalli'
  ctx.fillText(hint,0,-6.72,15)
  function shape(color,points){
    ctx.fillStyle=color
    ctx.beginPath()
    for(const [x,y] of points)ctx.lineTo(x,y)
    ctx.closePath()
    ctx.fill()
  }
  function dot(x,y,r,color){
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fill()
  }
  ctx.translate(-7,-5.7)
  for(const [z,row] of cave.map.entries())for(const [x,tile] of [...row].entries()){
    ctx.save()
    ctx.translate(x,z)
    const n=(x*31+z*13)%3
    ctx.fillStyle=['#152239','#17263b','#142035'][n]
    ctx.fillRect(-.51,-.51,1.02,1.02)
    if(tile==='#'){
      ctx.fillStyle='#242d49'
      ctx.fillRect(-.5,-.5,1,1)
      shape((mirror?['#484068','#685586','#505389']:shadow?['#19483f','#1a3941','#20554e']:storm?['#353688','#383076','#49459a']:hard?['#713645','#582b41','#66394c']:['#445578','#37496a','#3e5072'])[n],[[-.5,-.47],[.34,-.5],[.5,-.21],[.42,.26],[-.37,.32],[-.5,.1]])
      shape(mirror?'#b8d7fc':shadow?'#419477':hard?'#b25d53':'#55688a',[[-.5,-.47],[.34,-.5],[-.28,-.29]])
    }else if(tile==='~'){
      const hot=hotTile(x,z,t)
      ctx.fillStyle=mirror?(hot?'#862568':'#25243b'):shadow?(hot?'#963256':'#163337'):storm?(hot?'#6462ff':'#211941'):hot?'#ff521b':'#432537'
      ctx.fillRect(-.46,-.46,.92,.92)
      if(mirror){
        ctx.fillStyle=hot?'#ff8fdc':'#655279'
        for(const u of [-.47,.31])ctx.fillRect(u,-.28,.16,.56)
        if(hot){
          ctx.shadowColor='#ff29b6'
          ctx.shadowBlur=size*.32
          ctx.fillStyle='#fff5fe'
          ctx.fillRect(-.38,-.07,.76,.14)
        }
      }else if(shadow){
        for(const u of [-.28,0,.28])shape(hot?'#fff3da':'#649886',
          [[u-.14,.32],[u,hot?-.39:.21],[u+.14,.32]])
      }else if(storm)shape(hot?'#ecffff':'#72659c',[[.18,-.43],[-.3,.04],[0,.04],[-.18,.43],[.3,-.08],[0,-.08]])
      else for(const h of [-.2,.12])shape(hot?'#ffe46a':'#995048',
        [[-.4,h],[0,h-.1],[.4,h],[.4,h+.1],[0,h+.04],[-.4,h+.1]])
    }else if(tile==='*'&&!won&&!cave.gems.has(x+','+z)){
      ctx.translate(0,.06*Math.sin(t/300+x))
      ctx.shadowColor=mirror?'#e1fbff':shadow?'#00ff82':storm?'#49acff':hard?'#ff3141':'#36ffef'
      ctx.shadowBlur=size*.42
      shape(mirror?'#f8fdff':shadow?'#0cfa79':storm?'#349bff':hard?'#ff244a':'#38dacc',[[0,-.4],[.29,0],[0,.4],[-.29,0]])
      shape('#caffff',[[0,-.4],[.06,0],[-.29,0]])
    }else if(tile==='C'&&!won){
      if(mirror){
        dot(0,0,.43,'#ffcb71')
        dot(0,0,.34,'#addeff')
        shape('#ffffff',[[-.28,.1],[.08,-.32],[.23,-.22],[-.18,.25]])
      }else if(shadow){
        shape('#73ffae',[[-.44,0],[0,-.32],[.44,0],[0,.32]])
        dot(0,0,.19,'#071424')
        dot(.06,-.06,.06,'white')
      }else if(storm){
        dot(0,0,.4,'#894cff')
        shape('#ddffff',[[0,-.4],[.32,0],[0,.4],[-.32,0]])
      }else if(hard){
        shape('#ff9b24',[[0,-.48],[.4,.05],[0,.46],[-.4,.05]])
        dot(0,0,.2,'#fff78b')
      }else shape('#ffc552',[[-.38,-.24],[-.16,0],[0,-.36],[.16,0],[.38,-.24],[.29,.26],[-.29,.26]])
      if(gems.size<required){
        ctx.fillStyle='#8892a6'
        for(const u of [-.35,0,.35])ctx.fillRect(u-.045,-.5,.09,1)
      }
    }else if(tile==='E'){
      shape('#81ffc5',[[-.12,-.36],[.12,-.36],[.12,0],[.36,0],[0,.4],[-.36,0],[-.12,0]])
    }
    ctx.restore()
  }
  if(!won)for(const [x,z] of caveBats(t)){
    ctx.save()
    ctx.translate(x,z)
    const wing=.33*Math.sin(t/70+z)
    for(const s of [-1,1])shape('#e577b6',[[0,0],[s*.55,wing],[s*.37,.24],[s*.21,.15],[0,.3]])
    dot(0,0,.24,'#773968')
    for(const s of [-1,1])dot(.1*s,-.02,.05,'#fff4b4')
    ctx.restore()
  }
  ctx.translate(cave.x,cave.z)
  ctx.shadowColor='#93ff86'
  ctx.shadowBlur=size*.3
  dot(0,0,.36,'#94ec69')
  ctx.shadowBlur=0
  for(const s of [-1,1]){
    dot(.15*s,-.09,.12,'white')
    dot(.15*s,-.11,.065,'#142238')
  }
  if(crowned)shape('#ffcd48',[[-.32,-.56],[-.13,-.39],[0,-.65],[.13,-.39],[.32,-.56],[.24,-.26],[-.24,-.26]])
  if(me.diamond||mirror&&won)dot(0,-.7,.1,'#ffffff')
  if(me.emerald||shadow&&won)dot(0,-.55,.09,'#0cfa79')
  if(me.sapphire||storm&&won)for(const u of [-.19,.19])dot(u,-.37,.07,'#32bfff')
  if(me.ruby||hard&&won)dot(0,-.38,.11,'#ff1544')
  ctx.restore()
}

function draw(){
  if(me?.comb)drawMeter()
  boardFace=null
  window.rallyUI?.clear()
  window.chessTable?.clear()
  labels.length=0
  breezeTime=millis()/1000
  clear()
  if(!me)return
  const falling=flying(riding(me))
  const tree=me.apple<0||falling||me.hanging
  unit=tree?min(width/850,height/735):min(width/550,height/560)
  origin=[width/2,height/2]
  translate(...origin)
  if(playCave(performance.now()))return
  if(fpv&&!falling)return drawFPV()
  if(me.body?.ground&&!me.flight){targets=[];return orchardMap(surfaceAxes(),true)}
  scale(unit)
  if(tree)orchard()
  else insideApple()
}

let fpv=false,lookYaw=0,lookPitch=0,held=null,lastMove=0
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function exits(){
  if(me.apple>=0)return dirs.map((v,i)=>{
    const k=key(...add3(me.pos,v))
    if(state.ages?.[me.apple]!=null&&(!shape.has(k)||i===1&&me.pos[1]>=World.bottomLayer(new Set(state.gone[me.apple]))))
      return {v,cmd:'d'+i,label:'Maapinnale'}
    const outside=shape.has(key(...me.pos))||i===1?'Õhk':'Piir'
    const label=me.hanging&&i===3?'Roni üles':!shape.has(k)?outside:state.gone[me.apple].includes(k)?'Tühi käik':'Söö'
    return {v,cmd:'d'+i,label}
  })
  return []
}
function aimForward(restore=false){
  if(!me)return
  if(restore&&me.bee&&me.look){
    lookYaw=me.look[0]
    lookPitch=me.look[1]
    return
  }
  if(me.apple<0){
    lookYaw=0;lookPitch=me.body?.peel!==undefined?1.19:.22
    if(me.body?.ground){
      const nearest=grove.slice().sort((a,b)=>Math.hypot(...delta3(a,me.body.x))-Math.hypot(...delta3(b,me.body.x)))[0]
      const [x,,z]=delta3(me.body.x,nearest),[a,,b]=me.body.forward
      lookYaw=Math.atan2(b*x-a*z,-a*x-b*z)
      lookPitch=.08
    }
    send('surface')
    return
  }
  const paths=exits()
  const v=(paths.find(p=>p.cmd==='d1'&&p.label==='Söö')||paths.find(p=>p.label==='Söö')||paths[1]).v
  lookYaw=Math.atan2(v[0],-v[2])
  if(Math.abs(v[1])>.94)lookYaw=0
  lookPitch=Math.asin(v[1])
}
let motion=null,climbBlend=null
function location3(){
  return me.body?me.body.x:me.apple<0?mix3(joints[me.node],joints[me.path[0]]||joints[me.node],me.progress):me.pos.slice()
}
// Keep one server tick of interpolation, then coast through short packet gaps.
// Use the last authoritative velocity, never a camera correction as velocity.
function flightPosition(pose,now){
  const elapsed=Math.max(0,now-pose.start)
  const age=elapsed+pose.lag
  const extra=Math.max(0,age-90)
  // Ease to a standstill on a long outage, or as soon as the server is braking.
  const coast=pose.powered?Math.min(extra,270)+135*(1-Math.exp(-Math.max(0,extra-270)/135)):
    pose.brake*(1-Math.exp(-extra/pose.brake))
  const ticks=(Math.min(90,age)+coast)/90-1
  const blend=Math.max(0,1-elapsed/pose.correctionTime)
  const position=pose.to.map((v,i)=>v+pose.velocity[i]*ticks+pose.correction[i]*blend)
  const {floor,ceiling,radius}=World.flightArea
  position[1]=Math.max(ceiling,Math.min(floor,position[1]))
  const scale=Math.min(1,radius/Math.hypot(position[0]-270,position[2]-425))
  position[0]=270+(position[0]-270)*scale
  position[2]=425+(position[2]-425)*scale
  return position
}
function flightMotion(from,to,now,previous){
  const stamp=state.now
  // Distinguish a delayed packet from a skipped one using server timestamps.
  const delay=previous?.velocity?now-previous.start-(stamp-previous.stamp)+previous.lag:0
  const lag=Math.max(0,Math.min(405,delay))
  const velocity=me.airVelocity||[0,0,0]
  const pose={to,start:now,stamp,lag,velocity,powered:me.walk>stamp,
    brake:85+120*(me.nectar||0)/World.nectarCapacity,correction:[0,0,0],correctionTime:90}
  pose.correction=delta3(from,flightPosition(pose,now))
  // Spread a large reconciliation over several frames rather than snapping back.
  pose.correctionTime=Math.min(270,90+Math.hypot(...pose.correction)*3)
  return pose
}
function cameraLocation(now){
  if(flightGap)return mix3(flightGap.from,flightGap.to,Math.max(0,Math.min(1,(now-flightGap.start)/BeeFlight.tickMs)))
  if(!motion)return location3()
  if(motion.velocity)return flightPosition(motion,now)
  // Bridge small gaps in the 90 ms ground snapshots, bounded to 45 ms.
  const limit=!me.bee&&me.body?.ground&&held&&me.walk?1.5:1
  const fraction=Math.min(limit,(now-motion.start)/motion.duration)
  const position=mix3(motion.from,motion.to,fraction)
  if(me.bee)position[1]=Math.min(World.flightArea.floor,position[1])
  return position
}
// Interpolate offsets from the head so camera prediction moves the whole worm.
function tailOffsetsAt(pose,now){
  const t=Math.max(0,Math.min(1,(now-pose.start)/pose.duration))
  return pose.offsets.map((v,i)=>mix3(pose.oldOffsets?.[i]||v,v,t))
}
function updateMotion(previous){
  const to=location3(),now=performance.now()
  const onTree=me.apple<0&&!me.body?.ground&&me.body?.peel===undefined
  const anchor=onTree?add3(to,grove[me.tree]):to
  const offsets=(me.links||me.trail||[]).map(v=>delta3(v,anchor))
  if(!motion||previous!==me.apple||!!motion.body!==!!me.body){
    motion={from:to,to,offsets,start:now,duration:1,body:!!me.body,normal:me.body?.n,heading:me.body?.forward}
    return
  }
  if(me.bee&&state&&!me.flower&&!me.comb&&me.airVelocity){
    const from=cameraLocation(now)
    const flight=flightMotion(from,to,now,motion)
    motion={...motion,...flight,from,offsets,duration:90,oldNormal:motion.normal,oldHeading:motion.heading}
    return
  }
  if(!motion.velocity&&motion.to.every((x,i)=>x===to[i])){
    motion.offsets=offsets
    return
  }
  const from=cameraLocation(now)
  motion={...motion,velocity:null,from,to,oldOffsets:tailOffsetsAt(motion,now),offsets,start:now,duration:me.apple<0||me.falling||me.hanging?92:164,
    oldNormal:motion.normal,oldHeading:motion.heading}
}
const pressed=new Set()
let freeMouse=false
function stopWalking(){
  if(cave){cave.tap=null;clearPad()}
  resetStick()
  pressed.clear()
  held=null
  if(fpv&&(me?.apple<0||me?.hanging))send('stop')
}
function mouseMode(){
  el('mouseMode').hidden=!fpv
  el('mouseMode').textContent=freeMouse?'Hiir · vaba':'Hiir · lohista'
  if(fpv&&freeMouse){
    try{arena.requestPointerLock?.()?.catch(()=>{})}catch{}
  }else if(document.pointerLockElement===arena)document.exitPointerLock()
}
el('mouseMode').onclick=()=>{
  freeMouse=!freeMouse
  drag=null
  mouseMode()
}
el('fpv').onclick=()=>{
  if(cave?.touch){leaveCave();return}
  if(cave)leaveCave()
  if(window.chessTable?.playing)window.chessTable.close()
  stopWalking()
  closePaper()
  fpv=!fpv
  updateBeeView()
  el('stick').hidden=!fpv
  drag=motion=climbBlend=null
  frameRate(fpv?60:25)
  updateViewButton()
  if(fpv)aimForward()
  else send('look:off')
  lastLook=''
  mouseMode()
}
document.addEventListener('mousemove',e=>{
  if(!fpv||!freeMouse||!me||me.flower||me.comb||e.sourceCapabilities?.firesTouchEvents)return
  lookYaw+=e.movementX*.0045
  lookPitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,lookPitch+e.movementY*.0045))
})
document.addEventListener('pointerlockchange',()=>{
  if(!document.pointerLockElement)stopWalking()
})
window.addEventListener('keyup',e=>{
  pressed.delete(e.code)
  if(held===e.code)held=[...pressed].at(-1)||null
  if(fpv&&!held)stopWalking()
  else if(fpv&&me?.apple<0)stepFPV(0)
})
window.addEventListener('blur',stopWalking)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWalking()})
let lastLook=''
function syncLook(){
  if(!fpv||!me||ws?.readyState!==1)return
  const yaw=Math.atan2(Math.sin(lookYaw),Math.cos(lookYaw))
  const message='look:'+yaw.toFixed(4)+','+lookPitch.toFixed(4)
  if(message!==lastLook){send(message);lastLook=message}
}
// Movement has its own clock even when p5 skips a frame.
setInterval(()=>{
  continueFlight(performance.now())
  syncLook()
  if(fpv&&held&&me?.apple<0&&ws?.readyState===1)stepFPV(0)
},50)
function surfaceAxes(body=me.body,yaw=lookYaw,pitch=lookPitch,pose=motion){
  const n=norm3(pose?.normal||body.n)
  const right=norm3(cross3(n,pose?.heading||body.forward))
  const forward=cross3(right,n)
  const side=mixDir(right,forward,yaw)
  const ahead=mixDir(forward,right,-yaw)
  const down=n.map(v=>-v)
  return [side,mixDir(down,ahead,pitch),mixDir(ahead,down,-pitch)]
}
function mixDir(a,b,angle){
  return a.map((v,i)=>v*Math.cos(angle)-b[i]*Math.sin(angle))
}
function basis(yaw=lookYaw,pitch=lookPitch){
  const s=Math.sin(yaw),c=Math.cos(yaw),a=Math.sin(pitch),b=Math.cos(pitch)
  return [[c,0,s],[-s*a,b,c*a],[s*b,a,-c*b]]
}
function swingGuide(){
  if(preview?.tree!==undefined)return 'Puu '+(preview.tree+1)+' · '+(preview.limb<=3?'tüvi':'oks')+' · '+me.hanging+' lüli'
  const grip=me.links[me.hanging-1]
  const anchor=add3(World.fruitCenter(me.apple),[grip[0]*10,grip[1]*10-28,grip[2]*10])
  let nearest=Infinity
  for(let slot=0;slot<ends.length;slot++){
    const i=me.tree*ends.length+slot
    if(i===me.apple||state.ages[i]!==null||state.gone[i].length===cells.length)continue
    const d=delta3(World.fruitCenter(i),anchor)
    if(d[1]>=0)nearest=Math.min(nearest,Math.hypot(...d))
  }
  return 'Ripud · '+me.hanging+' lüli'+(Number.isFinite(nearest)?' · siht ≈ '+Math.round(nearest/10):'')
}
function selectExit(direction){
  return exits().map(p=>({...p,score:dot3(p.v,direction)})).sort((a,b)=>b.score-a.score)[0]
}
function flightDrive(){
  const active=(k,a)=>Number(pressed.has(k)||pressed.has(a))
  const f=stickF+active('KeyW','ArrowUp')-active('KeyS','ArrowDown')
  const r=stickR+active('KeyD','ArrowRight')-active('KeyA','ArrowLeft')
  const x=Math.round(1000*(f*cos(lookYaw)-r*sin(lookYaw)))
  const y=Math.round(1000*(f*sin(lookYaw)+r*cos(lookYaw)))
  return [x,y]
}
function stepFPV(index){
  if(cave)return
  if(me.falling||me.flight)return
  if(me.apple<0){
    const [x,y]=flightDrive()
    send('m'+x+','+y)
    lastMove=millis()
    return
  }
  const [right,,forward]=basis()
  const d=(index<2?forward:right).map(v=>v*([1,-1,-1,1][index]))
  if(me.hanging&&Math.abs(d[1])<.76){
    const len=Math.hypot(d[0],d[2])||1
    send('swing:'+Math.round(d[0]*1000/len)+','+Math.round(d[2]*1000/len))
    lastMove=millis()
    return
  }
  const p=selectExit(d)
  if(p&&p.score>.49&&p.label!=='Piir')send(p.cmd)

  lastMove=millis()
}
let beeBank=0,beeRoll=0,lastBeeFrame=0,lastBeeYaw=0
function bankBeeCamera(axes,now){
  const [right,down,forward]=axes
  const velocity=me.airVelocity||[0,0,0]
  // Bank into a turn while momentum still carries the bee sideways.
  const slip=dot3(velocity,right)
  const [f,r]=me.walk>state?.now&&me.drive?me.drive:[0,0]
  const strafe=r*Math.cos(lookYaw)-f*Math.sin(lookYaw)
  const elapsed=now-lastBeeFrame
  const delta=lookYaw-lastBeeYaw
  const turn=lastBeeFrame&&elapsed>0&&elapsed<350?Math.atan2(Math.sin(delta),Math.cos(delta))*1000/elapsed:0
  lastBeeYaw=lookYaw
  lastBeeFrame=now
  if(elapsed>350)beeBank=beeRoll=0
  const speed=Math.min(1,Math.hypot(velocity[0],velocity[2])/18)
  const target=Math.max(-.8,Math.min(.8,turn*.17*speed+strafe*.87-slip*.052))
  // Roll the body into the turn, letting the horizon follow more gently.
  beeRoll+=(target-beeRoll)*(1-Math.exp(-elapsed/(155+12*(me.nectar||0))))
  beeBank+=(beeRoll*.36-beeBank)*(1-Math.exp(-elapsed/95))
  return [mixDir(right,down,-beeBank),mixDir(down,right,beeBank),forward]
}
const medals=['#ffda67','#c7e6ff','#ffa578']
function ghostLabel(flight,i,now){
  const name=(i+1)+'. '+flight.name
  const gap=BeeCourse.gap(flight,me.course,now)
  if(!gap)return name
  const {gate,lead}=gap
  const diff=lead===0?'võrdselt':(Math.abs(lead)/1000).toFixed(2).replace('.',',')+' s '+(lead>0?'ees':'taga')
  return name+' · R'+gate+' · '+diff
}
function drawGhostTrail(flight,color,origin,visible,surface,now,view){
  const path=BeeCourse.trail(flight,now,me.course)
  let previous,side
  for(let j=0;j<path.length;j++){
    const {point,strength}=path[j]
    const center=delta3(point,origin)
    const tangent=delta3(path[Math.max(0,j-1)].point,path[Math.min(path.length-1,j+1)].point)
    const normal=cross3(view,tangent)
    if(Math.hypot(...normal)>.001){
      const sign=side&&dot3(normal,side)<0?-1:1
      side=norm3(normal).map(v=>v*sign)
    }
    if(!side)continue
    const offset=side.map(v=>v*2.2*strength)
    const edge=[add3(center,offset),delta3(center,offset)]
    if(previous&&visible(center,36)){
      const alpha=Math.round(92*strength**1.5).toString(16).padStart(2,'0')
      surface([...previous,edge[1],edge[0]],color+alpha)
    }
    previous=edge
  }
}
function drawGhosts(origin,visible,surface,now,tag,view){
  if(!me.course&&state.players.some(p=>p.course))return
  const ghosts=me.course?raceGhosts:flights
  ghosts.forEach((flight,i)=>{
    drawGhostTrail(flight,medals[i],origin,visible,surface,now,view)
    const pose=BeeCourse.pose(flight,now,me.course)
    if(!pose)return
    const {point,yaw,tilt}=pose
    const center=delta3(point,origin)
    if(!visible(center,26))return
    tag(center,{ghostLabel:ghostLabel(flight,i,now),tint:medals[i]})
    beeModel(center,yaw,now/1000,i,(poly,color)=>{
      const tint=color==='#ffbf19'?medals[i]:color==='#342520'?'#415777':color
      surface(poly,tint+'80')
    },4,tilt,{})
  })
}
function courseTime(ms){
  const tenths=Math.floor(Math.max(0,ms)/100)
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10
}
function drawCourse(surface,visible){
  const run=me.course
  if(!run)return
  const {gates,lapStart,lapEnd,rallyLine}=BeeCourse
  for(let i=run.index;i<Math.min(run.index+5,gates.length);i++){
    const g=gates[i],active=i===run.index
    if(!visible(g.point,g.r+8))continue
    const width=active?Math.min(6,g.vertical*.19):2
    const point=(n,d)=>g.point.map((v,k)=>v+g.side[k]*(g.r+d)*Math.cos(n*Math.PI/16)+
      g.down[k]*(g.vertical+d)*Math.sin(n*Math.PI/16))
    for(let n=0;n<32;n++){
      if(!active&&n%4===3)continue
      const color=active?(n%4===0?'#fffbd1':'#ffb51f'):'#54e4f6'
      surface([point(n,0),point(n+1,0),point(n+1,width),point(n,width)],color)
      if(active)surface([point(n,width),point(n+1,width),point(n+1,width+1.6),point(n,width+1.6)],'#87401a')
    }
  }
  // The illuminated centreline follows every bend of the actual rally path.
  if(run.index>=lapStart-1&&run.index<=lapEnd){
    for(let i=0;i<rallyLine.length;i+=2){
      const a=rallyLine[i],b=rallyLine[(i+1)%rallyLine.length]
      if(!visible(a,15))continue
      surface([a,b,add3(b,[0,2,0]),add3(a,[0,2,0])],'#91f8e4')
    }
  }
}
function drawCourseGuide(ctx,camera,screen,lens,frameTime){
  const run=me.course,now=state.now+frameTime-state.received
  const result=me.courseResult
  if(!run&&!(result?.until>now)){
    if(BeeCourse.near(me)&&!me.flower&&!me.comb){
      const x=-width/2+12,y=-height/2+Math.min(110,height*.22)
      ctx.save()
      ctx.fillStyle='#102236ed'
      ctx.fillRect(x,y,218,98)
      ctx.font='bold 13px Arial'
      ctx.textBaseline='middle'
      ctx.textAlign='left'
      ctx.fillStyle='#fff4cd'
      ctx.fillText('⚑  LENNURADA   ·   TOP 3',x+12,y+16)
      medals.forEach((color,i)=>{
        const row=flights[i],line=y+39+i*22
        ctx.fillStyle=color
        ctx.textAlign='left'
        ctx.fillText((i+1)+'.  '+(row?.name||'—'),x+12,line,122)
        ctx.textAlign='right'
        if(row)ctx.fillText(courseTime(row.time),x+206,line,66)
      })
      ctx.restore()
      return
    }
    const marker=camera(BeeCourse.start)
    if(marker[2]<55||me.flower||me.comb)return
    const [x,y]=screen(marker)
    if(Math.abs(x)>width/2-61||Math.abs(y)>height/2-25)return
    const top=Math.max(-height/2+15,y-20-lens*30/marker[2])
    ctx.save()
    ctx.fillStyle='#132237ee'
    ctx.fillRect(x-57,top-12,114,24)
    ctx.fillStyle='#ffe07f';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font='bold 13px Arial'
    ctx.fillText('⚑ Lennurada',x,top)
    ctx.restore()
    return
  }
  const {gates}=BeeCourse
  const panel=(message,y)=>{
    const w=Math.min(width-12,Math.max(240,ctx.measureText(message).width+30))
    ctx.fillStyle='#101e32ed'
    ctx.fillRect(-w/2,y-15,w,30)
    ctx.fillStyle='#ffe585'
    ctx.fillText(message,0,y,w-12)
  }
  ctx.save()
  ctx.font='bold 14px Arial'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  if(!run){
    panel('Finiš!  '+courseTime(result.time)+'   ·   Rekord '+courseTime(me.courseBest),-height*.28)
    ctx.restore()
    return
  }
  // Keep the gaps readable when ghosts are behind the camera or have finished.
  if(raceGhosts.length){
    const x=12-width/2,y=-height/2+Math.min(110,height*.22),w=Math.min(242,width*.61)
    ctx.textAlign='left'
    ctx.font='bold 12px Arial'
    ctx.fillStyle='#101e32e0'
    ctx.fillRect(x,y,w,raceGhosts.length*20+6)
    raceGhosts.forEach((flight,i)=>{
      ctx.fillStyle=medals[i]
      ctx.fillText(ghostLabel(flight,i,now),x+7,y+13+i*20,w-14)
    })
    ctx.textAlign='center'
    ctx.font='bold 14px Arial'
  }
  const gate=gates[run.index]
  const distance=Math.round(Math.hypot(...delta3(gate.point,me.body.x)))
  panel('⚑  '+(run.index+1)+' / '+gates.length+'    ·    '+courseTime(now-run.start)+'    ·    '+distance+' üh',height*.4-35)
  const v=camera(gate.point)
  const [x,y]=v[2]>3?screen(v):[v[0],v[1]]
  const limitX=width*.36,limitY=height*.24
  if(v[2]<=3||Math.abs(x)>limitX||Math.abs(y)>limitY){
    const angle=Math.atan2(y,x||.001)
    const length=Math.min(limitX/Math.abs(Math.cos(angle)),limitY/Math.abs(Math.sin(angle)))
    ctx.translate(length*Math.cos(angle),length*Math.sin(angle))
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(14,0);ctx.lineTo(-9,-10);ctx.lineTo(-4,0);ctx.lineTo(-9,10);ctx.closePath()
    ctx.strokeStyle='#4b2d10';ctx.lineWidth=4;ctx.stroke()
    ctx.fillStyle='#ffd647';ctx.fill()
  }else if(distance>80){
    const r=Math.max(9,lens*gate.r/v[2]+7)
    ctx.strokeStyle='#ffdc63';ctx.lineWidth=2
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke()
  }
  ctx.restore()
}

function flightHint(player){
  if(player.course&&quitUntil>performance.now())return touchUI?'Katkestamiseks vajuta uuesti':'Katkestamiseks vajuta uuesti F'
  if(player.course)return BeeCourse.gates[player.course.index].label
  if(BeeCourse.near(player))return touchUI?'Lennurada · Alusta lendu':'F · Alusta lennurada'
  const [x,y,z]=player.body.x
  const distance=Math.hypot(x-270,z-425)
  const {radius,turnWidth,ceiling,climbZone}=World.flightArea
  if(y<ceiling+climbZone)return 'Kõrguspiir · suuna pilk alla'
  if(distance>radius-turnWidth)return 'Lennuala serv · pööra aeda'
  if(distance>World.orchardRadius)return 'Maandumiseks naase aeda'
  return player.nectar>=World.nectarCapacity?'Vii nektar tarusse':'Mesilane · kõrgus '+Math.round(290-y)
}
function grassSkim(y){
  const t=Math.max(0,Math.min(1,(y-277)/10))
  return t*t*(3-2*t)
}
function beeChaseCamera(base,now){
  // Limit only the camera pitch. Flight input still uses the full look angle.
  // Settle behind the bee at grass height instead of swinging overhead on descent.
  const t=Math.max(0,Math.min(1,(base[1]-270)/(World.flightArea.floor-270)))
  const skim=t*t*(3-2*t)
  const minPitch=Math.max(-1.1,-.28-(World.flightArea.floor-base[1])*.01)
  let pitch=Math.max(minPitch,Math.min(1.48,lookPitch+.16))
  pitch+=(Math.max(-.06,Math.min(.11,lookPitch+.035))-pitch)*skim
  const approach=World.bridges.reduce((weight,b)=>{
    const distance=Math.hypot(base[0]-b.x,base[2]-b.z)
    return Math.max(weight,Math.min(1,Math.max(0,(220-distance)/80)))
  },0)*Math.min(1,Math.max(0,(base[1]-252)/12))
  pitch+=(Math.max(-.14,Math.min(.18,pitch))-pitch)*approach
  const axes=bankBeeCamera(surfaceAxes(me.body,lookYaw,pitch),now)
  const low=grassSkim(base[1])
  const distanceBack=86-24*skim-38*low,lift=24-13*skim-6*low
  const eye=base.map((v,i)=>v-distanceBack*axes[2][i]-lift*axes[1][i])
  // Follow the bee below the bridge deck instead of looking through the planks.
  if(approach){
    for(const bridge of World.bridges){
      const distance=Math.hypot(base[0]-bridge.x,base[2]-bridge.z)
      const blend=Math.min(1,Math.max(0,(220-distance)/80))*Math.min(1,(base[1]-252)/12)
      const deck=290-World.bridgeHeight(eye[2]-bridge.z)
      const low=Math.min(277,Math.max(264,deck+12))
      eye[1]+=blend*(Math.max(low,Math.min(279,eye[1]))-eye[1])
    }
  }
  return {eye,axes}
}
function drawFPV(){
  continueFlight(performance.now())
  const tree=me.apple<0
  if(!treeMesh.length)makeTree()
  if(!tree&&held&&millis()-lastMove>165)
    stepFPV(['KeyW','ArrowUp','KeyS','ArrowDown','KeyA','ArrowLeft','KeyD','ArrowRight'].indexOf(held)>>1)
  if(tree&&!me.body)return
  if(tree&&motion?.oldNormal){
    const t=Math.min(1,(performance.now()-motion.start)/motion.duration)
    motion.normal=norm3(mix3(motion.oldNormal,me.body.n,t))
    motion.heading=norm3(mix3(motion.oldHeading,me.body.forward,t))
  }
  let axes=tree?surfaceAxes():basis()
  const focus=tree?null:selectExit(axes[2])
  const frameTime=performance.now()
  const chasing=me.bee&&chaseBee
  if(me.bee&&!chasing){
    axes=bankBeeCamera(axes,frameTime)
    const angle=stuntAngle(me,frameTime)
    const [right,down,forward]=axes
    if(me.stunt?.kind==='loop'){
      // Align with the flight path through the inverted part of the loop.
      const align=Math.min(1,angle,2*Math.PI-angle)
      const delta=me.stunt.yaw-lookYaw
      const yaw=lookYaw+align*Math.atan2(Math.sin(delta),Math.cos(delta))
      axes=surfaceAxes(me.body,yaw,lookPitch*(1-align)-angle)
    }else if(angle)axes=[mixDir(right,down,-angle),mixDir(down,right,angle),forward]
  }
  const base=cameraLocation(frameTime)
  const skin=me.body?.peel
  let eye=tree?add3(skin===undefined&&!me.body.ground?sway(base):base,(motion?.normal||me.body.n).map(v=>v*(me.body.ground?28:skin!==undefined?16:14))):base
  if(chasing){
    const view=beeChaseCamera(base,frameTime)
    axes=view.axes
    eye=view.eye
  }else if(me.bee&&!me.flower&&!me.comb){
    const load=(me.nectar||0)/World.nectarCapacity
    const hover=1-Math.min(1,Math.hypot(...(me.airVelocity||[]))/20)
    const low=Math.max(0,Math.min(1,(base[1]-270)/(World.flightArea.floor-270)))
    eye[1]=base[1]-2+1.5*low+hover*(1-low)*(1-.4*load)*Math.sin(frameTime*.0045)
  }
  if(!tree){
    // Leave room for the crown of the head below the first-person camera.
    eye=base.map((v,i)=>v-.35*axes[1][i]-.13*axes[2][i])
  }
  if(climbBlend){
    const t=Math.min(1,(performance.now()-climbBlend.start)/420)
    const blend=t*t*(3-2*t)
    eye=mix3(climbBlend.eye,eye,blend)
    const forward=norm3(mix3(climbBlend.axes[2],axes[2],blend))
    const right=norm3(cross3(forward,mix3(climbBlend.axes[1],axes[1],blend)))
    axes=[right,cross3(right,forward),forward]
    if(t===1)climbBlend=null
  }
  if(skin!==undefined){
    const k=World.pickBlock(skin,eye,axes[2],new Set(state.gone[skin]))
    targetBlock=k?{k,dir:axes[2]}:null
    el('eat').disabled=!k
  }
  let lens=Math.min(width*.46,height*(tree?.50:.43))
  const near=tree?3:.035
  if(window.chessTable?.playing&&World.nearChess(me)){
    eye=add3(base,[0,-85,0])
    const [x,,z]=delta3(base,World.chessBoard)
    lens=Math.min(width,height)*Math.hypot(x,z,67)/116
  }
  if(editing){
    const [x,y,z]=World.noticeBoard
    eye=[x,y-59,z+editing*86.3]
    axes=[[editing,0,0],[0,1,0],[0,0,-editing]]
    const scale=Math.min(width/122,Math.max(1,height-82)/54,height/88,8)
    lens=80*scale
    paper.style.width=94*scale+'px'
    paper.style.height=54*scale+'px'
    paper.style.fontSize=Math.max(13,Math.min(22,scale*4))+'px'
  }
  const camera=p=>{
    const d=delta3(p,eye)
    return [dot3(d,axes[0]),dot3(d,axes[1]),dot3(d,axes[2])]
  }
  const slopeX=width/(2*lens),slopeY=height/(2*lens)
  const marginX=Math.hypot(1,slopeX),marginY=Math.hypot(1,slopeY)
  function visible(center,r){
    const [x,y,z]=camera(center)
    return z+r>near&&Math.abs(x)<z*slopeX+r*marginX&&Math.abs(y)<z*slopeY+r*marginY
  }
  const screen=p=>[lens*p[0]/p[2],lens*p[1]/p[2]]
  const queue=[],tracks=[]
  const submerged=me.body?.ground&&eye[1]>290&&inRiver()
  function surface(poly,paint,edge,lettering,chessSquare,depth,batch){
    if(submerged&&poly.every(p=>p[1]<289))return
    const points=poly.map(camera),cut=[]
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length]
      if(a[2]>=near)cut.push(a)
      if((a[2]>=near)!==(b[2]>=near))cut.push(mix3(a,b,(near-a[2])/(b[2]-a[2])))
    }
    if(cut.length<3)return
    if(batch){batch.push(cut.map(screen));return}
    queue.push({paint,edge,lettering,chessSquare,z:depth??cut.reduce((s,p)=>s+p[2],0)/cut.length,poly:cut.map(screen)})
  }
  function fruit(i,center,size,chunk=null,growth=null){
    const gone=growth!=null?new Set():chunk?chunkGone(chunk):new Set(state.gone[i])
    for(const v of voxels){
      if(gone.has(v.k))continue
      const p=add3(center,[v.x*size,(v.y-3)*size,v.z*size])
      const rel=delta3(eye,p)
      dirs.forEach((d,j)=>{
        if(dot3(rel,d)<size*.5)return
        const k=key(...add3([v.x,v.y,v.z],d))
        if(shape.has(k)&&!gone.has(k))return
        const selected=growth==null&&!chunk&&skin===i&&targetBlock?.k===v.k
        const rgb=growth!=null?appleColor(v,growth):selected?[87,255,177]:state.ages[i]===null&&World.core.includes(v.k)?[201,122,55]:state.ages[i]===null&&World.anchors.includes(v.k)?[255,160,20]:v.skin?[239,57,71]:[255,191,94]
        const shade=[.91,.73,.77,1,.85,.97][j]
        surface(sides[j].map(k=>add3(p,corners[k].map(t=>t*size*.5))),
          'rgb('+rgb.map(t=>Math.round(t*shade)).join(',')+')',tree?'#962c40':'#71393a')
      })
    }
  }
  const tags=[]
  const origin=originForTail(skin)
  if(submerged)drawRiverBed(eye,surface,visible,frameTime)
  else if(tree){
    if(weather.snow>0){
      drawSnowTracks(snowTracks,state.now+frameTime-state.received,origin,eye,visible,(poly,paint,layer)=>{
        const group=tracks[layer]??=new Map()
        if(!group.has(paint))group.set(paint,[])
        surface(poly,paint,null,null,undefined,Infinity,group.get(paint))
      })
      if(!editing&&!window.chessTable?.playing)snowField(eye,origin,axes,visible,surface,frameTime/1000)
    }
    drawHives(origin,visible,surface)
    drawFlowers(origin,eye,visible,surface,(state.now+frameTime-state.received)/1000)
    drawGhosts(origin,visible,surface,state.now+frameTime-state.received,(center,player)=>{
      const v=camera(center)
      if(v[2]>near&&v[2]<950)tags.push({player,v,radius:24})
    },axes[2])
    if(me.bee)drawCourse(surface,visible)
    const boardCenter=camera(delta3(World.noticeBoard,origin).map((v,i)=>i===1?v-59:v))
    watchBoard(frameTime,!editing&&eye[2]>World.noticeBoard[2]+6&&boardCenter[2]>near&&
      Math.abs(boardCenter[0])<boardCenter[2]*slopeX&&Math.abs(boardCenter[1])<boardCenter[2]*slopeY)
    drawWaterfall(origin,surface,visible,frameTime)
    drawRiver(origin,surface,visible,frameTime)
    drawBridges(origin,surface,visible,eye)
  }
  if(tree&&(!weather.winter||weather.thaw>.18||submerged))drawFish(origin,surface,visible,eye,state.now+frameTime-state.received,submerged)
  if(tree&&visible(delta3(World.noticeBoard,origin),185)){
    drawHedge(origin,surface,visible)
    drawBoard(origin,surface,eye)
  }
  if(tree&&visible(delta3(World.rallyIsland,origin),185)){
    drawHedge(origin,surface,visible,World.rallyIsland)
    window.rallyUI?.draw(origin,surface,camera,screen,near,eye)
  }
  if(tree&&visible(delta3(World.chessBoard,origin),185)){
    drawHedge(origin,surface,visible,World.chessBoard)
    window.chessTable?.draw(origin,surface,camera,visible,eye)
  }
  if(tree)drawHedgehogs(origin,surface,p=>visible(p,46)&&camera(p)[2]<770)
  for(const piece of state.scraps||[]){
    if(piece.space===tailSpace(me)||tree&&piece.space==='orchard')drawPiece(piece,origin,surface,(p,r)=>visible(p,r)&&camera(p)[2]<950)
  }
  for(const player of state.players){
    if(!tree&&player.trailing?.apple===me.apple){
      drawPiece({space:'inside'+me.apple,color:player.id,links:player.trailing.cells},
        origin,surface,(p,r)=>visible(p,r))
      continue
    }
    if(tree&&player.bee){
      const center=delta3(player.body.x,origin)
      if(player.id!==id&&visible(center,26)){
        drawPlayerBee(player,center,frameTime/1000,surface)
        if(camera(center)[2]>near)tags.push({player,v:camera(center),radius:24})
      }
      continue
    }
    if(tree&&player.exposed){
      drawGroundTail(player,origin,surface,(p,r)=>visible(p,r)&&camera(p)[2]<950)
      continue
    }
    if(tree&&player.apple>=0&&(player.hanging||player.falling)){
      const center=delta3(add3(grove[player.tree],add3(World.fruitCenter(player.apple),appleOffset(player.apple))),origin)
      const outside=([x,y,z])=>add3(center,[x*10,(y-3)*10+2,z*10])
      drawWorm3D(player,outside(player.pos),origin,surface,camera,visible,axes,eye,tags,player.links.map(outside))
      continue
    }
    if(player.apple!==me.apple)continue
    const own=player.id===id
    const head=own?(tree&&skin===undefined&&!me.body.ground?sway(base):base):delta3(playerPosition(player),origin)
    const localTail=own&&motion?tailOffsetsAt(motion,frameTime).map(offset=>{
      const point=add3(base,offset)
      return tree&&!me.body.ground&&skin===undefined?sway(point):point
    }):null
    drawWorm3D(player,head,origin,surface,camera,visible,axes,eye,tags,localTail)
  }
  if(tree){
    const origin=me.body.ground?[0,0,0]:grove[me.tree]
    for(const [index,location] of grove.entries()){
      if(skin!==undefined&&index!==me.tree)continue
      const shift=delta3(location,origin)
      const distance=Math.hypot(shift[0]-eye[0],shift[2]-eye[2])
      if(!visible(shift,525))continue
      if(skin===undefined){
        for(const part of (distance>400?distantMesh:treeMesh)){
          if(part.twig||!visible(add3(part.center,shift),part.radius))continue
          const poly=windMesh(part,index).map(p=>add3(p,shift))
          surface(poly,leafPaint[part.leaf-1]||['#ad613a','#874427','#c77c46'][part.wood])
        }
      }
      ends.forEach((n,slot)=>{
        for(const view of appleViews(index*ends.length+slot)){
          const {i,scale,growing}=view
          const offset=skin===undefined?view.offset:delta3(view.offset,appleOffset(skin))
          const center=add3(add3(add3(joints[n],shift),[0,67,0]),offset)
          if(!growing)for(const chunk of state.chunks?.[i]||[]){
            const pos=add3(center,delta3(chunkOffset(i,chunk),view.offset))
            if(visible(pos,50))fruit(i,pos,10,chunk)
          }
          if(!visible(center,50))continue
          const growth=growing?state.growth[i]:null
          if((growing||!state.gone[i].length)&&Math.hypot(...delta3(center,eye))>370){
            const ring=Array.from({length:10},(_,k)=>{
              const a=k*TWO_PI/10
              return center.map((v,j)=>v+scale*(30*cos(a)*axes[0][j]+32*sin(a)*axes[1][j]))
            })
            surface(ring,'rgb('+appleColor({y:3},growth).join(',')+')','#a11c38')
          }else fruit(i,center,10*scale,null,growth)
        }
      })
    }
  }else{
    fruit(me.apple,[0,3,0],1)
    if(me.hanging){
      // Show neighboring trees in the same frame as the projected flight.
      const here=add3(add3(grove[me.tree],World.fruitCenter(me.apple)),rock(me.apple))
      for(const [tree,location] of grove.entries()){
        const shift=delta3(location,here)
        if(!visible(shift.map(v=>v/10),55))continue
        for(let slot=0;slot<ends.length;slot++){
          const i=tree*ends.length+slot
          if(i===me.apple||state.ages[i]!==null||state.gone[i].length===cells.length)continue
          const center=add3(shift,add3(World.fruitCenter(i),rock(i))).map((v,k)=>v/10+(k===1?3:0))
          if(visible(center,5))fruit(i,center,1)
        }
        for(const part of distantMesh){
          if(part.twig||!visible(add3(part.center,shift).map(v=>v/10),part.radius/10+3))continue
          const poly=part.poly.map(point=>add3(point,shift).map((v,k)=>v/10+(k===1?2.8:0)))
          surface(poly,leafPaint[part.leaf-1]||['#ad613a','#874427','#c77c46'][part.wood])
        }
      }
    }
    for(const chunk of state.chunks?.[me.apple]||[]){
      const offset=delta3(chunkOffset(me.apple,chunk),appleOffset(me.apple))
      fruit(me.apple,add3([0,3,0],offset.map(v=>v/10)),1,chunk)
    }
  }
  const ctx=drawingContext
  ctx.save()
  if(submerged){
    ctx.fillStyle='#10566b'
    ctx.fillRect(-width/2,-height/2,width,height)
  }else if(me.body?.ground)drawMeadow(ctx,eye,axes,lens)
  paintSnowTracks(ctx,tracks,width,height)
  // Draw the followed bee last so a branch between camera and bee cannot hide it.
  queue.sort((a,b)=>b.z-a.z)
  if(chasing){
    const first=queue.length
    drawPlayerBee(me,base,frameTime/1000,surface,lookYaw)
    const model=queue.splice(first)
    queue.push(...model.sort((a,b)=>b.z-a.z))
  }
  for(const item of queue){
    if(submerged)ctx.globalAlpha=Math.max(.08,1-item.z/300)
    if(item.chessSquare!==undefined&&World.nearChess(me))window.chessTable.capture(item)
    ctx.beginPath()
    for(const p of item.poly)ctx.lineTo(...p)
    ctx.closePath()
    ctx.fillStyle=item.paint
    ctx.fill()
    ctx.strokeStyle=item.edge||item.paint
    ctx.lineWidth=tree?.7:4
    ctx.stroke()
    if(item.lettering){
      ctx.save()
      boardFace={poly:item.poly,side:item.lettering.side,eye,axes,lens,plane:item.lettering}
      ctx.clip()
      if(!editing)drawBoardText(ctx,item.lettering,camera,screen,near)
      ctx.restore()
    }
  }
  if(submerged){
    ctx.globalAlpha=1
    const haze=ctx.createLinearGradient(0,-height/2,0,height/2)
    haze.addColorStop(0,'#52d3ce36')
    haze.addColorStop(1,'#032a4555')
    ctx.fillStyle=haze
    ctx.fillRect(-width/2,-height/2,width,height)
  }
  ctx.restore()
  if(editing)return
  if(preview){
    const origin=World.launchPoint(me.apple,[0,0,0],rock(me.apple))
    drawFlightPreview(ctx,p=>{
      const v=camera(delta3(p,origin).map(n=>n/10))
      return v[2]>.18?screen(v):null
    })
  }
  for(const {player,v,radius} of tags){
    const [x,y]=screen(v)
    nameTag(player,x,y-radius*lens/v[2]-16)
  }
  noStroke()
  textAlign(CENTER,CENTER);textSize(14)
  noFill();stroke('#071126');strokeWeight(5);circle(0,0,16)
  stroke('#62ffce');strokeWeight(2);circle(0,0,16);point(0,0)
  noStroke();fill('#091326df');rect(-124,height*.4-17,248,34,10)
  if(me.body?.ground&&!window.chessTable?.playing)orchardMap(axes)
  if(me.bee&&!chasing){
    // A heavier load and climbing both require a wider wing stroke.
    const load=(me.nectar||0)/World.nectarCapacity
    const climb=Math.max(0,-(me.airVelocity?.[1]||0)/20)
    const strokeWidth=.25+.08*load+.06*climb
    ctx.save()
    ctx.fillStyle='rgba(202,239,255,.52)'
    ctx.strokeStyle='rgba(240,253,255,.8)'
    ctx.lineWidth=2
    for(const side of [-1,1]){
      ctx.beginPath()
      ctx.ellipse(side*width*.48,height*.29,width*.105,height*.038,
        side*(.7+strokeWidth*Math.sin(frameTime*.047))+beeBank,0,2*Math.PI)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
  if(me.bee)drawCourseGuide(ctx,camera,screen,lens,frameTime)
  if(me.bee&&!me.course){
    fill('#302419ed');rect(-124,height*.4-50,248,30,9)
    fill('#ffdb67')
    text('Nektar '+(me.nectar||0)+' / '+World.nectarCapacity+'     ·     Mesi tarus '+(state.honey||0),0,height*.4-35)
  }
  const beeHint=me.bloom!=null?(touchUI?'Maandu õiele':'Tühik · Maandu õiele'):me.bee?flightHint(me):
    World.atHive(me)?'Keeruta · '+Math.floor(Math.abs(me.spin||0)*180/Math.PI)+'° / 1080°':null
  fill('#ffffff');text(beeHint||(skin!==undefined?(targetBlock?(touchUI?'Hammusta':'Tühik · hammusta'):'Sihi õuna · R'):me.flight?'Lend':state.hedgehogs?.some(h=>h.target===id)?'Siil jälitab sind!':me.falling?'Kukud…':me.hanging?swingGuide():tree?(me.body.ground?(me.body.bridge?'Sild':onIce()?'Jääl':belowIce()?'Jääauk on idas':inRiver()?(me.body.diving?'↑ Pinnale':'↓ Sukeldu'):World.nearRally(me)?'Õunaralli · F':World.nearChess(me)?window.chessTable.hint():boardFace&&canWrite(boardFace.side)?'Klõpsa tahvlil':'Maapind'):me.body.limb<=3?'Tüvi':'Oks'):'↑  '+focus.label),0,height*.4)
}

// Local coordinates: snout along +X, height above the grass along +Y.
function hedgehogMesh(){
  const faces=[]
  function ball(x,y,z,a,b,c,palette,n=8){
    let prev
    for(let j=0;j<=4;j++){
      const lat=(j/4-.5)*Math.PI
      const ring=Array.from({length:n},(_,k)=>{
        const t=k*2*Math.PI/n
        return [x+a*Math.cos(lat)*Math.cos(t),y+b*Math.sin(lat),z+c*Math.cos(lat)*Math.sin(t)]
      })
      if(prev)for(let k=0;k<n;k++){
        const m=(k+1)%n
        faces.push([[prev[k],prev[m],ring[m],ring[k]],palette[j-1]])
      }
      prev=ring
    }
  }
  const coat=['#412a24','#603c2b','#875436','#af7747']
  const cream=['#915336','#c68453','#eab579','#ffda98']
  const black=['#100f19','#231920','#33242a','#58414a']
  ball(-3,15,0,21,15,16,coat,12)
  // Staggered rows of two-tone quills.
  for(let row=0;row<6;row++){
    const x=-19+row*5.7,r=Math.sqrt(1-((x+3)/21)**2)
    for(let j=0;j<10;j++){
      const t=(j+.5*(row%2))*Math.PI/9.5
      const u=Math.sin(t),v=Math.cos(t)
      const root=[x,15+14*r*u,15*r*v]
      const tip=[x-6,root[1]+u*9,root[2]+v*9]
      const base=[[x-4,root[1],root[2]],[x+3,root[1]+3*v,root[2]-3*u],[x+3,root[1]-3*v,root[2]+3*u]]
      for(let k=0;k<3;k++){
        const a=base[k],b=base[(k+1)%3]
        const c=mix3(a,tip,.65),d=mix3(b,tip,.65)
        faces.push([[a,b,d,c],coat[k]],[[c,d,tip],k===0?'#c79358':'#ffdb98'])
      }
    }
  }
  ball(15,14,0,13,11,12,cream)
  ball(24,11,0,8,6,7,cream)
  ball(31,12,0,3.8,3.5,4,black)
  for(const side of [-1,1]){
    ball(12,23,side*10,4,5,3,coat,6)
    ball(15,23,side*10,2,3,2,cream,6)
    ball(23,17,side*8,3,3,3,black,6)
    ball(25,18.3,side*9.4,.85,.85,.85,Array(4).fill('#fffaf0'),4)
  }
  return faces
}
let hogMesh
function hogPosition(h,origin){
  const t=Math.min(1,(performance.now()-state.received)/90)
  return delta3([h.from[0]+(h.x-h.from[0])*t,290,h.from[1]+(h.z-h.from[1])*t],origin)
}
const riddles=[[
  'Mul pole suud, kuid möirgan.',
  'Mu juuksed on langev vesi.',
  'Mu kõrval peitub salakoobas.',
  'Seal ootab seiklus',
  'ainult julgeid. Kes ma olen?'
],[
  'Kuldkroon, kus langeb jõgi',
  'ja kalju sees hõõgub tuli?',
  'Viis punast silma seal',
  'ootavad sind. Astu siis,',
  'kui põrand on tume.'
],[
  'Rubiin, kus müriseb vesi,',
  'ent välk lööb maa all?',
  'Seitse sinist tähte',
  'peitub seal kivide vahel.',
  'Astu, kui välk kustub.'
],[
  'Safiir, kus langeb jõgi,',
  'aga tõusevad ogad?',
  'Seal valvab varjude silm',
  'üheksat rohelist tähte.',
  'Astu, kui ogad peituvad.'
],[
  'Smaragd, kus jõgi kukub,',
  'seal kuu end imetleb.',
  'Kümme tähte kivis peidus.',
  'Mis näitab su nägu,',
  'kuid ise ei näe?'
],[
  'Teemant, mis helgib',
  'kose kõrval ka öösel?',
  'Kui kümme tähte leiad,',
  'siis vaatab sulle vastu',
  'üks tuttav nägu.'
]]
let riddle=riddles[0],writingTime=0
let restingAt=null,restStart=0,lastReadingFrame=0,reading=0,caveOpen=false
const inscriptionLifetime=10000,searchTime=120000
let eraseAt=Infinity,caveDeadline=Infinity,waitForReturn=false,boardDelay=3000
function expireMagic(now){
  if(now>=eraseAt){
    reading=lastReadingFrame=0
    eraseAt=Infinity
  }
  if(now>=caveDeadline){
    caveOpen=false
    caveDeadline=Infinity
  }
}
function watchBoard(now,looking){
  const pos=me.body?.x
  if(!World.nearBoard(me)||pos[2]<=World.noticeBoard[2]+6){
    restingAt=null
    waitForReturn=false
    eraseAt=Infinity
    reading=lastReadingFrame=0
    return
  }
  if(waitForReturn)return
  if(!restingAt||Math.hypot(...delta3(pos,restingAt))>1){
    restingAt=pos.slice()
    restStart=now
    lastReadingFrame=0
    if(!reading) return
  }
  if(!looking||(!reading&&now-restStart<boardDelay)){
    lastReadingFrame=0
    return
  }
  if(!reading){
    riddle=riddles[me.diamond?5:World.caveLevel(me)]
    writingTime=riddle.join('').length*55
  }
  reading+=lastReadingFrame?Math.min(100,now-lastReadingFrame):1
  lastReadingFrame=now
  if(reading>=writingTime){
    eraseAt=now+inscriptionLifetime
    waitForReturn=true
    boardDelay=5000
    if(!caveOpen||caveDeadline!==Infinity)caveDeadline=now+searchTime
    caveOpen=true
  }
}

let boardPosts=[]
function drawBoardText(ctx,{x,y,z,side},camera,screen,near){
  // Project each glyph's local axes so the lines follow the board in perspective.
  const at=(u,v)=>camera([x+side*u,y+v,z])
  if(at(0,0)[2]>540)return
  ctx.font='bold 32px Arial'
  ctx.textBaseline='top'
  const direction=screen(at(1,0))[0]>screen(at(0,0))[0]?1:-1
  function line(text,top,size,color,start=-42,right=false,limit=41){
    let u=start
    ctx.fillStyle=color
    const chars=Array.from(text)
    if(right){
      let length=0
      for(let i=0;i<chars.length;i++){
        const w=ctx.measureText(chars[i]).width*size/32
        if(length+w>41){chars.splice(i,chars.length,'…');length+=size;break}
        length+=w
      }
      u-=length
    }
    for(let i=0;i<chars.length;i++){
      const end=u+ctx.measureText(chars[i]).width*size/32
      const truncate=!right&&end>Math.min(42,start+limit)&&i<chars.length-1
      const p=at(direction*u,top)
      if(p[2]>near+1){
        const [a,b]=screen(p),[c,d]=screen(at(direction*(u+1),top)),[e,f]=screen(at(direction*u,top+1))
        ctx.save()
        ctx.transform(c-a,d-b,e-a,f-b,a,b)
        ctx.scale(size/32,size/32)
        ctx.fillText(truncate?'…':chars[i],0,0)
        ctx.restore()
      }
      if(truncate)break
      u=end
    }
  }
  if(side===1&&reading){
    ctx.fillStyle='#192439'
    ctx.fillRect(-width,-height,width*2,height*2)
    ctx.shadowColor='#69ffdf'
    ctx.shadowBlur=6
    let count=Math.ceil(reading/55)
    for(const [i,row] of riddle.entries()){
      if(count<=0)break
      line(row.slice(0,count),-81+i*9.5,5,i<2?'#a1ffe7':'#ffe49a',-41,false,83)
      count-=row.length
    }
    return
  }
  const posts=boardPosts.filter(post=>post.side===side)
  const runs=layers[side]||[]
  if(runs.length){
    ctx.fillStyle='#162e42'
    ctx.beginPath()
    for(const [left,row,end] of runs){
      const a=left/5-47,b=end/5-47,t=row/5-86
      const corners=[at(a,t),at(b,t),at(b,t+.21),at(a,t+.21)]
      if(corners.some(p=>p[2]<=near))continue
      ctx.moveTo(...screen(corners[0]))
      for(let j=1;j<4;j++)ctx.lineTo(...screen(corners[j]))
      ctx.closePath()
    }
    ctx.fill()
  }
  if(!posts.length&&!runs.length){
    line('TEATED',-73,10,'#794025')
    line('Jäta tervitus!',-57,7,'#243534')
  }
  const legacy=posts.filter(p=>p.u==null).slice(0,2)
  posts.forEach(post=>{
    const {name,message,u,v}=post
    if(u!=null){
      const start=u*94-47,top=v*54-86-(v>.5?8:0)
      line(message,top,4,'#182e31',start,u>.5)
      line(name,top+4.5,3,'#974622',start,u>.5)
      return
    }
    const i=legacy.indexOf(post)
    if(i<0)return
    line(name,-82+24*i,5.5,'#974622')
    line(message,-75+24*i,7,'#182e31')
  })
}

function drawHedge(origin,surface,visible,center=World.noticeBoard){
  const [x,y,z]=delta3(center,origin)
  const {radius,halfWidth}=World.hedge
  const count=40,step=2*Math.PI/count
  const point=(angle,r,h)=>[x+Math.sin(angle)*r,y-h,z-Math.cos(angle)*r]
  function section(i){
    const a=i*step,h=51+4*Math.sin(i*4.7)+3*Math.cos(i*1.3)
    return [[-1,-3],[-1,h-10],[-.65,h],[.65,h],[1,h-10],[1,-3]]
      .map(([w,t])=>point(a,radius+w*halfWidth,t))
  }
  const greens=['#266348','#438852','#79b85b','#549a48','#21583b']
  const leaves=['#75b957','#479958','#94c962','#39804b']
  for(let i=0;i<count;i++){
    const a=(i+.5)*step
    if(!visible(point(a,radius,25),40))continue
    const left=section(i),right=section((i+1)%count)
    for(let j=0;j<5;j++){
      surface([left[j],right[j],right[j+1],left[j+1]],greens[j])
    }
    for(const side of [-1,1])for(let k=0;k<4;k++){
      const b=a+step*(.34*Math.sin(i*13+k*5))
      const h=7+k*9+4*Math.sin(i*5+k),r=radius+side*(halfWidth+1)
      surface([point(b-.038,r,h),point(b,r,h+5),point(b+.038,r,h+2),
        point(b,r+side*2,h-3)],leaves[(i+k)%4])
    }
  }
}

function drawBoard(origin,surface,eye){
  const [x,y,z]=delta3(World.noticeBoard,origin)
  function panel(left,top,w,h,depth,color){
    surface([[left,top],[left+w,top],[left+w,top+h],[left,top+h]]
      .map(([u,v])=>[x+u,y+v,z+depth]),color)
  }
  // Only submit outward faces. Hidden faces can otherwise sort in front
  // of the writing surface when viewed at a shallow angle.
  function timber(left,top,w,h,d,showTop=false){
    for(const side of [-1,1]){
      if(side*(eye[2]-z)>d)panel(left,top,w,h,side*d,'#93502b')
      const u=x+left+(side>0?w:0)
      if(side*(eye[0]-u)>0)
        surface([[u,y+top,z-d],[u,y+top,z+d],[u,y+top+h,z+d],[u,y+top+h,z-d]],'#60341f')
      const level=y+top+(side>0?h:0)
      if((side>0||showTop)&&side*(eye[1]-level)>0)
        surface([[left,-d],[left+w,-d],[left+w,d],[left,d]].map(([u,v])=>[x+u,level,z+v]),
          side>0?'#60341f':'#ecac5c')
    }
  }
  const bottom=-27,top=-90
  for(const u of [-42,34])timber(u,bottom,8,4-bottom,4)
  timber(-52,top,104,bottom-top,6)
  timber(-57,top-8,114,8,9,true)
  const side=Math.sign(eye[2]-z)
  if(Math.abs(eye[2]-z)<=6)return
  const front=z+side*6.3
  surface([[x-47,y-86,front],[x+47,y-86,front],[x+47,y-32,front],[x-47,y-32,front]],
    '#fff0bd','#d59b56',{x,y,z:front,side})
}

function drawHedgehogs(origin,surface,visible){
  for(const h of state.hedgehogs||[]){
    const base=hogPosition(h,origin)
    if(!visible(base))continue
    hogMesh??=hedgehogMesh()
    const c=Math.cos(h.angle),s=Math.sin(h.angle)
    const stride=Math.sin(breezeTime*(h.target===null?10:21))*(.2+.008*(h.hunger??60))
    const local=([x,y,z])=>[base[0]+x*c-z*s,base[1]-y-Math.abs(stride),base[2]+x*s+z*c]
    for(const [poly,color] of hogMesh)surface(poly.map(local),color)
    for(const x of [-12,11])for(const z of [-8,8]){
      const step=stride*Math.sign(x*z)
      const foot=x+step*4,lift=Math.max(0,step*3)
      const toe=[[foot-4,lift,z-3],[foot+5,lift,z-3],[foot+5,lift,z+3],[foot-4,lift,z+3]]
      for(let j=0;j<4;j++)surface([toe[j],toe[(j+1)%4],[x,12,z]].map(local),'#60382b')
    }
  }
}

// Neighbouring rounded prints overlap. Replace the previous shade inside
// each path instead of adding opacity when a print changes age groups.
let snowLayer
function paintSnowTracks(ctx,tracks,w,h){
  if(!tracks.length)return
  snowLayer??=document.createElement('canvas')
  if(snowLayer.width!==w||snowLayer.height!==h){
    snowLayer.width=w
    snowLayer.height=h
  }
  const layer=snowLayer.getContext('2d')
  layer.setTransform(1,0,0,1,w/2,h/2)
  ctx.save()
  for(const [index,shades] of tracks.entries()){
    const shadow=index===1
    layer.clearRect(-w/2,-h/2,w,h)
    // Oldest first, so a fresh pass also renews a partly covered track.
    for(const [paint,polys] of shades){
      if(!polys.length)continue
      layer.beginPath()
      for(const poly of polys){
        layer.moveTo(...poly[0])
        for(let i=1;i<poly.length;i++)layer.lineTo(...poly[i])
        layer.closePath()
      }
      // Opaque shades interpolate cleanly at antialiased joins. White is
      // neutral for multiply, black for screen, so fading leaves no outline.
      const alpha=parseInt(paint.slice(-2),16)/255
      const rgb=[1,3,5].map(i=>parseInt(paint.slice(i,i+2),16))
      const mix=rgb.map(v=>Math.round(shadow?255-(255-v)*alpha:alpha*v))
      layer.fillStyle='rgb('+mix.join(',')+')'
      layer.fill()
    }
    ctx.globalCompositeOperation=shadow?'multiply':'screen'
    ctx.drawImage(snowLayer,-w/2,-h/2)
  }
  ctx.restore()
}

// Lay the print below the river, bridges and all moving objects. Successive
// rounded ends overlap so turns leave one continuous depression in the snow.
function drawSnowTracks(tracks,now,origin,eye,visible,mark){
  const px=eye[0]+origin[0],pz=eye[2]+origin[2],y=289.8-origin[1]
  for(const [stamp,x,z,u,v,kind] of tracks){
    const fresh=Math.min(1,1-(now-stamp)/weather.coverMs)
    if(fresh<=0||Math.abs(x-px)>480||Math.abs(z-pz)>480)continue
    const a=x-origin[0],b=z-origin[2],dx=u-x,dz=v-z
    if(!visible([a,y,b],23))continue
    const length=Math.hypot(dx,dz)
    if(!length)continue
    const c=dx/length,s=dz/length
    const point=(along,across)=>[a+c*along-s*across,y,b+s*along+c*across]
    const r=1.3+4.1*Math.sqrt(fresh)
    const shade=fresh*weather.snow
    const ink=(color,strength)=>color+Math.round(strength*shade).toString(16).padStart(2,'0')
    if(kind==='paw'){
      const pad=(along,across,w,h,layer)=>mark(Array.from({length:8},(_,j)=>{
        const t=j*Math.PI/4
        return point(along+w*Math.cos(t),across+h*Math.sin(t))
      }),layer?ink('#486881',188):ink('#f8fdff',200),layer)
      const size=.55+.45*fresh
      pad(-1,0,3.8*size,4.2*size,0)
      pad(-1,0,2.7*size,3.2*size,1)
      for(let j=-2;j<=2;j++)pad(3.6-.42*j*j,j*1.95,1.3*size,.81*size,1)
      continue
    }
    const strip=(w,paint,layer)=>mark([point(-w,0),point(-w*.5,-w*.86),point(0,-w),
      point(length,-w),point(length+w*.5,-w*.86),point(length+w,0),
      point(length+w*.5,w*.86),point(length,w),point(0,w),point(-w*.5,w*.86)],paint,layer)
    strip(r+1.6,ink('#f8fdff',195),0)
    strip(r,ink('#547b99',166),1)
    if(Math.abs(x-px)+Math.abs(z-pz)<230){
      // Snow settles unevenly in the groove before it disappears.
      for(let j=0;j<3;j++){
        const seed=Math.sin(x*37+z*13+j*3)*473.29
        const at=length*(seed-Math.floor(seed)),side=3.1*Math.sin(seed)
        const w=.16+1.75*(1-fresh)
        mark([point(at-w,side),point(at,side-w*.7),point(at+w,side),point(at,side+w*.7)],ink('#f5fcff',210),2)
      }
    }
  }
}

// Fixed world positions keep flakes moving past the camera as the player turns.
const snowSeeds=Array.from({length:1250},(_,i)=>{
  const fraction=n=>n-Math.floor(n)
  return [fraction(i*.754877666),fraction(i*.569840296),fraction(i*.4385791),fraction(i*.318309886)]
})
function snowField(eye,origin,axes,visible,surface,time){
  const wrap=v=>v-420*Math.floor((v+210)/420)
  const [right,down]=axes
  for(const [a,b,c,k] of snowSeeds){
    if(c>=Math.max(0,1-weather.thaw*3))continue
    const x=wrap(420*a+time*(5+k*3)+4*Math.sin(time+25*b)-eye[0]-origin[0])
    const y=wrap(420*b+time*(22+k*17)-eye[1]-origin[1])
    const z=wrap(420*c+3*Math.sin(time*.7+a*60)-eye[2]-origin[2])
    const below=y+eye[1]+origin[1]-289.7
    if(below>=0){
      // Once a flake touches the meadow it stops drifting and blends into the snow.
      const age=below/(22+k*17)
      if(age>2.8)continue
      const t=time-age
      const u=eye[0]+wrap(420*a+t*(5+k*3)+4*Math.sin(t+25*b)-eye[0]-origin[0])
      const v=eye[2]+wrap(420*c+3*Math.sin(t*.7+a*60)-eye[2]-origin[2])
      const h=289.7-origin[1]
      if(!visible([u,h,v],2)||World.riverAt(u+origin[0],v+origin[2]))continue
      const w=(.6+k*.7)*(1-age/2.8)
      surface([[u-w,h,v],[u,h,v+w],[u+w,h,v],[u,h,v-w]],'#f6fcffe0','#00000000',null,undefined,Infinity)
      continue
    }
    const center=[eye[0]+x,eye[1]+y,eye[2]+z]
    if(!visible(center,1))continue
    const d=Math.hypot(x,y,z)
    if(d<9||d>210)continue
    const r=Math.min((.24+k*.52)*Math.min(1,d/65),(.3-below)/1.25)
    const tip=(axis,n)=>center.map((v,j)=>v+axis[j]*r*n)
    surface([tip(right,-1),tip(down,-1.25),tip(right,1),tip(down,1.25)],d<100?'#ffffffed':'#ebf8ffae')
  }
}
function orchardSnow(ctx,time){
  const w=width/unit,h=height/unit
  ctx.save()
  ctx.fillStyle='#f3fcff'
  for(let i=0;i<200*(1-weather.thaw*3);i++){
    const [a,b,c,k]=snowSeeds[i]
    const x=((a+time*(6+4*k)/w)%1-.5)*w+5*Math.sin(time+30*b)
    const y=((b+time*(35+50*c)/h)%1-.5)*h
    ctx.globalAlpha=.35+.6*k
    ctx.beginPath();ctx.arc(x,y,.6+1.9*k,0,Math.PI*2);ctx.fill()
  }
  ctx.restore()
}

// Intersect screen rays with a horizontal meadow. The grass stays in world
// coordinates so nearby details give a sense of speed while crawling.
function drawMeadow(ctx,eye,axes,lens){
  const [right,down,forward]=axes
  const horizon=Math.max(-height/2,Math.min(height/2,-lens*forward[1]/Math.max(.0001,down[1])))
  const sky=ctx.createLinearGradient(0,-height/2,0,height/2)
  sky.addColorStop(0,blendSeason('#243957','#387eb3'))
  sky.addColorStop(1,blendSeason('#b3ccdf','#d3f4ff'))
  ctx.fillStyle=sky
  ctx.fillRect(-width/2,-height/2,width,height)
  const turf=ctx.createLinearGradient(0,horizon,0,height/2+1)
  turf.addColorStop(0,blendSeason('#b7d0df','#365f57'))
  turf.addColorStop(.35,blendSeason('#dbeaf3','#204b43'))
  turf.addColorStop(1,blendSeason('#aac6dd','#0e342d'))
  ctx.fillStyle=turf
  ctx.fillRect(-width/2,horizon,width,height/2-horizon)
  const hash=n=>{const x=Math.sin(n*17.53)*4391.42;return x-Math.floor(x)}
  const grid=19
  for(let x=Math.floor(eye[0]/grid)-18;x<=Math.floor(eye[0]/grid)+18;x++){
    for(let z=Math.floor(eye[2]/grid)-18;z<=Math.floor(eye[2]/grid)+18;z++){
      const n=x*189+z
      const rel=[(x+hash(n))*grid-eye[0],290-eye[1],(z+hash(n+27))*grid-eye[2]]
      const depth=dot3(rel,forward)
      if(depth<4)continue
      const scale=lens/depth,u=dot3(rel,right)*scale,v=dot3(rel,down)*scale
      if(Math.abs(u)>width/2+15||Math.abs(v)>height/2+60)continue
      const h=scale*(2+hash(n+7)*4)
      if(weather.snow>0&&weather.snow<1&&hash(n+12)<.21){
        const patch=h*(1.6+hash(n+9))*Math.sqrt(weather.snow)
        ctx.fillStyle='rgba(233,247,255,'+(.82*Math.sin(Math.PI*weather.snow))+')'
        ctx.beginPath();ctx.ellipse(u,v,patch,patch*.33,0,0,Math.PI*2);ctx.fill()
      }
      if(hash(n+19)<weather.snow){
        ctx.fillStyle=hash(n+3)>.5?'#edf8ff':'#97b6d18c'
        ctx.beginPath();ctx.ellipse(u,v,h*.64,h*.13,0,0,Math.PI*2);ctx.fill()
        continue
      }
      ctx.fillStyle=hash(n+3)>.5?'#4c9366':'#34795c'
      ctx.beginPath()
      ctx.moveTo(u-h*.35,v);ctx.lineTo(u-h*.6,v-h*.7);ctx.lineTo(u,v-h*.23)
      ctx.lineTo(u+h*.24,v-h);ctx.lineTo(u+h*.23,v)
      ctx.fill()
    }
  }
}

// The cliff is beyond the eastern walking boundary. Its pool reaches the meadow.

let cliffMesh
function buildCliff(){
  const mesh=[]
  const face=(points,paint,depth)=>mesh.push({points,paint,depth})
  const ring=(u,h,d,w,r,n,phase=0)=>Array.from({length:n},(_,i)=>{
    const a=phase+i*2*Math.PI/n
    return [u+w*Math.cos(a),h,d+r*Math.sin(a)]
  })
  function rock(u,d,h,w,r,seed){
    const base=ring(u,-2,d,w,r,7,seed)
    const rim=ring(u+3,h,d-4,w*.85,r*.86,7,seed)
    const cap=ring(u+3,h+6,d-4,w*.71,r*.71,7,seed)
    for(let i=0;i<7;i++){
      const j=(i+1)%7
      const shade=['#39475b','#55677a','#46596d','#293c52','#627687'][(i+seed)%5]
      face([base[i],base[j],rim[j],rim[i]],shade)
      face([rim[i],rim[j],cap[j],cap[i]],i%2?'#477e61':'#59916a')
    }
    face(cap,blendSeason('#effaff','#79ab68'))
  }
  for(const [i,h] of [63,112,148,222,193,172,174,172,211,256,186,126,76].entries()){
    const u=(i-6)*39,d=Math.abs(i-6)<2?-46:-17+(i%3)*9
    rock(u,d,h,Math.abs(u)===78?22:34,44,i)
    if(Math.abs(u)>90){
      rock(u+8,37,h*.46,33,26,i+2)
      if(i%2===0||i===3){
        const height=45+i%4*11
        for(let j=0;j<3;j++){
          const base=ring(u,h+4+j*height*.22,d,26-5*j,22-4*j,6)
          for(let k=0;k<6;k++)face([base[k],base[(k+1)%6],[u,h+height*(.64+j*.22),d]],
            ['#14534f','#23705c','#398963'][(k+j)%3])
        }
      }
    }
  }
  for(const side of [-1,1]){
    rock(side*88,17,115+side*22,24,25,4)
    rock(side*111,53,38,26,18,3)
    rock(side*147,36,26,23,20,1)
  }
  // Non-overlapping bands avoid drawing the entire pond over the falling water.
  const shore=ring(0,.6,55,157,117,32)
  let inner=shore.map(()=>[0,.6,55])
  for(const [i,paint] of ['#18768a','#238f9b','#39abb1','#71cdc3'].entries()){
    const outer=shore.map(([u,h,d])=>[u*(i+1)/4,h,55+(d-55)*(i+1)/4])
    for(let k=0;k<32;k++){
      const j=(k+1)%32
      face([inner[k],outer[k],outer[j],inner[j]],paint,Infinity)
    }
    inner=outer
  }
  return mesh
}
function drawWaterfall(origin,surface,visible,ms){
  const [x,y,z]=delta3(falls,origin)
  if(!visible([x-35,y-135,z],355))return
  const world=([u,h,d])=>[x-d,y-h,z+u]
  const face=(poly,paint)=>surface(poly.map(world),paint)
  cliffMesh??=buildCliff()
  for(const part of cliffMesh)surface(part.points.map(world),part.paint,null,null,undefined,part.depth)
  const time=ms/1000
  if(caveOpen){
    // Recess the mouth behind a faceted stone arch beside the spray.
    const arch=[[-36,0],[-34,41],[-21,65],[3,74],[26,61],[37,34],[39,0]]
    const rim=(scale,d)=>arch.map(([u,h])=>[159+u*scale,h*scale,d])
    const outer=rim(1.35,54),lip=rim(1,91),inner=rim(.76,72)
    face(inner,'#08091c')
    for(let i=0;i<6;i++){
      const j=i+1
      face([outer[i],outer[j],lip[j],lip[i]],['#46596d','#627687','#759188'][i%3])
      face([lip[i],lip[j],inner[j],inner[i]],i%2?'#202139':'#312c50')
    }
    face([lip[0],inner[0],inner[6],lip[6]],'#423859')
    for(const u of [128,135,184,191]){
      const h=12+8*Math.sin(u),glow=Math.sin(time*2+u)>0
      face([[u-4,1,93],[u,h,94],[u+4,1,93]],glow?'#90ffe6':'#46bcca')
    }
  }
  // Water leaves the lip horizontally and accelerates as it falls.
  for(let i=0;i<12;i++){
    const u=(i-6)*10
    const flow=(t,side)=>[(u+side)*(1+.09*t),179-177*t*t,-6+(54+4*Math.sin((i+side/10)*1.6))*t]
    const paint=['#54c8e6','#9cecf4','#45b5db','#78dced','#b6f5f9'][i%5]
    for(let j=0;j<6;j++){
      const a=j/6,b=(j+1)/6
      face([flow(a,0),flow(a,10),flow(b,10),flow(b,0)],paint)
    }
    const crest=8+3*Math.sin(time*5+i*4)
    face([[u*1.1-2,1,62],[u*1.1,crest,58],[u*1.1+8,crest+2,57],[u*1.1+13,1,62]],'#bbf6fc')
    for(let j=0;j<3;j++){
      const a=(time*.76+i*.217+j/3)%1,b=Math.min(1,a+.07)
      const glint=(t,s)=>{const p=flow(t,s);p[2]+=3;return p}
      face([glint(a,2),glint(a,6),glint(b,7),glint(b,3)],'#e5fcff')
    }
  }
  for(let i=0;i<48;i++){
    const t=(time*(1.1+i%4*.19)+i*.371)%1
    const u=65*Math.sin(i*17)+9*t*Math.cos(i),d=53+23*t+6*Math.cos(i*3)
    const h=3+(i%3?25:72)*t*(1-t),r=(1-t)*(4+i%6)+.6
    face([[u-r,h,d],[u,h+r,d],[u+r,h,d],[u,h-r,d]],i%3?'#e1ffff':'#9ce5ef')
  }
  for(let i=0;i<24;i++){
    const u=110*Math.sin(i*5),d=89+34*Math.cos(i*7)+9*Math.sin(time+i)
    const w=7+4*Math.sin(time*2+i)
    face([[u-w,1,d],[u,1,d+2],[u+w,1,d],[u,1,d-2]],'#a1e9e5')
  }
}

function drawBridges(origin,surface,visible,eye){
  const {bridgeHeight,bridgeLength:L,bridgeWidth:W}=World
  for(const bridge of World.bridges){
    const [x,y,z]=delta3([bridge.x,290,bridge.z],origin)
    if(!visible([x,y-25,z],160))continue
    const p=(u,v,h=0)=>[x+u,y-bridgeHeight(v)-h,z+v]
    const quad=(a,b,c,d,paint)=>surface([a,b,c,d],paint)
    for(let i=0;i<32;i++){
      const a=-L+i*L/16,b=a+L/16
      const wood=['#c6854d','#d89b5c','#bb7445','#cc8b50'][i%4]
      quad(p(-W,a),p(W,a),p(W,b),p(-W,b),wood)
      quad(p(-W,a),p(W,a),p(W,a+.55),p(-W,a+.55),'#74422d')
      quad(p(-W,a,-4),p(W,a,-4),p(W,b,-4),p(-W,b,-4),'#633c31')
      for(const side of [-1,1]){
        const u=side*W
        if(weather.snow>0){
          const drift=v=>u-side*weather.snow*(6+2*Math.cos(v*.14+side))
          quad(p(u,a,.7),p(drift(a),a,.7),p(drift(b),b,.7),p(u,b,.7),'#ecf9ff')
        }
        quad(p(u,a),p(u,a,-4),p(u,b,-4),p(u,b),'#8f5432')
        const sag=v=>19-4*Math.abs(Math.sin(v*Math.PI/34))
        quad(p(u,a,sag(a)),p(u,b,sag(b)),p(u,b,sag(b)+1.6),p(u,a,sag(a)+1.6),'#edc586')
      }
    }
    for(const side of [-1,1])for(let i=-4;i<=4;i++){
      const u=side*(W-1),v=i*34
      const base=p(u,v)[1],bottom=i%2===0?y+1:base+4
      const ring=h=>[[-2,-2],[2,-2],[2,2],[-2,2]].map(([a,b])=>[x+u+a,h,z+v+b])
      const low=ring(bottom),high=ring(base-22)
      for(let j=0;j<4;j++){
        const k=(j+1)%4
        quad(low[j],low[k],high[k],high[j],['#895032','#6a392a','#a66539','#78402a'][j])
      }
      surface(high,blendSeason('#f3fcff','#ffcb7c'))
    }
  }
}

// Each shoal swims an elongated loop in river coordinates. Server time
// keeps the same fish together for observers above and below the water.
function fishPose(n,time){
  const school=Math.floor(n/3),slot=n%3-1
  const phase=time*(.31+.027*(school%4))+school*2.39+slot*.21
  function at(t){
    const s=5+school*7.75+3.45*Math.sin(t)+slot*.34
    const i=Math.floor(s),f=s-i
    const [x,z,r]=riverSections[i],[u,v,w]=riverSections[i+1]
    const lane=.31*Math.cos(t)+slot*.15
    const depth=7+(11+1.5*(n%4))*(1+Math.sin(2*t+n))
    return [x+(u-x)*f,290+depth,z+(v-z)*f+lane*(r+(w-r)*f)]
  }
  const pos=at(phase),next=at(phase+.02)
  return {pos,angle:Math.atan2(next[2]-pos[2],next[0]-pos[0])}
}
function drawFish(origin,surface,visible,eye,ms,under){
  const time=ms/1000
  for(let n=0;n<36;n++){
    const {pos,angle}=fishPose(n,time)
    const depth=pos[1]-290
    if(!under&&(depth>=13||weather.winter&&weather.thaw>0&&pos[0]<weather.edge))continue
    const [x,y,z]=delta3(pos,origin)
    if(Math.hypot(x-eye[0],z-eye[2])>(under?225:520))continue
    const level=under?y:289.5-origin[1]
    if(!visible([x,level,z],16))continue
    const c=Math.cos(angle),s=Math.sin(angle),size=.8+(n%3)*.18
    const wag=3*Math.sin(time*8+n*7)
    const p=(u,h,v)=>[x+size*(u*c-v*s),level-size*h,z+size*(u*s+v*c)]
    const [back,side,belly]=[['#ba532b','#ff9747','#ffe1a0'],['#176f81','#54cfcb','#d0f7df'],['#995226','#ffca50','#fff2c2']][Math.floor(n/3)%3]
    if(!under){
      // Fade the silhouette as the fish dives out of sight.
      const alpha=Math.round(230*Math.min(1,(13-depth)/5)).toString(16).padStart(2,'0')
      const flat=(poly,color)=>surface(poly,color+alpha,null,null,undefined,Infinity)
      flat([p(-5,0,0),p(-12,0,wag-3),p(-12,0,wag+3)],back)
      flat([p(8,0,0),p(2,0,3),p(-7,0,0),p(2,0,-3)],side)
      flat([p(5,0,0),p(1,0,1),p(-3,0,0),p(1,0,-1)],belly)
      continue
    }
    const nose=p(8,0,0),tail=p(-7,0,wag*.3)
    const ring=[p(1,4,0),p(1,0,3),p(1,-3,0),p(1,0,-3)]
    for(let j=0;j<4;j++){
      const k=(j+1)%4
      surface([nose,ring[j],ring[k]],j===1||j===2?belly:side)
      surface([tail,ring[j],ring[k]],j===1||j===2?side:back)
    }
    surface([tail,p(-12,4,wag),p(-11,0,wag),p(-12,-4,wag)],side)
    surface([p(-4,1,0),p(-3,6,0),p(2,3,0)],side)
    const sign=(eye[2]-z)*c-(eye[0]-x)*s>0?1:-1
    const eyePoint=(u,h)=>p(u,h,sign*2.15)
    surface([eyePoint(3,.8),eyePoint(4,1.8),eyePoint(5,.8),eyePoint(4,-.2)],'#102c39')
  }
}

// The underwater camera looks up at the moving surface and down at a stony bed.
function drawRiverBed(eye,surface,visible,ms){
  const time=ms/1000
  for(let i=0;i<riverSections.length-1;i++){
    const [x,z,r]=riverSections[i],[u,v,w]=riverSections[i+1]
    if(Math.abs(x-eye[0])>340||!visible([x,320,z],130))continue
    const cross=(t,f,y)=>[x+(u-x)*t,y,z+(v-z)*t+f*(r+(w-r)*t)]
    const strip=(a,b,y,h,paint)=>surface([cross(0,a,y),cross(1,a,y),cross(1,b,h),cross(0,b,h)],paint)
    strip(-.62,.62,354,354,i%3?'#307b78':'#347f79')
    for(const side of [-1,1]){
      strip(side*.62,side*.83,354,318,'#256969')
      strip(side*.83,side,318,290,'#398f82')
    }
    const ice=weather.winter&&x<=weather.edge
    strip(-1,1,290,290,ice?(i%2?'#91b9d1':'#a3ccdd'):weather.winter?'#aaf9f4':i%3?'#58c8cc':'#65d3ce')
    for(let j=0;j<5;j++){
      const f=.68*Math.sin(i*17+j*4),t=.5+.32*Math.sin(time*1.6+i+j*5)
      if(ice&&j%2){
        const edge=j===1?1:-1
        surface([cross(0,edge*.87,291),cross(.56,edge*.42,291),cross(.56,edge*.47,291)],'#d6f5ff')
        surface([cross(.56,edge*.42,291),cross(1,edge*.28,291),cross(1,edge*.32,291)],'#c4e6f4')
        continue
      }
      const y=j%2?291:353
      surface([cross(t-.15,f,y),cross(t,f-.05,y),cross(t+.17,f+.08,y),cross(t,f+.03,y)],j%2?'#b3f6e8':'#63aba0')
    }
    const [a,,b]=cross(.5,.46*Math.cos(i*13),354)
    const rim=[[a-6,354,b],[a,354,b-4],[a+6,354,b],[a,354,b+4]]
    for(let k=0;k<4;k++)surface([rim[k],rim[(k+1)%4],[a+1,349,b]],['#4a8d89','#589991','#236067','#2b7074'][k])
    if(i%2)continue
    for(let j=-2;j<=2;j++){
      const q=b+j*2,h=15+6*Math.cos(i+j)
      const tip=a-6+3*Math.sin(time*2+i+j*.4)
      surface([[a-2,354,q-1],[a+2,354,q+1],[tip,354-h,q+j]],j%2?'#51bb87':'#279c78')
      const phase=(time*.46+i*.19+j*.21+1)%1
      const y=347-55*phase,p=a-12*phase+Math.sin(phase*12+j)*2
      surface([[p-1,y,q],[p,y-1.3,q+1],[p+1,y,q],[p,y+1.3,q-1]],'#bcfff3aa')
    }
  }
}

function drawRiver(origin,surface,visible,ms){
  const sections=riverSections,end=sections.length-1
  const point=(i,f,h=.35)=>{
    const [x,z,r]=sections[i]
    return [x-origin[0],290-h-origin[1],z+r*f-origin[2]]
  }
  // Draw flat water before the depth-sorted animals, rocks and waterfall.
  const water=(poly,color)=>surface(poly,color,null,null,undefined,Infinity)
  const edges=[-1.09,-1,-.86,-.57,.57,.86,1,1.09]
  const iceColors=['#f5fbff','#d6f5ff','#9ddbed','#6bb8d7','#9ddbed','#d6f5ff','#f5fbff']
  const waterColors=['#86aa72','#77d3c4','#38aeb4','#248fa5','#38aeb4','#77d3c4','#86aa72']
  for(let i=0;i<end;i++){
    if(!visible(point(i,0),135))continue
    const frozen=weather.winter&&sections[i][0]<=weather.edge
    const colors=frozen?iceColors:waterColors
    for(let j=0;j<colors.length;j++){
      // Merge the channel into the pool without a strip of grass across its outlet.
      const band=Math.min(j,colors.length-1-j)
      if(weather.winter?i<4:i+band<4)continue
      const a=edges[j],b=edges[j+1]
      water([point(i,a),point(i+1,a),point(i+1,b),point(i,b)],colors[j])
    }
    if(weather.winter&&i<4){
      water([point(i,-1),point(i+1,-1),point(i+1,1),point(i,1)],'#208fa8')
      const f=.55*Math.sin(ms*.002+i*3)
      water([point(i,f),point(i+1,f+.16),point(i+1,f+.24)],'#98f5ef')
    }
    if(frozen){
      const f=.48*Math.sin(i*7.37)
      water([point(i,f-.22),point(i+1,f+.12),point(i+1,f+.39)],i%2?'#92d3e6':'#81c7e1')
      if(i%4===0){
        const edge=i%8?1:-1
        const joint=point(i,edge*.49)
        water([point(i+1,edge*.93),joint,point(i,edge*.53)],'#f5fcff')
        water([joint,point(i+1,edge*.16),point(i+1,edge*.19)],'#dbfaff')
        water([joint,point(i-1,edge*.38),point(i-1,edge*.41)],'#dbfaff')
      }
    }
    if(i<5||i%3)continue
    const side=Math.sin(i*4)>0?1:-1
    const [x,y,z]=point(i,side*1.02)
    if(!visible([x,y,z],25))continue
    const r=4+3*Math.cos(i)
    const rim=[[x-r,y,z],[x,y,z-r],[x+r,y,z],[x,y,z+r]]
    for(let k=0;k<4;k++)surface([rim[k],rim[(k+1)%4],[x+1,y-r*.85,z]],['#667f81','#8ba392','#526a76','#465b64'][k])
    for(let k=-2;k<=2;k++){
      const u=x+9+k*2
      surface([[u-1,y,z],[u+1,y,z],[u+k*2,y-10-5*Math.cos(k+i),z+side*2]],k%2?blendSeason('#f4fcff','#a1ca74'):blendSeason('#8baabc','#5e9d61'))
    }
  }
  if(weather.winter&&weather.thaw<=.18)return
  // Advect short, tapered highlights along the bends, faster in the centre.
  function drift(s,f){
    const i=Math.floor(s),t=s-i
    const a=point(i,f),b=point(i+1,f)
    return a.map((v,k)=>v+(b[k]-v)*t)
  }
  for(let n=0;n<150;n++){
    const f=.78*Math.sin(n*5.31),s=(n*17.73+ms*.0028*(1-.38*Math.abs(f)))%(end-1)
    if(weather.winter&&sections[Math.floor(s)][0]<=weather.edge)continue
    if(!visible(drift(s,f),38))continue
    const len=.36+.23*Math.cos(n*13)
    water([drift(s,f),drift(s+len*.6,f-.017),drift(s+len,f),drift(s+len*.6,f+.017)],
      n%4?'#64c8d0':'#b0f3eb')
  }
}

// North is negative Z. The arrow shows the player's actual viewing direction.
function orchardMap(axes,large=false){
  push()
  const size=large?min(width,height)*.88:min(158,width*.29,height*.36)
  if(!large)translate(width/2-size*.55,-height/2+size*.55)
  scale(size/160)
  noStroke();fill('#091326e8');rect(-80,-80,160,160,14)
  const extent=me.bee?World.flightArea.radius:World.orchardRadius
  const mapScale=71/extent
  const mapPoint=([x,,z])=>[(x-270)*mapScale,(z-425)*mapScale]
  stroke('#49647a');strokeWeight(1);noFill();circle(0,0,2*World.orchardRadius*mapScale)
  if(me.bee){
    const edge=Math.hypot(me.body.x[0]-270,me.body.x[2]-425)>extent-World.flightArea.turnWidth
    stroke(edge?'#ffbf43':'#8fcbd8');circle(0,0,142)
  }
  noStroke();fill(blendSeason('#a7def7','#359eb5'))
  beginShape()
  for(const [x,z,r] of riverSections)vertex(...mapPoint([x,0,z-r]))
  for(let i=riverSections.length-1;i>=0;i--){
    const [x,z,r]=riverSections[i]
    vertex(...mapPoint([x,0,z+r]))
  }
  endShape(CLOSE)
  noFill();stroke(blendSeason('#f3fdff','#87dfdf'));strokeWeight(.8)
  beginShape()
  for(const [x,z] of riverSections)vertex(...mapPoint([x,0,z]))
  endShape()
  for(const bridge of World.bridges){
    const [u,v]=mapPoint([bridge.x,0,bridge.z])
    noStroke();fill('#693f2e');rect(u-3,v-9,6,18)
    fill('#efb96c')
    for(let i=0;i<9;i++)rect(u-2,v-9+i*2,4,1.65)
  }
  textSize(11);textAlign(CENTER,CENTER)
  for(const [i,p] of grove.entries()){
    const [x,y]=mapPoint(p)
    noStroke();fill('#256943');circle(x,y,21)
    fill('#bcffb2');text(i+1,x,y)
    ends.forEach((n,j)=>{
      const k=i*ends.length+j
      if(![k,k+cropSize].some(j=>state.ages[j]!=null&&state.gone[j].length<cells.length))return
      fill('#ff5864');circle(...mapPoint(add3(p,joints[n])),5)
    })
  }
  for(const h of state.hedgehogs||[]){
    const [u,v]=mapPoint([h.x,290,h.z])
    stroke('#321a13');strokeWeight(1)
    fill(h.target===id?'#ff5257':'#ffc069')
    circle(u,v,8)
    if(h.target===id){noFill();stroke('#ff8670');circle(u,v,13)}
  }
  const [fx,fy]=mapPoint(falls)
  noStroke();fill('#247e98');circle(fx-6,fy,13)
  fill('#8eedff');rect(fx-10,fy-5,8,7,2)
  fill('#e0ffff');rect(fx-9,fy-5,2,7);rect(fx-5,fy-5,1,6)
  circle(fx-8,fy+2,4);circle(fx-4,fy+2,4)
  if(large){textSize(7);fill('#c1f6ff');text(weather.winter?'Kosk · jääauk':'Kosk',fx-14,fy+12)}
  const [rx,ry]=mapPoint(World.rallyIsland)
  noStroke();fill('#286649');circle(rx,ry,19)
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    fill((i+j)%2?'#101b25':'#ffedbc')
    rect(rx-6+3*i,ry-5+3*j,3,3)
  }
  if(large){textSize(7);fill('#ffedbc');text('Ralli',rx,ry+14)}
  const [cx,cy]=mapPoint(World.chessBoard)
  noStroke();fill('#286649');circle(cx,cy,19)
  fill('#fff0bc');textSize(14);text('♞',cx,cy)
  if(large){textSize(7);text('Male',cx,cy+14)}
  const [hx,hy]=mapPoint(World.hiveBase)
  stroke('#57350e');strokeWeight(1);fill('#ffbe36')
  rect(hx-6,hy-4,12,8,2)
  noStroke();fill('#356a66');rect(hx-7,hy-5,14,3)
  fill('#432711');rect(hx-2,hy+1,4,2)
  if(large){textSize(7);fill('#ffdf86');text('Taru · mesi '+(state.honey||0),hx,hy-10)}
  for(const player of state.players){
    if(!player.bee||player.id===id)continue
    const [u,v]=mapPoint(player.body.x)
    if(Math.hypot(u,v)>72)continue
    noStroke();textSize(large?10:14);text('🐝',u,v)
    if(large){
      fill(colors[player.id]);stroke('#091326');strokeWeight(1.6)
      textSize(6);text(playerName(player),u,v-9)
    }
  }
  if(me.bee){
    const [sx,sy]=mapPoint(BeeCourse.start)
    if(me.course){
      const rest=BeeCourse.gates.slice(me.course.index)
      noFill();stroke('#76dfef');strokeWeight(.75);beginShape()
      vertex(...mapPoint(me.body.x))
      for(const gate of rest.slice(0,large?rest.length:5))vertex(...mapPoint(gate.point))
      endShape()
      stroke('#734514');fill('#ffd442');circle(...mapPoint(rest[0].point),6)
    }
    noStroke();fill('#fff6cd');textSize(large?7:12);text(large?'⚑ Lennurada':'⚑',sx,sy)
  }
  const [x,y]=mapPoint(me.body.x)
  translate(x,y)
  rotate(atan2(axes[2][2],axes[2][0]))
  fill('#59ffcc');stroke('#071528');triangle(10,0,-5,5,-3,0)
  triangle(10,0,-3,0,-5,-5)
  pop()
}

const labels=[],tails=new Map()
function nameTag(p,x,y){
  push()
  const zoom=drawingContext.getTransform().a||1
  const size=13/zoom
  textSize(size);textStyle(BOLD);textAlign(CENTER,CENTER)
  const name=p.ghostLabel||(p.bee?'🐝 '+playerName(p):playerName(p)+' · '+tailLength(p)),w=textWidth(name)+size*1.35,h=size*1.65
  const limit=height/(2*zoom)-h/2
  y=constrain(y,-limit,limit)
  x=constrain(x,(w-width/zoom)/2,(width/zoom-w)/2)
  const direction=y<0?1:-1
  for(const tag of labels){
    if(abs(tag.x-x)<(tag.w+w)/2&&abs(tag.y-y)<h)y=tag.y+direction*(h+2/zoom)
  }
  labels.push({x,y,w})
  noStroke();fill('#071324e8');rect(x-w/2,y-h/2,w,h,size*.52)
  fill(p.tint||colors[p.id]);text(name,x,y)
  pop()
}
function playerPosition(p){
  if(p.apple>=0)return p.pos
  if(p.body?.ground)return p.body.x
  const local=p.body?.x||mix3(joints[p.node],joints[p.path[0]]||joints[p.node],p.progress)
  return add3(grove[p.tree],p.body?.peel!==undefined?add3(local,appleOffset(p.body.peel)):sway(local))
}
// A grounded apple has two coordinate systems. Join the path once per
// snapshot for the inside camera, retaining world points for outside viewers.
function joinGroundTail(p){
  const center=add3(grove[p.tree],World.fruitCenter(p.apple))
  const bottom=World.bottomLayer(new Set(state.gone[p.apple]))
  const [x,y,z]=p.links.at(-1)||p.pos
  p.entryPoint=[center[0]+x*10,285+(y-bottom)*10,center[2]+z*10]
  for(const [u,v,w] of p.exposed){
    p.links.push([(u-center[0])/10,bottom+(v-285)/10,(w-center[2])/10])
  }
}
function drawGroundTail(p,origin,surface,inView){
  const path=[delta3(p.entryPoint,origin)]
  for(const point of p.exposed){
    const local=delta3(point,origin)
    if(Math.hypot(...delta3(local,path.at(-1)))>.1)path.push(local)
  }
  drawTailMesh(path,4.2,wormShade(p.id),surface,inView)
}
function trackTails(){
  for(const [id] of tails)if(!state.players.some(p=>p.id===id))tails.delete(id)
  for(const p of state.players){
    const path=[playerPosition(p)]
    for(const v of p.links||p.trail||[]){
      if(p.apple>=0||p.body?.ground)path.push(v)
      else if(p.body?.peel!==undefined)path.push(add3(v,appleOffset(p.body.peel)))
      else path.push(add3(grove[p.tree],sway(delta3(v,grove[p.tree]))))
    }
    tails.set(p.id,{apple:p.apple,path})
  }
}
function segment(x,y,r,c){
  noStroke()
  fill('#071326');circle(x,y,2*r+2)
  fill(c);circle(x,y,2*r)
  fill('#ffffff55');ellipse(x-r*.22,y-r*.4,r*.75,r*.32)
}
function originForTail(skin){
  return me.apple>=0||me.body?.ground?[0,0,0]:
    add3(grove[me.tree],skin===undefined?[0,0,0]:appleOffset(skin))
}

// Submit the body to the same perspective and depth pass as the scenery.
function drawCrown(center,r,up,right,heading,surface,ruby,sapphire,emerald,diamond){
  const point=(i,h,w)=>center.map((v,k)=>{
    const a=i*Math.PI/6
    return v+r*(up[k]*h+w*(right[k]*Math.sin(a)+heading[k]*Math.cos(a)))
  })
  for(let i=0;i<12;i++){
    const a=point(i,1.08,.64),b=point(i+1,1.08,.64)
    surface([point(i,.76,.68),point(i+1,.76,.68),b,a],i%2?'#f4a51c':'#ffce38')
    if(diamond){
      const a=point(i,2,.29),b=point(i+1,2,.29)
      surface([a,b,point(i,2.38,0)],i%2?'#ffffff':'#cdeeff')
      surface([a,b,point(i,1.55,0)],i%2?'#9ad6ff':'#eaffff')
    }
    if(emerald&&i%2===0)surface([point(i+.6,1.48,.79),point(i+1,1.86,.8),
      point(i+1.4,1.48,.79),point(i+1,1.32,.81)],'#0cfa79')
    if(ruby&&i%2===0)surface([point(i,1.08,.72),point(i+1,1.42,.82),
      point(i+2,1.08,.72),point(i+1,.84,.75)],sapphire&&i%4===0?'#32bfff':'#ed1038')
    if(i%2===0)surface([a,point(i+2,1.08,.64),point(i+1,1.68,.78)],'#ffe577')
  }
}
function drawWorm3D(player,head,origin,surface,camera,visible,axes,eye,tags,localTail){
  const path=tails.get(player.id)?.path
  if(!path)return
  const inside=me.apple>=0
  const radius=inside?.16:player.apple>=0?1.6:player.body?.peel!==undefined?1.8:4.2
  const shade=wormShade(player.id)
  const points=[head]
  for(const pos of localTail||path.slice(1).map(point=>delta3(point,origin))){
    if(Math.hypot(...delta3(pos,points.at(-1)))>radius*.12)points.push(pos)
  }
  const own=player.id===id
  const headRadius=radius*1.36
  const normal=player.body?.n||[0,-1,0]
  const look=own?[lookYaw,lookPitch]:player.look
  let heading=points.length>1?norm3(delta3(head,points[1])):player.body?.forward||[0,0,1]
  let right=norm3(cross3(normal,heading))
  let gaze=heading
  if(look){
    const [yaw,pitch]=look
    const frame=player.body?surfaceAxes(player.body,yaw,pitch,own?motion:null):basis(yaw,pitch)
    right=frame[0]
    gaze=frame[2]
    // Keep the neck above the bark when the camera looks straight down.
    heading=player.body?surfaceAxes(player.body,yaw,pitch*.46,own?motion:null)[2]:gaze
  }
  if(!(Math.hypot(...right)>.5))right=abs(heading[0])<.9?[1,0,0]:[0,0,1]
  const up=norm3(cross3(heading,right))
  const center=inside?head:head.map((v,i)=>v+normal[i]*radius*.65+heading[i]*radius*.38)
  const view=camera(center)
  if(visible(center,headRadius*1.6)&&Math.hypot(...view)>headRadius*1.1){
    const face=norm3(add3(heading,up.map(v=>v*1.1)))
    const detail=view[2]<radius*36
    sphereMesh(center,headRadius,shade,detail?14:8)
    if(player.crowned)drawCrown(center,headRadius,up,right,heading,surface,player.ruby,player.sapphire,player.emerald,player.diamond)
    for(const sign of [-1,1]){
      const offset=norm3(face.map((v,i)=>v+sign*.49*right[i]))
      const eyeCenter=center.map((v,i)=>v+offset[i]*headRadius*.96)
      const pupil=eyeCenter.map((v,i)=>v+gaze[i]*headRadius*.25)
      sphereMesh(eyeCenter,headRadius*.31,k=>'rgb('+[255,255,255].map(n=>Math.round(n*k)).join(',')+')',detail?10:6)
      sphereMesh(pupil,headRadius*.165,()=>'#081829',8)
      if(detail)sphereMesh(pupil.map((v,i)=>v+(gaze[i]+up[i]*.42)*headRadius*.14),headRadius*.048,()=>'#fff',6)
    }
    if(!own&&view[2]>headRadius&&view[2]<950)tags.push({player,v:view,radius:headRadius*(player.diamond?2.6:player.crowned?2:1.3)})
  }
  function sphereMesh(c,r,paint,count){
    const facing=norm3(delta3(eye,c))
    const u=norm3(cross3(facing,Math.abs(facing[1])>.95?[1,0,0]:[0,1,0]))
    const v=cross3(facing,u)
    let last
    for(let i=0;i<=count/2;i++){
      const lat=i*PI/count
      const ring=Array.from({length:count},(_,j)=>{
        const angle=j*TWO_PI/count
        const radial=facing.map((x,k)=>x*cos(lat)+sin(lat)*(u[k]*cos(angle)+v[k]*sin(angle)))
        const stretch=c===center?.16*dot3(radial,heading):0
        return c.map((x,k)=>x+r*(radial[k]+stretch*heading[k]))
      })
      if(last)for(let j=0;j<count;j++){
        const m=(j+1)%count
        const n=norm3(delta3(mix3(last[j],ring[m],.5),c))
        const col=paint(.77+.15*dot3(n,facing)-.18*dot3(n,axes[1])-.08*dot3(n,axes[0]))
        surface([last[j],last[m],ring[m],ring[j]],col,col)
      }
      last=ring
    }
  }
  drawTailMesh(points,radius,shade,surface,(p,r)=>camera(p)[2]>radius*.9&&visible(p,r))
}
function wormShade(id){
  const rgb=colors[id].slice(1).match(/../g).map(s=>parseInt(s,16))
  return k=>'rgb('+rgb.map(v=>Math.round(v*k)).join(',')+')'
}
function drawTailMesh(points,radius,shade,surface,inView,detached=false){
  if(points.length<2)return
  let previous=null,side=null
  for(let i=0;i<points.length;i++){
    const p=points[i],next=points[i+1]||p,prev=points[i-1]||p
    const tangent=delta3(next,prev)
    const axis=norm3(Math.hypot(...tangent)<1e-6?delta3(p,prev):tangent)
    if(!side||abs(dot3(side,axis))>.97)side=abs(axis[1])<.9?[0,1,0]:[1,0,0]
    const up=norm3(cross3(axis,side))
    side=cross3(up,axis)
    const r=radius*(1-.4*i/points.length)
    const ringAt=(center,size)=>Array.from({length:10},(_,j)=>{
      const a=j*TWO_PI/10
      return center.map((v,k)=>v+size*(side[k]*cos(a)+up[k]*sin(a)))
    })
    const ring=ringAt(p,i===points.length-1?r*.1:r*.76)
    if(!previous&&detached&&inView(p,radius*6))surface(ring,shade(.72))
    if(previous&&inView(p,radius*6)){
      const rings=[previous,ringAt(mix3(prev,p,.25),r),ringAt(mix3(prev,p,.6),r*1.03),
        ringAt(mix3(prev,p,.85),r*.92),ring]
      for(let k=1;k<rings.length;k++){
        const a=rings[k-1],b=rings[k]
        for(let j=0;j<10;j++){
          const m=(j+1)%10
          const color=shade((.76+.22*cos(j*TWO_PI/10))*[0,.82,1,.95,.72][k])
          surface([a[j],a[m],b[m],b[j]],color,color)
        }
      }
      if(i===points.length-1)surface(ring,shade(.72))
    }
    previous=ring
  }
}
function tailSpace(p){
  return p.apple>=0?'inside'+p.apple:p.body?.peel!==undefined?'skin'+p.body.peel:'orchard'
}
function loosePosition(piece,v){
  if(piece.space.startsWith('inside'))return v
  if(piece.space.startsWith('skin'))return add3(v,appleOffset(Number(piece.space.slice(4))))
  return v
}
function drawPiece(piece,origin,surface,inView){
  const inside=piece.space.startsWith('inside'),skin=piece.space.startsWith('skin')
  const radius=inside?.16:skin?1.8:4.2
  const centers=[]
  for(const raw of piece.links){
    const p=delta3(loosePosition(piece,raw),origin)
    if(!centers.length||Math.hypot(...delta3(p,centers.at(-1)))>radius*.12)centers.push(p)
  }
  if(!centers.length)return
  // Each edible center owns one segment, including a single leftover link.
  const points=[]
  if(centers.length===1){
    const p=centers[0]
    points.push(delta3(p,[radius,0,0]),add3(p,[radius,0,0]))
  }else{
    points.push(mix3(centers[0],centers[1],-.5))
    for(let i=1;i<centers.length;i++)points.push(mix3(centers[i-1],centers[i],.5))
    points.push(mix3(centers.at(-2),centers.at(-1),1.5))
  }
  drawTailMesh(points,radius,wormShade(piece.color),surface,inView,true)
}

// Capture the movement thumb independently from the pointer rotating the camera.
const stick=el('stick'),knob=el('knob')
let stickPointer=null,stickF=0,stickR=0
function resetStick(){
  stickPointer=null
  stickF=stickR=0
  knob.style.transform=''
}
function moveStick(e){
  if(e.pointerId!==stickPointer)return
  e.stopPropagation()
  const box=stick.getBoundingClientRect()
  const dx=e.clientX-box.left-box.width/2,dy=e.clientY-box.top-box.height/2
  const distance=Math.hypot(dx,dy),radius=box.width*.31
  const factor=Math.min(1,radius/(distance||1))
  knob.style.transform='translate('+dx*factor+'px,'+dy*factor+'px)'
  const previous=held
  if(distance<radius*.18){
    stickF=stickR=0
    held=null
    if(previous&&me.apple<0)send('stop')
    return
  }
  stickF=-dy*factor/radius
  stickR=dx*factor/radius
  held=Math.abs(stickF)>=Math.abs(stickR)?(stickF>0?'KeyW':'KeyS'):(stickR>0?'KeyD':'KeyA')
  if(me.apple<0||held!==previous)stepFPV(['KeyW','KeyS','KeyA','KeyD'].indexOf(held))
}
stick.onpointerdown=e=>{
  e.stopPropagation()
  if(cave||editing||!fpv||!me||stickPointer!==null)return
  stickPointer=e.pointerId
  stick.setPointerCapture(e.pointerId)
  moveStick(e)
}
stick.onpointermove=moveStick
stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{
  if(e.pointerId!==stickPointer)return
  e.stopPropagation()
  stopWalking()
}
