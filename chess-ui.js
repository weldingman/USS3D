;(()=>{
  const dialog=el('chess'),grid=el('squares'),status=el('chessStatus'),actions=el('chessActions')
  const glyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'}
  const names={k:'kuningas',q:'lipp',r:'vanker',b:'oda',n:'ratsu',p:'ettur'}
  const coord=i=>'abcdefgh'[i%8]+(8-Math.floor(i/8))
  let selected='',promotion=[],previous='',faces=[]
  function button(label,fn){
    const b=document.createElement('button')
    b.textContent=label
    b.onclick=fn
    return b
  }
  function choose(square){
    const c=state.chess
    if(c.paused)return
    if((c.turn==='w'?c.white:c.black)!==id||!c.bot&&c.black==null||c.result)return
    const moves=c.moves.filter(m=>m.slice(0,4)===selected+square)
    if(moves.length===1){send('chess:'+moves[0]);selected='';promotion=[]}
    else if(moves.length>1)promotion=moves
    else{selected=c.moves.some(m=>m.startsWith(square))&&selected!==square?square:'';promotion=[]}
    render()
  }
  function render(){
    const c=state.chess
    const black=c.black===id,seated=black||c.white===id
    const player=(n,name)=>state.players.find(p=>p.id===n)?.name||name||'…'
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
    if(!dialog.open)return
    if(!World.nearChess(me)||!state.chess){dialog.close();return}
    const key=JSON.stringify([state.chess,state.players.map(p=>[p.id,p.name])])
    if(previous!==key){previous=key;selected='';promotion=[];render()}
  }
  function enter(){
    if(dialog.open||!World.nearChess(me)||!state.chess)return
    stopWalking()
    if(freeMouse){freeMouse=false;mouseMode()}
    previous=''
    send('chess:open')
    dialog.showModal()
    sync()
  }
  dialog.onclose=()=>{
    send('chess:leave')
  }
  el('chessClose').onclick=()=>dialog.close()
  function click(e){
    if(!World.nearChess(me))return false
    const rect=arena.getBoundingClientRect(),locked=document.pointerLockElement===arena
    if(!faces.some(poly=>hitBoard(poly,locked?0:e.clientX-rect.left-width/2,locked?0:e.clientY-rect.top-height/2)))return false
    enter()
    return true
  }
  function draw(origin,surface,camera,screen,near,visible){
    const [x,y,z]=delta3(World.chessBoard,origin)
    if(!visible([x,y-18,z],65)||camera([x,y,z])[2]>550)return
    function face(poly,color){
      surface(poly,color)
      if(!World.nearChess(me))return
      const points=poly.map(camera)
      if(points.every(p=>p[2]>near))faces.push(points.map(screen))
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
      face(square(u,v,18,4),c.last.includes(coord(i))?'#b9cb59':(row+col)%2?'#386654':'#ffdfaa')
      const p=c.pieces[i],type=p.toLowerCase()
      if(p==='.')continue
      const shades=p===type?['#172137','#364463','#596380']:['#c19767','#f6dfad','#fff9de']
      const h={p:6,n:9,b:10,r:8,q:11,k:13}[type]
      let base=square(u,v,18,2.8)
      for(const [height,r] of [[1.5,2.6],[h*.62,1.15],[h*.79,type==='r'?2.9:2.1],[h,type==='b' ? 0.3 : type==='n'?1.6:2]]){
        const top=square(u+(type==='n'&&height===h?1.5:0),v,18+height,r)
        for(let j=0;j<4;j++){
          const k=(j+1)%4
          face([base[j],base[k],top[k],top[j]],shades[j%2])
        }
        base=top
      }
      face(base,shades[2])
    }
  }
  window.chessTable={draw,sync,enter,click,clear(){faces=[]},close(){if(dialog.open)dialog.close()},get open(){return dialog.open}}
})()
