;(()=>{
  const dialog=el('chess'),grid=el('squares'),status=el('chessStatus'),actions=el('chessActions')
  const glyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'}
  const names={k:'kuningas',q:'lipp',r:'vanker',b:'oda',n:'ratsu',p:'ettur'}
  const coord=i=>'abcdefgh'[i%8]+(8-Math.floor(i/8))
  let selected='',promotion=[],previous='',faces=[],playing=false,oldPitch=0,oldYaw=0
  const hud=el('chessHud'),promote=el('promote')
  const seated=c=>c.white===id||c.black===id
  let lastPosition=''
  const positionKey=c=>c.pieces+c.turn+c.last+c.result
  function leaveFPV(){
    if(!playing)return
    playing=false
    hud.hidden=true
    lookPitch=oldPitch
    lookYaw=oldYaw
    selected=''
    promotion=[]
    promote.replaceChildren()
  }
  function close(){
    if(dialog.open)dialog.close()
    if(playing){leaveFPV();send('chess:leave')}
  }
  function playFPV(){
    if(playing||!fpv||!World.nearChess(me))return
    stopWalking()
    playing=true
    lastPosition=positionKey(state.chess)
    hud.hidden=false
    oldPitch=lookPitch
    oldYaw=lookYaw
    const [x,,z]=delta3(me.body.x,World.chessBoard),[a,,b]=me.body.forward
    lookYaw=Math.atan2(b*x-a*z,-a*x-b*z)
    lookPitch=Math.atan2(67,Math.hypot(x,z))
    if(dialog.open)dialog.close()
    else send('chess:open')
    renderPromotion()
  }
  function hint(){
    const c=state.chess
    if(!playing)return 'Klõpsa malelaual · F'
    if(c.result)return c.result
    if(promotion.length)return 'Vali malend'
    if(!c.bot&&c.black==null)return 'Ootad teist mängijat'
    if((c.turn==='w'?c.white:c.black)!==id)return c.bot?'Arvuti käik':'Vastase käik'
    return (c.check?'Tuli! ':'')+(selected?selected+' → vali sihtruut':'Sinu käik · vali malend')
  }
  function renderPromotion(){
    promote.replaceChildren()
    for(const move of promotion){
      const b=button(glyph[move[4]],()=>{
        send('chess:'+move)
        promotion=[];selected='';promote.replaceChildren()
      })
      b.setAttribute('aria-label',names[move[4]])
      promote.append(b)
    }
  }
  hud.onpointerdown=hud.onpointerup=e=>e.stopPropagation()
  el('play3d').onclick=playFPV
  el('topView').onclick=enter
  function button(label,fn){
    const b=document.createElement('button')
    b.textContent=label
    b.onclick=fn
    return b
  }
  function choose(square){
    const c=state.chess
    if(c.paused&&!playing)return
    if((c.turn==='w'?c.white:c.black)!==id||!c.bot&&c.black==null||c.result)return
    const moves=c.moves.filter(m=>m.slice(0,4)===selected+square)
    if(moves.length===1){send('chess:'+moves[0]);selected='';promotion=[]}
    else if(moves.length>1)promotion=moves
    else{selected=c.moves.some(m=>m.startsWith(square))&&selected!==square?square:'';promotion=[]}
    if(dialog.open)render()
    else renderPromotion()
  }
  function render(){
    const c=state.chess
    const black=c.black===id,seated=black||c.white===id
    const player=(n,name)=>state.players.find(p=>p.id===n)?.name||name||'…'
    el('play3d').hidden=!fpv||!seated||!!c.result
    const ready=c.bot||c.black!=null
    const mine=(c.turn==='w'?c.white:c.black)===id
    el('chessPlayers').textContent=c.white==null?'Vaba laud':player(c.white,c.whiteName)+'  ·  '+(c.bot?'Arvuti':player(c.black,c.blackName))
    const resume=c.resume.includes(id)
    const free=c.white==null||c.available&&!seated
    status.textContent=c.result||(resume?(free?'Sinu partii on pausil':'Sinu partii on salvestatud · laud on hõivatud'):c.paused?
      (free?'Partii on pausil':seated?'Vastase käik · võid lauast lahkuda':'Mängija on eemal'):promotion.length?'Vali malend':c.white==null?'Vali vastane':!ready?
      seated?'Ootad teist mängijat':'Istu mustade poolele':
      (c.check?'Tuli! ':'')+(mine?'Sinu käik':c.turn==='w'?'Valge käik':'Musta käik'))
    actions.replaceChildren()
    const action=(label,cmd)=>actions.append(button(label,()=>send('chess:'+cmd)))
    if(promotion.length){
      for(const m of promotion)action(glyph[m[4]]+' '+names[m[4]],m)
    }else if(resume){
      if(free)action('Jätka partiid','resume')
    }else if(free){
      action('Arvuti vastu','solo');action('Kahekesi','join')
    }else if(!ready&&!seated)action('Liitu mänguga','join')
    else if(seated&&c.result)action('Uus mäng','reset')
    else if(seated&&ready)action('Alistu','resign')
    else if(seated)action('Tühista ootus','leaveGame')
    else if(!seated)actions.textContent='Vaatad mängu'
    grid.replaceChildren()
    for(let n=0;n<64;n++){
      const i=black?63-n:n,sq=coord(i),p=c.pieces[i],type=p.toLowerCase()
      const cell=button(glyph[type]||'',()=>choose(sq))
      cell.className=(Math.floor(n/8)+n)%2?'dark':'light'
      if(p!=='.'&&p!==type)cell.classList.add('ivory')
      if(c.last.slice(0,2)===sq||c.last.slice(2,4)===sq)cell.classList.add('last')
      if(selected===sq)cell.classList.add('selected')
      if(selected&&c.moves.some(m=>m.startsWith(selected+sq)))cell.classList.add('legal')
      cell.setAttribute('aria-label',sq+(p==='.'?'':' '+(p===type?'must ':'valge ')+names[type]))
      if(n%8===0)cell.dataset.rank=sq[1]
      if(n>=56)cell.dataset.file=sq[0]
      grid.append(cell)
    }
  }
  function sync(){
    if(!dialog.open&&!playing)return
    if(!World.nearChess(me)||!state.chess||playing&&!seated(state.chess)){close();return}
    const key=JSON.stringify([state.chess,state.players.map(p=>[p.id,p.name])])
    if(previous!==key){
      previous=key
      const position=positionKey(state.chess)
      if(lastPosition!==position){selected='';promotion=[]}
      lastPosition=position
      if(dialog.open)render()
      else renderPromotion()
    }
  }
  function enter(){
    if(dialog.open||!World.nearChess(me)||!state.chess)return
    leaveFPV()
    stopWalking()
    if(freeMouse){freeMouse=false;mouseMode()}
    previous=''
    send('chess:open')
    dialog.showModal()
    sync()
  }
  dialog.onclose=()=>{
    if(!playing){selected='';promotion=[];send('chess:leave')}
  }
  el('chessClose').onclick=()=>dialog.close()
  function click(e){
    if(!World.nearChess(me))return false
    const rect=arena.getBoundingClientRect(),locked=document.pointerLockElement===arena
    const x=locked?0:e.clientX-rect.left-width/2,y=locked?0:e.clientY-rect.top-height/2
    // Pick the last painted face, including the sides and tops of the pieces.
    const hit=faces.findLast(item=>hitBoard(item.poly,x,y))
    if(!hit)return false
    const c=state.chess
    if(!hit.chessSquare||!seated(c)||c.result)enter()
    else{
      if(!playing)playFPV()
      choose(hit.chessSquare)
    }
    return true
  }
  // Build each turned wooden piece once, in local coordinates with Y pointing up.
  const meshes=new Map()
  function pieceMesh(piece,mirror,small){
    const key=piece+(mirror?'L':'R')+(small?'s':'')
    if(meshes.has(key))return meshes.get(key)
    const type=piece.toLowerCase(),dark=piece===type,mesh=[]
    const palette=dark?[[9,14,24],[109,129,155]]:[[148,92,48],[255,249,217]]
    function add(poly,normal,paint){
      if(mirror){
        normal[0]*=-1
        poly=poly.map(([x,h,z])=>[-x,h,z])
      }
      const [a,b,c]=normal,len=Math.hypot(a,b,c)
      const light=Math.max(0,(-.48*a+.79*b+.38*c)/len)
      const t=Math.min(1,.17+.73*light+.16*light**12)
      const color=paint||'rgb('+palette[0].map((v,i)=>Math.round(v+(palette[1][i]-v)*t)).join(',')+')'
      mesh.push({poly,normal,color})
    }
    function turn(profile,n=small?6:12){
      const step=2*Math.PI/n
      const rings=profile.map(([h,r])=>Array.from({length:n},(_,i)=>[r*Math.cos(i*step),h,r*Math.sin(i*step)]))
      for(let j=1;j<rings.length;j++){
        const [h,r]=profile[j],[prev,base]=profile[j-1]
        for(let i=0;i<n;i++){
          const k=(i+1)%n,a=(i+.5)*step
          const poly=[rings[j-1][i],rings[j-1][k],rings[j][k]]
          if(r)poly.push(rings[j][i])
          add(poly,[(h-prev)*Math.cos(a),(base-r)*Math.cos(step/2),(h-prev)*Math.sin(a)])
        }
      }
    }
    function block(x,y,z,w,h,d){
      const lo=[x-w/2,y,z-d/2],hi=[x+w/2,y+h,z+d/2]
      for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
        const normal=[0,0,0]
        normal[axis]=sign
        add([[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>{
          const p=lo.slice(),a=(axis+1)%3,b=(axis+2)%3
          if(sign>0)p[axis]=hi[axis]
          if(u)p[a]=hi[a]
          if(v)p[b]=hi[b]
          return p
        }),normal)
      }
    }
    const r={p:2.24,n:2.75,b:2.63,r:2.82,q:2.95,k:3.05}[type]
    turn([[0,r-.16],[.27,r],[.74,r],[1.14,r-.42],[1.26,r-.78],[1.55,r-.5],[1.84,r-.83]])
    if(type==='p'){
      turn([[1.84,1.41],[2.65,.85],[3.25,.78],[3.47,1.34],[3.77,1.24],[3.9,.75],
        [4.25,1.19],[4.92,1.44],[5.62,1.26],[6.15,.76],[6.36,0]])
    }else if(type==='r'){
      turn([[1.84,r-.83],[2.55,1.8],[5.6,1.65],[6.3,2.52],[7,2.52],[7,0]])
      for(const x of [-1.52,0,1.52])for(const z of [-1.52,0,1.52]){
        if(x||z)block(x,6.98,z,1.13,1.33,1.13)
      }
    }else if(type==='n'){
      turn([[1.84,r-.83],[2.15,2.15],[2.52,1.95],[2.52,0]])
      // Taper the carved neck towards the muzzle and bevel both cheeks.
      const outline=[[-2.15,2.5],[-2.45,4.2],[-2.15,6.3],[-1.42,8.2],[-.65,8.75],
        [-.58,10.05],[.32,9.12],[1.3,8.53],[1.47,7.88],[2.96,6.38],[2.62,5.51],
        [1.94,5.36],[.48,6.08],[.14,5.42],[.67,4.4],[1.86,3.3],[1.93,2.5]]
      const point=([x,h],s,inset=0)=>[x*(1-inset),h+(6-h)*inset,s*(h<4?1.38:x>1.6 ? .61 : .98)]
      for(const s of [-1,1]){
        add(outline.map(p=>point(p,s,.095)),[0,.12,s])
        for(let i=0;i<outline.length;i++){
          const p=outline[i],q=outline[(i+1)%outline.length]
          const nx=p[1]-q[1],ny=q[0]-p[0]
          add([point(p,s,.095),point(q,s,.095),point(q,s),point(p,s)],[nx,ny,s])
          if(s===1)add([point(p,1),point(q,1),point(q,-1),point(p,-1)],[nx,ny,0])
        }
        add([[.44,7.91],[.78,8.14],[1.05,7.9],[.75,7.64]].map(([x,h])=>[x,h,s*1.04]),[0,0,s],dark?'#ecd18d':'#3e2e25')
      }
    }else{
      const h={b:6.1,q:7.45,k:7.9}[type]
      turn([[1.84,r-.83],[2.6,1.55],[4.45,1.04],[h-.68,.92],[h,1.56],
        [h+.14,2.08],[h+.51,2.08],[h+.76,1.35],[h+.97,1.5],[h+1.12,1.1]])
      if(type==='b'){
        turn([[7.22,1.1],[7.75,1.68],[8.46,1.76],[9.2,1.35],[10.27,.34],[10.48,.57],[10.92,.41],[11.03,0]])
        for(const s of [-1,1])add([[-.8,9.76,.86],[-.54,9.97,.78],[.66,8.07,1.72],[.34,8.02,1.77]]
          .map(([u,h,v])=>[s*u,h,s*v]),[0,1,s],dark?'#0c101a':'#724423')
      }else if(type==='q'){
        turn([[8.57,1.1],[9.05,1.78],[10.36,2.2],[10.36,1.47],[10.96,.68],[11.4,.78],[11.9,.54],[12.1,0]])
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4
          block(2*Math.cos(a),10.25,2*Math.sin(a),.62,1.13,.62)
        }
      }else{
        turn([[9.02,1.1],[9.79,2.06],[10.54,1.87],[11.04,.89],[11.04,0]])
        block(0,11,0,.79,3.08,.8)
        block(-.92,12.24,0,1.07,.75,.77)
        block(.92,12.24,0,1.07,.75,.77)
      }
    }
    meshes.set(key,mesh)
    return mesh
  }
  function drawPiece3D(piece,x,y,z,eye,face,highlight){
    const dx=eye[0]-x,dy=y-eye[1],dz=eye[2]-z
    const mirror=piece.toLowerCase()==='n'&&x>World.chessBoard[0]
    const small=dx*dx+dy*dy+dz*dz>170*170
    for(const {poly,normal,color} of pieceMesh(piece,mirror,small)){
      const [a,b,c]=poly[0]
      if((dx-a)*normal[0]+(dy-b)*normal[1]+(dz-c)*normal[2]<=0)continue
      face(poly.map(([u,h,v])=>[x+u,y-h,z+v]),highlight&&b<1.6?highlight:color)
    }
  }
  function draw(origin,surface,camera,visible,eye){
    const [x,y,z]=delta3(World.chessBoard,origin)
    if(!visible([x,y-18,z],65)||camera([x,y,z])[2]>550)return
    const detailed=camera([x,y,z])[2]<240
    let sq=''
    function face(poly,color){
      surface(poly,color,undefined,undefined,sq)
    }
    function square(u,v,h,r){
      return [[-r,-r],[r,-r],[r,r],[-r,r]].map(([a,b])=>[x+u+a,y-h,z+v+b])
    }
    function box(u,v,bottom,top,r){
      const a=square(u,v,bottom,r),b=square(u,v,top,r)
      for(let j=0;j<4;j++){
        const k=(j+1)%4
        face([a[j],a[k],b[k],b[j]],j%2?'#743f28':'#a35c34')
      }
    }
    for(const a of [-30,30])for(const b of [-30,30])box(a,b,-2,13,4)
    box(0,0,13,18,38)
    for(const a of [-1,1]){
      face([[x-38,y-18,z+a*38],[x+38,y-18,z+a*38],[x+38,y-18,z+a*32],[x-38,y-18,z+a*32]],'#ca8044')
      face([[x+a*38,y-18,z-32],[x+a*38,y-18,z+32],[x+a*32,y-18,z+32],[x+a*32,y-18,z-32]],'#ca8044')
    }
    const c=state.chess
    if(!c)return
    for(let i=0;i<64;i++){
      const col=i%8,row=Math.floor(i/8),u=col*8-28,v=row*8-28
      sq=coord(i)
      const legal=selected&&c.moves.some(m=>m.startsWith(selected+sq))
      const highlight=selected===sq?'#ffad32':legal?'#43ffb6':null
      face(square(u,v,18,4),highlight||(c.last.includes(sq)?'#b9cb59':(row+col)%2?'#386654':'#ffdfaa'))
      const p=c.pieces[i]
      if(p==='.')continue
      if(!visible([x+u,y-24,z+v],9))continue
      const pawn=p.toLowerCase()==='p'
      if(!detailed){
        const color=p===p.toLowerCase()?'#233249':'#ffedcb'
        const base=square(u,v,18,2.4),top=square(u,v,pawn?24:28,1.6)
        for(let j=0;j<4;j++)face([base[j],base[(j+1)%4],top[(j+1)%4],top[j]],color)
        face(top,color)
        continue
      }
      const radius=pawn?2.77:3.38
      face(Array.from({length:12},(_,k)=>[x+u+radius*Math.cos(k*Math.PI/6),y-18.09,
        z+v+radius*Math.sin(k*Math.PI/6)]),(row+col)%2?'#203f38':'#b99061')
      drawPiece3D(p,x+u,y-18,z+v,eye,face,highlight)
    }
  }
  window.chessTable={draw,sync,enter,click,close,hint,capture(item){faces.push(item)},clear(){faces=[]},get playing(){return playing},get open(){return dialog.open}}
})()
