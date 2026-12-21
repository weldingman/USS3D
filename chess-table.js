const {Chess}=require('chess.js')
const {nearChess}=require('./world')

function table(){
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
    white=black=null
    bot=false
    result=''
    replyAt=0
    update()
  }
  function play(move,now){
    game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]})
    update(move)
    replyAt=bot&&!result&&game.turn()==='b'?now+550:0
  }
  function command(player,action,now=Date.now()){
    if(!nearChess(player))return
    const seated=player===white||player===black
    if(action==='leave'&&seated){reset();return}
    if(action==='resign'&&seated&&!result&&(bot||black)){
      result=player===white?'Valge alistus · must võitis':'Must alistus · valge võitis'
      replyAt=0
      update(position.last)
      return
    }
    if(action==='reset'&&result&&seated){reset();return}
    if(!white&&(action==='solo'||action==='join')){
      white=player
      bot=action==='solo'
      return
    }
    if(action==='join'&&white&&!seated&&!bot&&!black){black=player;return}
    if(result||(!black&&!bot)||!seated||player!==(game.turn()==='w'?white:black))return
    if(position.moves.includes(action))play(action,now)
  }
  function tick(players,now){
    for(const p of [white,black])if(p&&(players.get(p.id)!==p||!nearChess(p))){reset();break}
    if(replyAt&&now>=replyAt){
      const value={p:1,n:3,b:3,r:5,q:9,k:0}
      const choices=game.moves({verbose:true}).map(m=>{
        const score=(m.san.endsWith('#')?100:0)+(value[m.captured]||0)+(value[m.promotion]||0)+
          (m.san.includes('+') ? 0.7 : 0)+(/[de][45]/.test(m.to) ? 0.45 : 0)+Math.random()
        return {move:m.lan,score}
      })
      play(choices.sort((a,b)=>b.score-a.score)[0].move,now)
    }
    return {...position,white:white?.id,black:black?.id,bot}
  }
  return {command,tick}
}
module.exports=table
