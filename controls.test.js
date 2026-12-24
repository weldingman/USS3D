const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {command,players,leave,tick,apples}=require('./server')

function setupControls(touch=false){
  const viewButton={style:{}}
  const p={node:0,score:0}
  leave(p);players.set(0,p)
  command(p,'surface');command(p,'down')
  const listeners={}
  const listen=(name,fn)=>{listeners[name]=fn}
  let pulse,period
  const context=vm.createContext({
    matchMedia:()=>({matches:touch}),viewButton,BeeFlight:require('./bee-flight'),BeeCourse:require('./bee-course'),World:require('./world'),window:{addEventListener:listen},
    document:{createElement:()=>({style:{}}),getElementById:id=>id==='fpv'?viewButton:({children:[],replaceChildren(){},style:{},classList:{add(){}}}),addEventListener:listen},
    performance,HALF_PI:Math.PI/2,constrain:(v,a,b)=>Math.max(a,Math.min(v,b)),
    location:{protocol:'http:',host:'localhost'},
    WebSocket:class{readyState=1;send(s){command(p,s)}},
    setInterval(fn,ms){pulse=fn;period=ms},
    millis:()=>0,cos:Math.cos,sin:Math.sin,player:p
  })
  vm.runInContext(fs.readFileSync(__dirname+'/game.js','utf8'),context)
  vm.runInContext('fpv=true;me=player',context)
  return {context,p,listeners,pulse,period}
}
test('FPV ground links stay behind the head between snapshots and during prediction',()=>{
  const {context}=setupControls()
  const frames=vm.runInContext(`
    me={apple:-1,body:{ground:true,x:[0,0,0]},links:[[-5,0,0],[-10,0,0]],walk:1}
    held='KeyW'
    updateMotion(-1)
    me.body.x=[18,0,0]
    me.links=[[13,0,0],[8,0,0]]
    updateMotion(-1)
    ;[0,23,46,92,130].map(ms=>{
      const now=motion.start+ms
      const head=cameraLocation(now)
      return [head[0],...tailOffsetsAt(motion,now).map(v=>add3(head,v)[0])]
    })
  `,context)
  for(const [head,first,last] of frames){
    assert.equal(head-first,5)
    assert.equal(first-last,5)
  }
  assert.ok(frames.at(-1)[0]>18)
  players.clear()
})
test('held W keeps moving without animation frames and release stops immediately',()=>{
  const {context,p,listeners,pulse,period}=setupControls()
  vm.runInContext(`
    origin=[0,0]
    stick.getBoundingClientRect=()=>({left:0,top:0,width:100,height:100})
    stick.setPointerCapture=arena.setPointerCapture=()=>{}
    const finger={pointerId:1,clientX:50,clientY:10,stopPropagation(){}}
    stick.onpointerdown(finger)
    arena.onpointerdown({...finger,pointerId:2,pointerType:'touch'})
    arena.onpointermove({...finger,pointerId:2,clientX:85})
  `,context)
  pulse()
  assert.ok(p.walk)
  assert.ok(vm.runInContext('lookYaw>0 && stickF>.9',context))
  vm.runInContext('stick.onpointerup(finger);lookYaw=lookPitch=0;drag=null',context)
  assert.equal(p.walk,0)
  listeners.keydown({code:'KeyW',preventDefault(){}})
  let position=p.body.x
  assert.ok(period<90)
  for(let i=0;i<35;i++){
    p.walk=0 // simulate expiry before the next input pulse
    pulse()
    tick()
    assert.ok(Math.hypot(...p.body.x.map((v,j)=>v-position[j]))>13)
    position=p.body.x
  }
  // Deliver real state transitions without repeating the keydown event.
  vm.runInContext('me=JSON.parse(JSON.stringify(player));id=0',context)
  for(let i=0;i<45;i++){
    pulse()
    tick()
    const now=Date.now()
    context.packet=JSON.stringify({
      now,players:[{...p,id:0}],
      ages:apples.map(a=>a.detached?(now-a.detached)/1000:null),
      gone:apples.map(a=>[...a.gone])
    })
    vm.runInContext('ws.onmessage({data:packet})',context)
  }
  assert.equal(p.tree,1)
  assert.ok(p.body.x[1]<115,'held W should carry the worm beyond the lowest branches')
  position=p.body.x
  listeners.keyup({code:'KeyW'})
  pulse()
  tick()
  assert.deepEqual(p.body.x,position)
  players.clear()
})

test('loose 3D links share closed seams and a single link stays visible',()=>{
  const {context}=setupControls()
  Object.assign(context,{abs:Math.abs,TWO_PI:Math.PI*2})
  for(const links of [[[0,0,0]],[[0,0,0],[5,0,0],[8,0,4]]]){
    context.piece={space:'orchard',color:0,links}
    const faces=vm.runInContext(`(()=>{
      const faces=[]
      drawPiece(piece,[0,0,0],poly=>faces.push(poly),()=>true)
      return faces
    })()`,context)
    assert.equal(faces.length,40*links.length+2)
    const edges=new Map()
    for(const face of faces)face.forEach((v,i)=>{
      assert.ok(v.every(Number.isFinite))
      const edge=[v.join(','),face[(i+1)%face.length].join(',')].sort().join('|')
      edges.set(edge,(edges.get(edge)||0)+1)
    })
    for(const count of edges.values())assert.equal(count,2)
  }
  players.clear()
})

test('a loose apple fragment stops with its lowest face at ground level',()=>{
  const {context}=setupControls()
  vm.runInContext('state={received:performance.now()}',context)
  for(const bottom of [2,4,6]){
    const y=vm.runInContext('chunkOffset(7,{age:5,bottom:'+bottom+'})[1]',context)
    assert.equal(context.World.fruitCenter(7)[1]+2+y+(bottom-3)*10+5,290)
  }
  players.clear()
})

test('hanging FPV steers with the camera and keeps vertical climbing controls',()=>{
  const {context}=setupControls()
  const messages=[]
  context.capture=s=>messages.push(s)
  vm.runInContext(`
    ws.send=capture
    me={apple:4,tree:0,hanging:1,pos:[0,4,0],links:[[0,3,0]]}
    state={gone:World.ends.map(()=>[]),ages:World.ends.map(()=>null)}
    lookYaw=-Math.PI/2;lookPitch=0;stepFPV(0)
    lookPitch=-Math.PI/2;stepFPV(0)
    lookPitch=Math.PI/2;stepFPV(0)
  `,context)
  assert.deepEqual(messages,['swing:-1000,0','d3','d1'])
  assert.match(vm.runInContext('swingGuide()',context),/siht ≈ 34/)
  players.clear()
})

test('Space releases the swing once and ignores key repeats',()=>{
  const {context,listeners}=setupControls()
  const sent=[]
  context.capture=s=>sent.push(s)
  vm.runInContext('ws.send=capture;me={apple:4,hanging:8}',context)
  for(const repeat of [false,true])listeners.keydown({code:'Space',repeat,preventDefault(){}})
  assert.deepEqual(sent,['stop','release'])
  players.clear()
})

test('flight preview matches live apple catches and ground landings without changing launch speed',()=>{
  const {context,p}=setupControls()
  const {grove,ends,launchPoint,fruitCenter}=context.World
  const snapshot={ages:grove.flatMap(()=>ends.map(()=>null)),gone:grove.flatMap(()=>ends.map(()=>[]))}
  const source=4
  const start=[0,11,0]
  const x=launchPoint(source,start)
  const target=fruitCenter(0)
  for(const [sign,time] of [[1,1],[1,.5],[-1,1]]){
    const speed=target.map((v,k)=>(v-x[k]-(k===1?267.5*time*time:0))/time)
    const branch=sign===1&&time===1
    const velocity=[sign*speed[0],speed[1],speed[2]]
    const player={apple:source,pos:start,hanging:8,launchVelocity:velocity}
    context.snapshot=snapshot
    context.launcher=player
    const result=vm.runInContext('flightPreview(launcher,snapshot)',context)
    if(branch){
      assert.equal(result.tree,0)
      assert.equal(result.limb,5)
    }else assert.equal(result.apple,sign===1?0:-1)
    assert.ok(result.path.length>5)
    assert.deepEqual(result.path[0],x)
    p.body.x=x.slice()
    p.flight={source,velocity:velocity.slice()}
    p.apple=-1
    for(let i=0;i<60&&p.flight;i++)tick()
    if(branch)assert.equal(p.body.limb,result.limb)
    else assert.equal(p.body.peel??-1,result.apple)
    if(sign===-1)assert.deepEqual(result.path.at(-1),p.body.x)
    assert.equal(velocity[1],speed[1])
    leave(p);command(p,'surface');command(p,'down')
  }
  context.launcher.hanging=0
  assert.equal(vm.runInContext('flightPreview(launcher,snapshot)',context),null)
  players.clear()
})

test('the 3D hedgehog renders finite faces at different headings',()=>{
  const {context}=setupControls()
  const faces=[]
  context.collect=(poly,color)=>faces.push({poly,color})
  vm.runInContext(`
    state={received:performance.now(),hedgehogs:[
      {from:[10,30],x:15,z:30,angle:0,target:null},
      {from:[50,60],x:50,z:66,angle:Math.PI/2,target:0}
    ]}
    drawHedgehogs([0,0,0],collect,()=>true)
  `,context)
  assert.ok(faces.length>500)
  for(const {poly,color} of faces){
    assert.match(color,/^#[0-9a-f]{6}$/i)
    assert.ok(poly.every(point=>point.length===3&&point.every(Number.isFinite)))
  }
  players.clear()
})

test('the orchard and FPV share growth sizing and show the old fruit below the new one',()=>{
  const {context}=setupControls()
  vm.runInContext(`
    state={growth:[0],received:performance.now(),ages:Array(36).fill(null),gone:Array.from({length:36},()=>[])}
    state.ages[0]=10
  `,context)
  for(const growth of [0,.5,.99]){
    const [bud,fallen]=vm.runInContext('state.growth[0]='+growth+';appleViews(0)',context)
    assert.equal(bud.scale,.1+.9*growth)
    assert.ok(bud.offset[1]<fallen.offset[1])
    assert.equal(fallen.scale,1)
  }
  const ripe=vm.runInContext('state.growth[0]=null;state.ages[0]=null;state.ages[18]=45;appleViews(0)',context)
  assert.equal(ripe[0].scale,1)
  assert.equal(ripe[1].i,18)
  players.clear()
})

test('fall timer formats remaining time, warns at ten seconds and hides after detachment',()=>{
  const {context}=setupControls()
  const widgets={fallTimer:{style:{}},fallBar:{style:{}},fallTime:{}}
  context.document.getElementById=id=>widgets[id]
  vm.runInContext('showFallTimer({seconds:120,progress:1})',context)
  assert.equal(widgets.fallTime.textContent,'2:00')
  const normal=widgets.fallTimer.style.color
  vm.runInContext('showFallTimer({seconds:10,progress:.25})',context)
  assert.equal(widgets.fallTime.textContent,'0:10')
  assert.equal(widgets.fallBar.style.width,'25%')
  assert.notEqual(widgets.fallTimer.style.color,normal)
  vm.runInContext('showFallTimer(null)',context)
  assert.ok(widgets.fallTimer.hidden)
  players.clear()
})

test('inside and outside views join the exposed tail at the same apple opening',()=>{
  const {context}=setupControls()
  const {grove,fruitCenter}=context.World
  const [x,,z]=fruitCenter(9).map((v,i)=>v+grove[1][i])
  const p={id:0,tree:1,apple:9,pos:[-1,5,0],links:[[-1,6,0]],
    exposed:[[x-20,290,z],[x-25,290,z],[x-29,290,z+3]]}
  const faces=[]
  Object.assign(context,{testWorm:p,abs:Math.abs,TWO_PI:Math.PI*2,collect:poly=>faces.push(poly)})
  vm.runInContext(`
    state={gone:Array.from({length:18},()=>[])}
    joinGroundTail(testWorm)
    drawGroundTail(testWorm,[0,0,0],collect,()=>true)
  `,context)
  assert.deepEqual([...p.entryPoint],[x-10,285,z])
  assert.deepEqual([...p.links[1]],[-2,6.5,0])
  assert.equal(p.links.length,4)
  assert.ok(faces.length>100)
  assert.ok(faces.flat(2).every(Number.isFinite))
  players.clear()
})

test('board lettering reads left to right from either side and clips long posts',()=>{
  const {context}=setupControls()
  for(const side of [-1,1]){
    const glyphs=[]
    context.side=side
    context.ctx={
      save(){},restore(){},scale(){},measureText(){return {width:16}},
      transform(a,b,c,d,x,y){this.x=x;assert.ok(a>0&&d>0)},
      fillText(char){glyphs.push([char,this.x])}
    }
    vm.runInContext(`
      boardPosts=[{side:-side,name:'Muu',message:'Ei'},{side,name:'Õun',message:'Tere!'},{side,name:'Uss',message:'x'.repeat(240)}]
      drawBoardText(ctx,{x:0,y:0,z:0,side},([x,y])=>[side*x,y,80],([x,y])=>[x,y],3)
    `,context)
    assert.match(glyphs.map(g=>g[0]).join(''),/^ÕunTere!Ussx+…$/)
    assert.ok(glyphs[0][1]<glyphs[1][1])
  }
})

test('only a close click on the visible board side focuses writing and Enter posts to that side',async()=>{
  const {context}=setupControls()
  const requests=[]
  context.fetch=async(_,options)=>{
    if(options)requests.push(JSON.parse(options.body))
    return {ok:true,json:async()=>[]}
  }
  vm.runInContext(`
    width=800;height=500
    arena.getBoundingClientRect=()=>({left:0,top:0})
    note.focus=()=>{note.focused=true}
    note.blur=()=>{note.focused=false}
    const click={clientX:353,clientY:277}
    for(const side of [-1,1]){
      boardFace={side,plane:{x:0,y:0,z:0,side},eye:[0,-59,side*80],lens:160,
        axes:[[side,0,0],[0,1,0],[0,0,-side]],poly:[[-80,-50],[80,-50],[60,50],[-60,50]]}
      me.body={ground:true,x:World.noticeBoard.slice()}
      me.body.x[2]+=side*150
      clickBoard(click)
      if(editing)throw Error('distant click')
      me.body.x[2]-=side*100
      clickBoard({...click,clientX:490})
      if(editing)throw Error('missed click')
      clickBoard(click)
      if(editing!==side||!note.focused)throw Error('missing focus')
      note.value='Tere'
      paper.onkeydown({key:'Enter',stopPropagation(){}})
      paper.onkeydown({key:'Escape',stopPropagation(){}})
      if(editing||!paper.hidden)throw Error('still editing')
    }
  `,context)
  assert.deepEqual(requests.map(p=>p.side),[-1,1])
  assert.deepEqual(requests.map(p=>[p.u,p.v]),[[.25,.75],[.25,.75]])
  players.clear()
})

test('hedge joins its final section to the first without a gap',()=>{
  const {context}=setupControls()
  const edges=vm.runInContext(`
    const rim=[]
    drawHedge([0,0,0],(poly,color)=>{
      if(color==='#79b85b')rim.push(poly)
    },()=>true)
    rim
  `,context)
  assert.ok(edges.length>0)
  edges.forEach((face,i)=>{
    const next=edges[(i+1)%edges.length]
    assert.deepEqual(face[1],next[0])
    assert.deepEqual(face[2],next[3])
  })
})

test('board supports end below the writing surface on both sides at oblique angles',()=>{
  const {context}=setupControls()
  for(const side of [-1,1])for(const x of [-120,0,120])for(const y of [-120,-50,-15]){
    context.eye=[x,y,side*15]
    const faces=vm.runInContext(`(()=>{
      const result=[]
      drawBoard(World.noticeBoard,(poly,color)=>result.push({poly,color}),eye)
      return result
    })()`,context)
    const posts=faces.filter(f=>f.poly.some(p=>p[1]===4))
    assert.ok(posts.length>=2)
    assert.ok(posts.every(f=>f.poly.every(p=>p[1]>=-27)))
    assert.equal(faces.filter(f=>f.color==='#fff0bd').length,1)
    assert.ok(faces.filter(f=>f.color==='#93502b').every(f=>f.poly.every(p=>side*p[2]>0)))
  }
})

test('board drag draws and right drag erases without opening text input',async()=>{
  const {context}=setupControls()
  const requests=[]
  context.fetch=async(_,options)=>{
    requests.push(JSON.parse(options.body))
    return {ok:true}
  }
  await vm.runInContext(`(async()=>{
    editing=-1
    paper.focus=paper.setPointerCapture=()=>{}
    paper.getBoundingClientRect=()=>({left:10,top:10,width:940,height:540})
    const rows=[60,150].map(x=>({
      dataset:{postId:String(x)},
      getBoundingClientRect:()=>({left:10+x*2,right:20+x*2,top:100,bottom:120})
    }))
    const get=document.getElementById
    document.getElementById=id=>id==='posts'?{children:rows}:get(id)
    for(const button of [0,2]){
      const e={button,pointerId:1,clientX:110,clientY:110,stopPropagation(){},preventDefault(){}}
      paper.onpointerdown(e)
      paper.onpointermove({...e,clientX:210})
      paper.onpointerup(e)
      if(!note.hidden)throw Error('text opened')
      await Promise.resolve()
    }
  })()`,context)
  assert.deepEqual(requests.map(r=>r.erase),[false,true])
  assert.deepEqual(requests.map(r=>r.remove),[[],['60']])
  assert.deepEqual(requests[0].points,[[50,50],[100,50]])
  players.clear()
})

test('board drawing leaves the p5 stroke function available across worm frames',()=>{
  const {context}=setupControls()
  let mouths=0
  const noop=()=>{}
  Object.assign(context,{noStroke:noop,fill:noop,circle:noop,stroke:noop,
    strokeWeight:noop,noFill:noop,PI:Math.PI,arc:()=>mouths++})
  vm.runInContext("worm(0,0,14,'green');worm(1,0,14,'green')",context)
  assert.equal(mouths,2)
  players.clear()
})

test('FPV picks the visible chess piece, keeps selection across presence changes and sends a legal move',()=>{
  const {context}=setupControls()
  const sent=[]
  context.record=s=>sent.push(s)
  vm.runInContext(`
    ws.send=record
    id=0;width=800;height=500
    arena.getBoundingClientRect=()=>({left:0,top:0})
    me.body={ground:true,x:[-470,290,495],forward:[0,0,-1]}
    state={players:[me],chess:{white:0,black:1,turn:'w',moves:['e2e4'],pieces:'',last:'',paused:true}}
  `,context)
  vm.runInContext(fs.readFileSync(__dirname+'/chess-ui.js','utf8'),context)
  const table=context.window.chessTable
  function tap(sq){
    const poly=[[-10,-10],[10,-10],[10,10],[-10,10]]
    table.clear()
    table.capture({poly,chessSquare:'a1'})
    table.capture({poly,chessSquare:sq})
    assert.ok(table.click({clientX:400,clientY:250}))
  }
  tap('e2')
  assert.ok(table.playing)
  vm.runInContext('state.chess.paused=false;state.chess.black=-1',context)
  table.sync()
  assert.match(table.hint(),/e2/)
  tap('e4')
  assert.deepEqual(sent.filter(s=>s.startsWith('chess:')),['chess:open','chess:e2e4'])
  table.close()
  assert.equal(sent.at(-1),'chess:leave')
  players.clear()
})

test('FPV pieces have distinct profiles and every face belongs to its square from both ends',()=>{
  const {context}=setupControls()
  vm.runInContext(fs.readFileSync(__dirname+'/chess-ui.js','utf8'),context)
  const {chessBoard}=require('./world')
  const pieces='rnbqkbnr'+'p'.repeat(8)+'.'.repeat(32)+'P'.repeat(8)+'RNBQKBNR'
  context.state={chess:{pieces,last:'',moves:[]}}
  vm.runInContext('state=globalThis.state',context)
  for(const side of [-1,1]){
    const heights=new Map()
    context.window.chessTable.draw(chessBoard,(poly,color,edge,text,square)=>{
      if(!square)return
      const x=(square.charCodeAt(0)-97)*8-28,z=(8-Number(square[1]))*8-28
      for(const [u,y,v] of poly){
        assert.ok(Math.abs(u-x)<=4&&Math.abs(v-z)<=4&&Number.isFinite(y))
        heights.set(square,Math.max(heights.get(square)||0,-y-18))
      }
    },p=>[p[0],p[1],80],()=>true,[0,-85,side*70])
    assert.equal(heights.size,64)
    for(const rank of [1,8]){
      const profile=['a','b','c','d','e'].map(file=>heights.get(file+rank))
      assert.ok(profile[0]>heights.get('a2'))
      assert.ok(profile.every((h,i)=>!i||h>profile[i-1]))
    }
  }
  players.clear()
})

test('space toggles diving once per press and underwater scenery follows the river',t=>{
  const {weather}=require('./world')
  weather.winter=false
  t.after(()=>{weather.winter=true})
  const {context,p,listeners}=setupControls()
  t.after(()=>players.clear())
  p.body.x=[790,290,692]
  const space=repeat=>listeners.keydown({code:'Space',repeat,preventDefault(){}})
  space(false)
  space(true)
  assert.equal(p.body.diving,true)
  space(false)
  assert.equal(p.body.diving,false)
  const faces=vm.runInContext(`(()=>{
    const faces=[]
    drawRiverBed([790,311,692],poly=>faces.push(poly),()=>true,1234)
    return faces
  })()`,context)
  assert.ok(faces.flat().every(p=>p.every(Number.isFinite)))
  assert.ok(faces.some(poly=>poly.every(p=>p[1]===290)))
  assert.ok(faces.some(poly=>poly.every(p=>p[1]===354)))
})

test('fish swim within the channel at different depths and turn over time',t=>{
  const {context}=setupControls()
  t.after(()=>players.clear())
  const poses=vm.runInContext('Array.from({length:36},(_,n)=>Array.from({length:60},(_,t)=>fishPose(n,t)))',context)
  for(const group of poses){
    assert.notDeepEqual(group[0].pos,group[1].pos)
    assert.ok(group.some(({pos})=>pos[1]<303)&&group.some(({pos})=>pos[1]>310))
    for(const {pos:[x,y,z],angle} of group){
      const water=require('./world').riverAt(x,z)
      assert.ok(water&&Number.isFinite(angle))
      assert.ok(y>290&&y<290+water.depth)
    }
  }
})

test('only shallow fish show through the surface, fading as they descend',t=>{
  const {context}=setupControls()
  t.after(()=>players.clear())
  const results=vm.runInContext(`(()=>{
    const original=fishPose
    function render(depth,under){
      fishPose=n=>({pos:[n*1000,290+depth,0],angle:0})
      const colors=[]
      drawFish([0,0,0],(_,color)=>colors.push(color),()=>true,[0,under?311:262,0],0,under)
      return colors
    }
    try{return [render(7,false),render(12,false),render(13,false),render(30,true)]}
    finally{fishPose=original}
  })()`,context)
  const [shallow,fading,hidden,submerged]=results
  assert.ok(shallow.length&&fading.length)
  assert.ok(parseInt(shallow[0].slice(-2),16)>parseInt(fading[0].slice(-2),16))
  assert.equal(hidden.length,0)
  assert.ok(submerged.length>0)
})

test('winter hides diving, freezes the surface and moves snow above the meadow',t=>{
  const {context,p,listeners}=setupControls()
  t.after(()=>players.clear())
  p.body.x=[790,290,692]
  listeners.keydown({code:'Space',preventDefault(){}})
  assert.ok(!p.body.diving)
  assert.ok(vm.runInContext('onIce()&&!inRiver()',context))
  const render=ms=>vm.runInContext(`(()=>{
    const ice=[],snow=[]
    drawRiver([0,0,0],(poly,color)=>ice.push([poly,color]),()=>true,${ms})
    snowField([790,262,692],[0,0,0],[[1,0,0],[0,1,0],[0,0,1]],()=>true,poly=>snow.push(poly),${ms}/1000)
    return {ice,snow}
  })()`,context)
  const a=render(100),b=render(600)
  const solid=([poly])=>poly.some(p=>p[0]<require('./world').iceEdge)
  assert.deepEqual(a.ice.filter(solid),b.ice.filter(solid))
  assert.notDeepEqual(a.ice,b.ice)
  assert.ok(a.snow.length>0&&a.snow.flat().every(p=>p.every(Number.isFinite)&&p[1]<=290))
  assert.notDeepEqual(a.snow,b.snow)
})

test('snow lands on the meadow and fills a track until no mark remains',t=>{
  const {context}=setupControls()
  t.after(()=>players.clear())
  const result=vm.runInContext(`(()=>{
    const eye=[200,262,200],origin=[0,0,0]
    const settled=[]
    snowField(eye,origin,[[1,0,0],[0,1,0],[0,0,1]],()=>true,poly=>{
      if(poly.every(p=>p[1]===289.7))settled.push(poly)
    },12)
    function sample(age){
      const layers=[]
      drawSnowTracks([[0,200,200,214,200]],age,origin,eye,()=>true,(poly,paint,layer)=>{
        layers[layer]={alpha:parseInt(paint.slice(-2),16),width:Math.max(...poly.map(p=>p[2]))-Math.min(...poly.map(p=>p[2]))}
      })
      return layers
    }
    return [settled.length,sample(0),sample(weather.coverMs*.75),sample(weather.coverMs)]
  })()`,context)
  const [settled,fresh,late,covered]=result
  assert.ok(settled>0)
  assert.ok(fresh[1].alpha>late[1].alpha)
  assert.ok(fresh[1].width>late[1].width)
  assert.ok(fresh[2].width<late[2].width)
  assert.equal(covered.length,0)
})

test('the waterfall has a dive control and paw prints have five separate toes',t=>{
  const {context,p,listeners}=setupControls()
  t.after(()=>players.clear())
  p.body.x=[1280,290,433]
  assert.ok(vm.runInContext('inRiver()&&!onIce()',context))
  listeners.keydown({code:'Space',preventDefault(){}})
  assert.equal(p.body.iceSwim,true)
  p.body.x=[790,339,692]
  assert.ok(vm.runInContext('belowIce()&&!onIce()',context))
  const marks=vm.runInContext(`(()=>{
    const faces=[]
    drawSnowTracks([[0,200,200,210,200,'paw']],1,[0,0,0],[200,260,200],()=>true,
      (points,color,layer)=>{if(layer===1)faces.push(points)})
    return faces
  })()`,context)
  assert.equal(marks.length,6)
  assert.ok(marks.flat().every(p=>p.every(Number.isFinite)))
})

test('overlapping snow prints use opaque mask shades and fade without moving',t=>{
  const {context}=setupControls()
  t.after(()=>players.clear())
  const result=vm.runInContext(`(()=>{
    const paints=[],blends=[],spots=[]
    const layer={setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},
      fill(){paints.push(this.fillStyle)}}
    snowLayer={getContext:()=>layer}
    const ctx={save(){},restore(){},drawImage(){blends.push(this.globalCompositeOperation)}}
    const trail=[[0,200,200,214,200],[90,214,200,228,200]]
    for(const now of [1270,18400]){
      const batches=[],coords=[]
      drawSnowTracks(trail,now,[0,0,0],[200,260,200],()=>true,(poly,paint,i)=>{
        if(i===2)coords.push(poly.map(p=>p[2]).reduce((a,b)=>a+b)/poly.length)
        const group=batches[i]??=new Map()
        if(!group.has(paint))group.set(paint,[])
        group.get(paint).push(poly.map(([x,y,z])=>[x,z]))
      })
      paintSnowTracks(ctx,batches,400,300)
      spots.push(coords)
    }
    return {paints,blends,spots}
  })()`,context)
  assert.ok(result.paints.length>=6&&result.paints.every(color=>/^rgb\(\d+,\d+,\d+\)$/.test(color)))
  assert.equal(result.blends.join(','),'screen,multiply,screen,screen,multiply,screen')
  assert.ok(result.spots[0].every((v,i)=>Math.abs(v-result.spots[1][i])<1e-9))
})

test('spring brings out leaves before flowers and winter clears the meadow again',t=>{
  const {context}=setupControls()
  t.after(()=>{players.clear();require('./world').setThaw(0)})
  function meadow(thaw){
    return vm.runInContext(`(()=>{
      World.setThaw(${thaw})
      springPalette()
      const petals=[],plants=[]
      drawFlowers([0,0,0],[0,255,0],()=>true,(poly,paint)=>{
        plants.push(poly)
        if(paint==='#ff912e')petals.push(poly)
      },1)
      return [plants.length,petals.length,leafPaint[0]]
    })()`,context)
  }
  const winter=meadow(0),spring=meadow(.55),warm=meadow(1)
  assert.equal(winter[0],0)
  assert.ok(spring[0]>0&&warm[0]>spring[0])
  assert.ok(warm[1]>spring[1])
  assert.notEqual(winter[2],warm[2])
  assert.deepEqual(meadow(0),winter)
})

test('bees visit open flowers, lift off and land on the next blossom',t=>{
  const {context}=setupControls()
  t.after(()=>{players.clear();require('./world').setThaw(0)})
  const result=vm.runInContext(`(()=>{
    flowerBeds.push({x:0,z:0,birth:.3,phase:0,color:'#fff'})
    const counts=[.38,.4,1,0].map(thaw=>{
      World.setThaw(thaw)
      let wings=0
      drawFlowers([0,0,0],[0,255,0],()=>true,(poly,paint)=>{
        if(paint==='#def7ff')wings++
        if(!poly.flat().every(Number.isFinite))throw Error('invalid flower or bee geometry')
      },1)
      return wings
    })
    const flowers=[[0,0,0],[20,0,5]].map(point=>({point,bloom:1}))
    return {counts,poses:[0,1.95,3].map(time=>beeFlight(flowers,time,0))}
  })()`,context)
  assert.deepEqual([...result.counts],[0,2,2,0])
  const [start,flight,end]=result.poses
  assert.deepEqual([...start],[0,-1.9,0])
  assert.ok(flight[1]<-10)
  assert.deepEqual([...end],[20,-1.9,5])
})

test('each hive has visitors that pause at its entrance and return to flowers',t=>{
  const {context}=setupControls()
  t.after(()=>{players.clear();require('./world').setThaw(0)})
  const result=vm.runInContext(`(()=>{
    meadowBeds()
    World.setThaw(1)
    return hives.map(hive=>{
      const origin=grove[hive.tree],top=hiveTop(hive,origin)
      const door=hiveDoor(hive,origin)
      const bed=flowerBeds.find(b=>b.hive===hive)
      const flowers=[{point:[0,270,0],bloom:1}]
      const visit=t=>hiveFlight(flowers,t-bed.departure,bed.departure,door)
      let entrances=0,wings=0
      const visible=(p,r=0)=>Math.hypot(...delta3(p,door))<30+r
      drawHives(origin,visible,(_,color)=>{if(color==='#301d14')entrances++})
      drawFlowers(origin,door,visible,(_,color)=>{if(color==='#def7ff')wings++},18-bed.departure)
      return [entrances,wings,...[17,19].map(t=>Math.hypot(...delta3(visit(t),door))),
        Math.hypot(...delta3(visit(24),beeFlight(flowers,0,0)))]
    })
  })()`,context)
  assert.equal(result.length,3)
  for(const [entrances,wings,...errors] of result){
    assert.equal(entrances,1)
    assert.ok(wings>=2)
    assert.ok(errors.every(e=>e<1e-8))
  }
})

test('only watching the rear inscription to completion reveals the cave',()=>{
  const {context}=setupControls()
  vm.runInContext(`
    me={apple:-1,body:{ground:true,x:[270,290,1215]}}
    watchBoard(1,true)
    watchBoard(4000,true)
  `,context)
  const run=code=>vm.runInContext(code,context)
  assert.equal(run('reading'),0)
  run('me.body.x[2]=1340;watchBoard(5000,true);me.body.x[0]+=5;watchBoard(7600,true);watchBoard(9000,true)')
  assert.equal(run('reading'),0)
  run('watchBoard(10600,true);watchBoard(10700,true);watchBoard(21000,false)')
  assert.equal(run('reading'),101)
  assert.equal(run('caveOpen'),false)
  run('for(let t=22000;t<32000;t+=50)watchBoard(t,true);me.body.x[0]=900;watchBoard(33000,false)')
  assert.equal(run('reading'),0)
  assert.equal(run('caveOpen'),true)
})

test('the revealed cave is reachable and the three crystals unlock the crown',()=>{
  const {context}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run('me={apple:-1,body:{ground:true,x:[1298,290,584]}}')
  assert.ok(Math.hypot(1298-270,584-425)<1050)
  assert.equal(run('atCaveDoor(me)'),false)
  assert.equal(run('caveOpen=true;atCaveDoor(me)'),true)
  run('cave={...World.newCave(),z:2};caveStep(0,-1)')
  assert.equal(run('cave.z'),2)
  run('cave.x=6;cave.z=7;caveStep(1,0);checkCaveHazards(Math.PI/.0024)')
  assert.equal(run('cave.z'),11)
  assert.equal(run('cave.gems.size'),1)
  run(`
    cave.gems.clear()
    function walkRoute(route){
      for(const dir of route){
        const [dx,dz]={u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]}[dir]
        caveStep(dx,dz)
      }
    }
    walkRoute('ulluuurrlllllluurruulluuddrrrrrrrrrrrruuddlllllluu')
  `)
  assert.equal(run('cave.gems.size'),3)
  assert.equal(run('crowned'),true)
  run('cave.x=7;cave.z=11;caveStep(0,1)')
  assert.equal(run('cave'),null)
})

test('magic expires independently and a return visit requires a longer wait',()=>{
  const {context}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run(`
    me={apple:-1,body:{ground:true,x:[270,290,1340]}}
    watchBoard(1,true)
    for(let t=3001;t<12000;t+=50)watchBoard(t,true)
    const end=eraseAt,deadline=caveDeadline
    expireMagic(end-1)
  `)
  assert.ok(run('reading>=writingTime'))
  run('expireMagic(end);watchBoard(end+6000,true)')
  assert.equal(run('reading'),0)
  assert.equal(run('expireMagic(deadline-1);caveOpen'),true)
  assert.equal(run('expireMagic(deadline);caveOpen'),false)
  run(`
    me.body.x[0]=500
    watchBoard(deadline+1,false)
    me.body.x[0]=270
    watchBoard(deadline+2,true)
    watchBoard(deadline+5001,true)
  `)
  assert.equal(run('reading'),0)
  assert.equal(run('watchBoard(deadline+5002,true);reading'),1)
  run(`
    for(let t=5100;t<14000;t+=50)watchBoard(deadline+t,true)
    const secondDeadline=caveDeadline
    me.body.x=[1298,290,584]
    drawChamber=()=>{}
    var drawingContext={}
  `)
  assert.equal(run('playCave(secondDeadline-1)'),true)
  assert.equal(run('playCave(secondDeadline+10000)'),true)
  assert.equal(run('leaveCave();expireMagic(secondDeadline+20000);caveOpen'),false)
})

test('another player wears a gold crown on the 3D head',()=>{
  const {context}=setupControls()
  Object.assign(context,{PI:Math.PI,TWO_PI:2*Math.PI,abs:Math.abs})
  const faces=vm.runInContext(`
    id=0
    me.apple=-1
    tails.set(1,{path:[[0,0,60],[0,0,65]]})
    const gold=[]
    drawWorm3D({id:1,apple:-1,crowned:true},[0,0,60],[0,0,0],
      (points,color)=>{if(color==='#ffe577')gold.push(points)},p=>p,()=>true,
      basis(),[0,0,0],[])
    gold
  `,context)
  assert.equal(faces.length,6)
  assert.ok(faces.flat().every(p=>p.every(Number.isFinite)&&p[1]<0))
})

test('a crowned return opens the fire cave and its timed hazards allow a winning route',()=>{
  const {context,p}=setupControls()
  Object.assign(p,{apple:-1,crowned:true,body:{ground:true,x:[1298,290,584]}})
  context.socket={readyState:1,send:s=>command(p,s)}
  const run=code=>vm.runInContext(code,context)
  run(`
    ws=globalThis.socket
    caveOpen=true
    drawChamber=()=>{}
    var drawingContext={}
    playCave(0)
  `)
  assert.equal(run('cave.hard'),true)
  assert.equal(run('cave.required'),5)
  assert.equal(run('caveBats(0).length'),5)
  assert.equal(run('hotTile(7,2,100)'),true)
  assert.equal(run('hotTile(7,2,1800)'),false)
  run('cave.x=7;cave.z=2;caveStep(0,-1);checkCaveHazards(100)')
  assert.equal(run('cave.burned&&cave.z===11&&!cave.won'),true)
  run(`
    leaveCave()
    awayFromDoor=true
    caveOpen=true
    playCave(0)
    // Each character is 200 ms. Dots wait for a safe crossing.
    const path='.udu.urrrrrruuuulluurruuddllddllllu.dlllllruurruulllld.drrd.dllddduddrruurrrrllu.urruududu.uu'
    for(const [i,d] of [...path].entries()){
      if(d!=='.')caveStep(...{u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]}[d])
      for(let ms=0;ms<=200;ms+=10)checkCaveHazards(i*200+ms)
    }
  `)
  assert.equal(run('cave.won&&!cave.hit&&cave.gems.size===5'),true)
  assert.equal(p.ruby,true)
  players.clear()
})

test('the board selects and finishes a different inscription for each crown',()=>{
  const {context}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run('me={apple:-1,body:{ground:true,x:[270,290,1340]}}')
  for(const [i,word] of ['Mul','Kuldkroon','Rubiin','Safiir','Smaragd','Teemant'].entries()){
    context.start=i*30000+1
    run(`
      me.body.x[0]=500
      watchBoard(start,false)
      me.body.x[0]=270
      Object.assign(me,{crowned:${i>0},ruby:${i>1},sapphire:${i>2},emerald:${i>3},diamond:${i>4}})
      caveOpen=false
      for(let t=start+1;t<start+14000;t+=50)watchBoard(t,true)
    `)
    assert.equal(run("riddle[0].split(/[, ]/)[0]"),word)
    if(i===4)assert.match(run("riddle.join(' ')"),/Kümme tähte/)
    if(i===3)assert.match(run("riddle.join(' ')"),/üheksat rohelist tähte/)
    assert.ok(run("reading>=riddle.join('').length*55&&reading<riddle.join('').length*55+50&&caveOpen"))
  }
})

test('the ruby crown unlocks a playable storm cave and the server awards sapphires',()=>{
  const {context,p}=setupControls()
  Object.assign(p,{apple:-1,crowned:true,ruby:true,body:{ground:true,x:[1298,290,584]}})
  context.socket={readyState:1,send:s=>command(p,s)}
  const run=code=>vm.runInContext(code,context)
  run(`
    ws=globalThis.socket
    caveOpen=true
    drawChamber=()=>{}
    var drawingContext={}
    playCave(0)
  `)
  assert.ok(run('cave.storm&&cave.required===7&&caveBats(0).length===6'))
  assert.ok(run('cave.x=7;cave.z=2;caveStep(0,-1);!cave.won&&cave.z===2'))
  assert.ok(run('checkCaveHazards(0);cave.burned&&cave.z===11'))
  assert.ok(!p.sapphire)
  run(`
    leaveCave()
    awayFromDoor=true
    caveOpen=true
    playCave(0)
    // Wait on safe tiles between crossings and check collisions every 10 ms.
    const path='.lluulllldd.........uur..luuuurrllu..uu..uddrrrrrrrrd.u......ddrrlld..uuurrrruuddddddl..r..dddd......uul...lllu..u.lllluuuullu.drrrruu'
    for(const [i,d] of [...path].entries()){
      if(d!=='.')caveStep(...{u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]}[d])
      for(let ms=0;ms<=200;ms+=10)checkCaveHazards(i*200+ms)
    }
  `)
  assert.ok(run('cave.won&&!cave.hit&&cave.gems.size===7'))
  assert.ok(p.sapphire&&p.ruby&&p.crowned)
  players.clear()
})

test('sapphire wearers can cross the spike waves and earn emeralds',()=>{
  const {context,p}=setupControls()
  Object.assign(p,{apple:-1,crowned:true,ruby:true,sapphire:true,body:{ground:true,x:[1298,290,584]}})
  context.socket={readyState:1,send:s=>command(p,s)}
  const run=code=>vm.runInContext(code,context)
  run(`
    ws=globalThis.socket
    caveOpen=true
    drawChamber=()=>{}
    var drawingContext={}
    playCave(0)
  `)
  assert.ok(run('cave.shadow&&cave.required===9&&caveBats(0).length===8'))
  assert.ok(run('cave.x=7;cave.z=2;caveStep(0,-1);!cave.won&&cave.z===2'))
  assert.ok(run('checkCaveHazards(0);cave.burned&&cave.z===11'))
  assert.ok(!p.emerald)
  run(`
    leaveCave()
    awayFromDoor=true
    caveOpen=true
    playCave(0)
    const path='..lluulldd......uuu..ullrruudruruuu.drrrruurrrrlldd...llddrd...urddrrddlldd.......uu.uuullu.uu.lllluu........llllrrrrdd.rruu'
    for(const [i,d] of [...path].entries()){
      if(d!=='.')cave.tap={u:'KeyW',d:'KeyS',l:'KeyA',r:'KeyD'}[d]
      for(let ms=0;ms<200;ms+=10)playCave(i*200+ms)
    }
  `)
  assert.ok(run('cave.won&&!cave.hit&&cave.gems.size===9'))
  assert.ok(p.emerald&&p.sapphire&&p.ruby&&p.crowned)
  players.clear()
})

test('emerald wearers can evade the mirror beams and earn a diamond',()=>{
  const {context,p}=setupControls()
  Object.assign(p,{apple:-1,crowned:true,ruby:true,sapphire:true,emerald:true,body:{ground:true,x:[1298,290,584]}})
  context.socket={readyState:1,send:s=>command(p,s)}
  const run=code=>vm.runInContext(code,context)
  run(`
    ws=globalThis.socket
    caveOpen=true
    drawChamber=()=>{}
    var drawingContext={}
    playCave(0)
  `)
  assert.ok(run('cave.mirror&&cave.required===10&&caveBats(0).length===9'))
  assert.ok(run('cave.x=7;cave.z=2;caveStep(0,-1);!cave.won&&cave.z===2'))
  assert.ok(run('checkCaveHazards(0);cave.burned&&cave.z===11'))
  assert.ok(!p.diamond)
  run(`
    leaveCave()
    awayFromDoor=true
    caveOpen=true
    playCave(0)
    const path='..................................lluuuu.....llu.urrd....uuu..u.....ullllrrrrddrrrru......urrrrllllddddddrruullddrrd...ddd.rruullu.ullllllu..dlld...dllddrruuuurru..drruuuuuu'
    for(const [i,d] of [...path].entries()){
      if(d!=='.')cave.tap={u:'KeyW',d:'KeyS',l:'KeyA',r:'KeyD'}[d]
      for(let ms=0;ms<200;ms+=10)playCave(i*200+ms)
    }
  `)
  assert.ok(run('cave.won&&!cave.hit&&cave.gems.size===10'))
  assert.ok(p.diamond&&p.emerald&&p.sapphire&&p.ruby&&p.crowned)
  players.clear()
})

test('touch maze input survives short taps, holds and downward movement at the exit',t=>{
  t.after(()=>players.clear())
  const {context,p,pulse}=setupControls(true)
  Object.assign(p,{apple:-1,body:{ground:true,x:[1298,290,584]}})
  const run=code=>vm.runInContext(code,context)
  run(`
    ws=new WebSocket()
    caveOpen=true
    drawChamber=()=>{}
    caveBats=()=>[]
    var drawingContext={}
    mazePad.setPointerCapture=()=>{}
    mazePad.querySelector=()=>null
    mazePad.contains=button=>!!button
    const arrow=key=>({dataset:{key},classList:{add(){}}})
    const finger={pointerId:1,pointerType:'touch',stopPropagation(){},preventDefault(){}}
    const press=key=>mazePad.onpointerdown({...finger,target:arrow(key)})
    const lift=()=>mazePad.onpointerup(finger)
    const tap=key=>{press(key);lift()}
    playCave(0)
    tap('KeyS')
    playCave(10)
  `)
  assert.equal(run('viewButton.textContent'),'Välju koopast')
  assert.ok(run('cave&&cave.z===11&&stick.hidden&&!mazePad.hidden'))
  pulse()
  assert.equal(p.walk,0)
  // Two quick taps before the first frame must turn the corner in order.
  run("tap('KeyW');tap('KeyA');playCave(220)")
  assert.ok(run('cave.x===7&&cave.z===10'))
  run('playCave(390);playCave(560)')
  assert.ok(run('cave.x===6&&cave.z===10'))
  run("press('KeyD');playCave(580);playCave(759)")
  assert.equal(run('cave.x'),7)
  run('playCave(760);lift();playCave(1180)')
  assert.equal(run('cave.x'),8)
  run(`
    press('KeyD')
    playCave(1200)
    document.elementFromPoint=()=>arrow('KeyW')
    mazePad.onpointermove(finger)
    lift()
    playCave(1370)
  `)
  assert.ok(run('cave.x===9&&cave.z===9'))
  run("press('KeyA');mazePad.onpointercancel({...finger,type:'pointercancel'});playCave(1600)")
  assert.equal(run('cave.x'),9)
  assert.ok(run('viewButton.onclick();!cave&&!caveOpen&&fpv&&mazePad.hidden&&!stick.hidden'))
  assert.equal(run('viewButton.textContent'),'Üldvaade')
})

test('flower landing and petal keys use the same commands as touch controls',t=>{
  t.after(()=>players.clear())
  const {context,listeners}=setupControls(true)
  vm.runInContext(`
    me.bee=true
    me.bloom=0
    const sent=[]
    send=s=>sent.push(s)
  `,context)
  listeners.keydown({code:'Space',preventDefault(){}})
  assert.equal(vm.runInContext('sent.at(-1)',context),'flower:0')
  vm.runInContext('me.flower={hits:1,petal:2};petals[2].onclick()',context)
  listeners.keydown({code:'Digit3'})
  assert.equal(vm.runInContext('sent.slice(-2).join(",")',context),'drop:1:2,drop:1:2')
  vm.runInContext('leaveFlower()',context)
  assert.equal(vm.runInContext('sent.at(-1)',context),'flower:cancel')
})

test('honey game accepts the displayed meter frame by space or touch and blocks flight',t=>{
  t.after(()=>players.clear())
  const {context,listeners}=setupControls(true)
  vm.runInContext(`
    me.bee=true
    me.comb={start:100,hits:0}
    meterFrame=1210
    const actions=[]
    send=s=>actions.push(s)
  `,context)
  listeners.keydown({code:'KeyW'})
  listeners.keydown({code:'Space',preventDefault(){}})
  vm.runInContext('meterFrame=1210;pressComb()',context)
  assert.equal(vm.runInContext('actions.join(",")',context),'comb:100:1210,comb:100:1210')
})

test('bee bank eases into a turn without changing aim and levels in hover',()=>{
  const {context}=setupControls()
  const [angle,aim,level]=vm.runInContext(`
    (()=>{
      me.airVelocity=[-18,0,0]
      const axes=basis(0,0)
      const tilted=bankBeeCamera(axes,100)
      const angle=beeBank
      delete me.airVelocity
      for(let i=1;i<=20;i++)bankBeeCamera(axes,100+i*50)
      return [angle,tilted[2],beeBank]
    })()
  `,context)
  assert.ok(angle>.08&&angle<.1)
  assert.equal(aim[2],-1)
  assert.ok(Math.abs(level)<.001)
  players.clear()
})

test('other players see a striped bee with moving wings that settle on a flower',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const result=vm.runInContext(`(()=>{
    const other={bee:true,id:1,body:{forward:[0,0,-1],n:[0,-1,0]},look:[Math.PI/2,0],airVelocity:[8,-10,0]}
    const render=time=>{
      const faces=[]
      drawPlayerBee(other,[200,120,350],time,(poly,color)=>{
        if(!poly.flat().every(Number.isFinite))throw Error('invalid player bee')
        faces.push({poly,color})
      })
      return faces
    }
    const a=render(0),b=render(.03)
    other.flower={bed:2}
    return [a,b,render(0),render(.03)]
  })()`,context)
  const [a,b,c,d]=result
  assert.equal(a.filter(face=>face.color==='#def7ff').length,2)
  assert.equal(a.filter(face=>face.color==='#fff8df').length,2)
  assert.ok(a.some(face=>face.color==='#ffbf19'))
  assert.ok(a.some(face=>face.color==='#342520'))
  assert.notDeepEqual(a,b)
  assert.deepEqual(c,d)
})

test('bee chase view switches by V and touch, keeps the bee framed and preserves steering',t=>{
  t.after(()=>players.clear())
  const {context,listeners}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run(`
    me.body={ground:true,x:[190,270,800],n:[0,-1,0],forward:[0,0,-1]}
    updateBeeView()
  `)
  assert.ok(run('beeViewButton.hidden'))
  run('me.bee=true;updateBeeView()')
  assert.equal(run('beeViewButton.textContent'),'V · Jälitusvaade')
  listeners.keydown({code:'KeyV'})
  listeners.keydown({code:'KeyV',repeat:true})
  assert.ok(run('chaseBee'))
  assert.equal(run('beeViewButton.textContent'),'V · Silmavaade')
  run('lookYaw=1.2')
  for(const pitch of [-Math.PI/2,0,Math.PI/2]){
    const [eyeY,x,y,z,unchanged]=run(`(()=>{
      lookPitch=${pitch}
      const aim=surfaceAxes()[2]
      const {eye,axes}=beeChaseCamera(me.body.x,1000)
      const relative=delta3(me.body.x,eye)
      return [eye[1],...axes.map(a=>dot3(relative,a)),dot3(aim,surfaceAxes()[2])]
    })()`)
    assert.ok(eyeY<290)
    assert.ok(Math.abs(x)<.001&&Math.abs(y-24)<.001&&Math.abs(z-86)<.001)
    assert.ok(Math.abs(unchanged-1)<.001)
  }
  run('beeViewButton.onclick()')
  assert.ok(!run('chaseBee'))
  run('fpv=false;updateBeeView()')
  assert.ok(run('beeViewButton.hidden'))
})

test('space cannot land a bee on grass and G only lands low over clear ground',t=>{
  t.after(()=>players.clear())
  const {context,listeners}=setupControls()
  vm.runInContext(`
    me.bee=true
    me.body={ground:true,x:[190,80,815],forward:[0,0,-1],n:[0,-1,0]}
    const actions=[]
    send=s=>actions.push(s)
  `,context)
  const press=code=>listeners.keydown({code,preventDefault(){}})
  press('KeyG')
  press('Space')
  vm.runInContext('me.body.x[1]=270',context)
  press('Space')
  assert.equal(vm.runInContext('actions.length',context),0)
  press('KeyG')
  assert.equal(vm.runInContext('actions.join(",")',context),'stop,landBee')
})

test('bee and chase camera pitch steeply in open air',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const angles=vm.runInContext(`(()=>{
    const tilts=[]
    beeModel=(...args)=>tilts.push(args[6])
    for(const sign of [-1,1]){
      me.airVelocity=[0,sign*22,0]
      drawPlayerBee(me,me.body.x,0,null)
      lookPitch=sign*Math.PI/2
      tilts.push(beeChaseCamera([0,100,0],1000).axes[2][1])
    }
    return tilts
  })()`,context)
  assert.ok(angles[0]<-.8&&angles[1]<-.85)
  assert.ok(angles[2]>.8&&angles[3]>.98)
})

test('in flight the bee rolls into both turns more than the horizon and levels out',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const [right,bank,left,level]=vm.runInContext(`(()=>{
    me.airVelocity=[0,0,-20]
    bankBeeCamera(basis(),100)
    for(let i=1;i<=10;i++){
      lookYaw+=.05
      bankBeeCamera(basis(),100+i*30)
    }
    const right=beeRoll,bank=beeBank
    for(let i=1;i<=20;i++){
      lookYaw-=.05
      bankBeeCamera(basis(),400+i*30)
    }
    const left=beeRoll
    delete me.airVelocity
    for(let i=1;i<=50;i++)bankBeeCamera(basis(),1000+i*30)
    return [right,bank,left,beeRoll]
  })()`,context)
  assert.ok(right>bank&&bank>0&&right<=.8)
  assert.ok(left<0&&left>=-.8)
  assert.ok(Math.abs(level)<.001)
})

test('low bee camera prediction and the chase camera stay above the grass',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const [baseY,eyeY]=vm.runInContext(`(()=>{
    me.bee=true
    me.body={ground:true,x:[0,289.75,0],n:[0,-1,0],forward:[0,0,-1]}
    me.walk=1000
    held='KeyW'
    motion={from:[0,260,0],to:me.body.x,start:0,duration:90}
    lookPitch=-Math.PI/2
    const base=cameraLocation(135)
    return [base[1],beeChaseCamera(base,135).eye[1]]
  })()`,context)
  assert.equal(baseY,289.75)
  assert.ok(eyeY<290)
})

test('bee course gates render at both bridge approaches and along the full rally lap',t=>{
  t.after(()=>players.clear())
  const {context,listeners}=setupControls(true)
  vm.runInContext(`
    me.bee=true
    me.body.x=BeeCourse.start
    const actions=[]
    send=s=>actions.push(s)
    updateBeeView()
    courseButton.onclick()
  `,context)
  assert.equal(vm.runInContext('actions.at(-1)',context),'course:start')
  const counts=vm.runInContext(`BeeCourse.gates.map((gate,index)=>{
    me.course={index}
    let gold=0
    drawCourse((poly,paint)=>{
      if(!poly.flat().every(Number.isFinite))throw Error('invalid ring geometry')
      if(paint==='#ffb51f')gold++
    },()=>true)
    return gold
  })`,context)
  assert.ok(counts.every(n=>n>0))
  listeners.keydown({code:'KeyF'})
  assert.equal(vm.runInContext('actions.at(-1)',context),'course:start')
  listeners.keydown({code:'KeyF'})
  assert.equal(vm.runInContext('actions.at(-1)',context),'course:quit')
})

test('reconnecting in a race retains steering only while the control is held',t=>{
  t.after(()=>players.clear())
  const {context,p,listeners,pulse}=setupControls()
  Object.assign(p,{bee:true,id:0,course:{index:38,start:Date.now()-40000},
    body:{ground:true,x:[140,120,145],forward:[0,0,-1],n:[0,-1,0]}})
  context.setTimeout=fn=>{context.reconnect=fn}
  context.packet=JSON.stringify({now:Date.now(),players:[p],ages:apples.map(()=>null),gone:apples.map(()=>[])})
  const run=code=>vm.runInContext(code,context)
  run('id=0;lookYaw=.75;lookPitch=-.35')
  listeners.keydown({code:'KeyW',preventDefault(){}})
  const close=()=>run('ws.readyState=3;ws.onclose({code:1006})')
  const resume=()=>run('reconnect();ws.onmessage({data:JSON.stringify({id:0})});ws.onmessage({data:packet})')
  close()
  p.walk=0
  resume()
  pulse()
  assert.ok(p.walk>Date.now())
  assert.ok(run('lookYaw===.75&&lookPitch===-.35&&me.course.index===38'))
  close()
  listeners.keyup({code:'KeyW'})
  p.walk=0
  resume()
  pulse()
  assert.equal(p.walk,0)
})

test('bee camera keeps moving through delayed and batched flight snapshots without rewinding',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run(`
    let clock=0
    performance={now:()=>clock}
    held='KeyW'
    state={now:0}
    me={apple:-1,bee:true,walk:2000,body:{ground:true,x:[0,100,0],n:[0,-1,0],forward:[0,0,-1]}}
    updateMotion(-1)
    function sample(at,stamp){
      clock=at
      state.now=stamp
      me.airVelocity=[0,0,-18]
      me.body.x=[0,100,-stamp/5]
      updateMotion(-1)
    }
    sample(90,90)
  `)
  const packets=new Map([[390,[180,270,360]],[450,[450]],[810,[810]],[900,[900]]])
  let previous=0
  for(let ms=105;ms<=960;ms+=15){
    for(const stamp of packets.get(ms)||[]){
      const before=run('cameraLocation('+ms+')[2]')
      run('sample('+ms+','+stamp+')')
      assert.ok(Math.abs(run('cameraLocation('+ms+')[2]')-before)<.001)
    }
    const z=run('cameraLocation('+ms+')[2]')
    assert.ok(previous-z>2.9&&previous-z<3.1,'uneven frame at '+ms+' ms')
    previous=z
  }
  assert.ok(run('Math.abs(cameraLocation(10000)[2]-me.body.x[2])<82'))
  assert.ok(run('Math.abs(cameraLocation(10000)[2]-cameraLocation(9000)[2])<.001'))
  run('clock=990;state.now=990;me.walk=0;delete me.airVelocity;updateMotion(-1)')
  assert.equal(run('cameraLocation(1250)[2]'),-180)
})

test('offline flight stays steerable, records bridge crossings and reconciles without trusting client position',t=>{
  t.after(()=>players.clear())
  const {context,listeners,pulse}=setupControls()
  const run=code=>vm.runInContext(code,context)
  run(`
    let clock=0
    performance={now:()=>clock}
    state={now:10000,received:0}
    ws.readyState=3
    const gateIndex=BeeCourse.gates.findIndex(g=>g.label==='Silla alt läbi')
    const [x,y,z]=BeeCourse.gates[gateIndex].point
    me={apple:-1,bee:true,beeTime:10000,course:{index:gateIndex,start:2000},
      body:{ground:true,x:[x+70,y,z],forward:[-1,0,0],n:[0,-1,0]}}
    const original=JSON.stringify(me)
    const messages=[]
    send=s=>messages.push(s)
  `)
  listeners.keydown({code:'KeyW',preventDefault(){}})
  const frames=[]
  for(let i=1;i<=30;i++){
    run('clock='+i*50)
    pulse()
    frames.push(run('cameraLocation(clock)[0]'))
  }
  assert.ok(frames.slice(4).every((x,i)=>x<frames[i+3]))
  assert.ok(run('me.course.index===gateIndex+1'))
  run('lookYaw=.9;clock=2200')
  pulse()
  assert.ok(run('me.body.x[2]<z-10'))
  run('resumeFlight(10000)')
  const samples=JSON.parse(run("messages.at(-1).slice(13)"))
  const original=JSON.parse(run('original'))
  require('./bee-flight').replay(original,samples,12200)
  assert.deepEqual(original.body.x,JSON.parse(run('JSON.stringify(me.body.x)')))
  assert.equal(original.course.index,run('me.course.index'))
  run('clock=6000')
  pulse()
  assert.equal(run('flightGap.samples.length'),require('./bee-flight').maxSteps)
})

test('in free flight and races the chase camera fits under both decks in either direction',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  assert.ok(vm.runInContext(`(()=>{
    me.bee=true
    for(const bridge of World.bridges)for(const course of [null,{index:3}])for(const direction of [-1,1]){
      me.course=course
      me.body={ground:true,forward:[direction,0,0],n:[0,-1,0]}
      for(const pitch of [-1,0,1])for(const offset of [-80,0,80]){
        lookPitch=pitch
        const base=[bridge.x+offset,271,bridge.z+34]
        const {eye,axes}=beeChaseCamera(base,1000)
        if(eye[1]<=290-World.bridgeHeight(34)+4||eye[1]>=290)return false
        const d=delta3(base,eye)
        if(dot3(d,axes[2])<50||Math.abs(dot3(d,axes[1]))>35)return false
      }
    }
    return true
  })()`,context))
})

test('chase camera settles close to the grass even during a steep descent',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const heights=vm.runInContext(`(()=>{
    me.bee=true
    me.body={ground:true,x:[420,289.75,600],n:[0,-1,0],forward:[0,0,-1]}
    return [-Math.PI/2,0,Math.PI/2].map(pitch=>{
      lookPitch=pitch
      return 290-beeChaseCamera(me.body.x,1000).eye[1]
    })
  })()`,context)
  assert.ok(heights.every(height=>height>=3&&height<9))
})

test('bee stunt keys roll both ways and fly a closed vertical loop',t=>{
  t.after(()=>players.clear())
  const {p,listeners,context}=setupControls()
  const flight=require('./bee-flight')
  p.bee=true
  p.body={x:[0,280,0],n:[0,-1,0],forward:[0,0,-1],ground:true}
  p.walk=0
  p.look=[Math.PI/2,0]
  const step=()=>flight.step(p,(p.beeTime||0)+90)
  for(const [code,sign] of [['KeyQ',-1],['KeyE',1]]){
    listeners.keydown({code})
    for(let i=0;i<8;i++)step()
    assert.equal(vm.runInContext('stuntAngle(me,0)',context),sign*Math.PI)
    for(let i=0;i<6;i++)step()
    assert.ok(!p.stunt)
  }
  listeners.keydown({code:'KeyX'})
  command(p,'stunt:left')
  assert.equal(p.stunt.kind,'loop')
  for(let i=1;i<=24;i++){
    step()
    if(i===6)assert.ok(p.body.x[0]>60)
    if(i===12)assert.ok(p.body.x[1]<150)
    if(i===18)assert.ok(p.body.x[0]<-60)
  }
  assert.deepEqual(p.body.x,[0,280,0])
  assert.ok(!p.stunt)
  p.body.x[1]=require('./world').flightArea.ceiling
  command(p,'stunt:loop')
  assert.ok(!p.stunt)
})

test('level low flight fits between the original hive base and grass throughout a wingbeat',t=>{
  t.after(()=>players.clear())
  const {context}=setupControls()
  const [top,bottom]=vm.runInContext(`(()=>{
    const [x,,z]=World.hiveBase
    me.bee=true
    me.id=0
    me.body={ground:true,x:[x,World.flightArea.floor,z],n:[0,-1,0],forward:[0,0,-1]}
    const heights=[]
    for(let i=0;i<32;i++)drawPlayerBee(me,me.body.x,i*Math.PI/752,
      poly=>heights.push(...poly.map(point=>point[1])))
    return [Math.min(...heights),Math.max(...heights)]
  })()`,context)
  assert.ok(top>280&&bottom<290&&bottom>289)
})
