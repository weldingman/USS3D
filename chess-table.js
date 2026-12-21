const {Chess}=require('chess.js')
const {createHash,randomUUID}=require('node:crypto')
const {nearChess}=require('./world')

function table(save=()=>{}){
  const keys=new WeakMap(),viewers=new WeakSet()
  const parked=[],online=new Map()
  function bind(p,key){
    keys.set(p,createHash('sha256').update(key||randomUUID()).digest('hex'))
  }
  function owner(p){
    if(!keys.has(p))bind(p)
    return keys.get(p)
  }
  let history=[]
  function record(){
    return {white,black,bot,result,history}
  }
  function persist(){
    save({current:record(),parked})
  }
  function load(match){
    reset()
    ;({white,black,bot,result,history}=match)
    for(const move of history)game.move(move)
    update(history.at(-1)||'')
    if(bot&&!result&&game.turn()==='b')replyAt=1
  }
  function restore(data){
    if(!data)return
    parked.push(...data.parked)
    load(data.current)
  }
  let game=new Chess(),white=null,black=null,bot=false,result='',replyAt=0,position
  function update(last=''){
    if(game.isCheckmate())result=game.turn()==='w'?'Matt · must võitis':'Matt · valge võitis'
    else if(game.isDraw())result=game.isStalemate()?'Patt · viik':'Viik'
    position={
      pieces:game.board().flat().map(p=>!p?'.':p.color==='w'?p.type.toUpperCase():p.type).join(''),
      turn:game.turn(),check:game.isCheck(),last,result,
      moves:result?[]:game.moves({verbose:true}).map(m=>m.lan)
    }
  }
  update()
  function reset(){
    game=new Chess()
    history=[]
    white=black=null
    bot=false
    result=''
    replyAt=0
    update()
  }
  function play(move,now){
    game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]})
    history.push(move)
    update(move)
    persist()
    replyAt=bot&&!result&&game.turn()==='b'?now+550:0
  }
  function present(seat){
    const p=online.get(seat?.key)
    return !!p&&viewers.has(p)&&nearChess(p)
  }
  function occupied(){
    return present(white)||present(black)
  }
  function seatFor(p){
    const key=owner(p)
    return white?.key===key?white:black?.key===key?black:null
  }
  function sit(p){
    viewers.add(p)
    online.set(owner(p),p)
    return {key:owner(p),name:p.name}
  }
  function park(){
    if(white&&history.length&&!result)parked.push(record())
    reset()
  }
  function command(player,action,now=Date.now()){
    if(action==='leave'){viewers.delete(player);return}
    if(!nearChess(player))return
    const seat=seatFor(player)
    if(action==='open'){
      online.set(owner(player),player)
      viewers.add(player)
      return
    }
    const index=parked.findIndex(m=>m.white.key===owner(player)||m.black?.key===owner(player))
    if(action==='resume'&&index>=0&&!occupied()){
      const [match]=parked.splice(index,1)
      park()
      load(match)
      command(player,'open',now)
      persist()
      return
    }
    if(action==='leaveGame'&&seat&&!black&&!bot){reset();persist();return}
    if(action==='resign'&&seat&&!result&&(bot||black)){
      result=seat===white?'Valge alistus · must võitis':'Must alistus · valge võitis'
      replyAt=0
      update(position.last)
      persist()
      return
    }
    if(action==='reset'&&result&&seat){reset();persist();return}
    if((action==='solo'||action==='join')&&!seat&&index<0){
      if(white&&present(white)&&!bot&&!black&&action==='join'){
        black=sit(player)
      }else if(!occupied()){
        park()
        white=sit(player)
        bot=action==='solo'
      }else return
      persist()
      return
    }
    if(result||(!bot&&!black)||!seat||!present(seat)||seat!==(game.turn()==='w'?white:black))return
    if(position.moves.includes(action))play(action,now)
  }
  function tick(players,now){
    online.clear()
    for(const p of players.values()){
      online.set(owner(p),p)
      if(!nearChess(p))viewers.delete(p)
    }
    // A human turn only needs its owner. The computer waits for its opponent.
    const active=bot||game.turn()==='w'?white:black
    const paused=!!active&&!result&&!present(active)
    if(!paused&&replyAt&&now>=replyAt){
      const value={p:1,n:3,b:3,r:5,q:9,k:0}
      const choices=game.moves({verbose:true}).map(m=>{
        const score=(m.san.endsWith('#')?100:0)+(value[m.captured]||0)+(value[m.promotion]||0)+
          (m.san.includes('+') ? 0.7 : 0)+(/[de][45]/.test(m.to) ? 0.45 : 0)+Math.random()
        return {move:m.lan,score}
      })
      play(choices.sort((a,b)=>b.score-a.score)[0].move,now)
    }
    const id=seat=>seat?online.get(seat.key)?.id??-1:undefined
    const resume=[]
    for(const p of players.values())if(parked.some(m=>m.white.key===owner(p)||m.black?.key===owner(p)))resume.push(p.id)
    return {...position,white:id(white),black:id(black),whiteName:white?.name,blackName:black?.name,
      paused,available:!occupied(),resume,bot}
  }
  return {command,tick,bind,restore}
}
module.exports=table
