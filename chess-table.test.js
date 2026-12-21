const test=require('node:test')
const assert=require('node:assert/strict')
const {chessBoard,nearChess,hedge}=require('./world')
const table=require('./chess-table')
function setup(){
  const game=table(),players=new Map()
  for(let id=0;id<3;id++){
    const [x,y,z]=chessBoard
    players.set(id,{id,apple:-1,body:{ground:true,x:[x,y,z+(id===0?60:-60)]}})
  }
  return {players,act:(id,a)=>game.command(players.get(id),a,100),read:(time=100)=>game.tick(players,time)}
}
test('chess validates seating, moves, spectators and checkmate',()=>{
  const {act,read}=setup()
  act(0,'join');act(0,'e2e4')
  assert.equal(read().last,'')
  act(1,'join');act(2,'join')
  act(2,'e2e4');act(1,'e2e4');act(0,'e2e5')
  assert.equal(read().last,'')
  act(0,'f2f3');act(1,'e7e5');act(0,'g2g4');act(1,'d8h4')
  assert.match(read().result,/Matt/)
  assert.equal(read().moves.length,0)
  act(2,'reset')
  assert.ok(read().result)
  act(1,'reset')
  assert.equal(read().moves.length,20)
})
test('chess computer replies and a departed player frees the table',()=>{
  const {act,read,players}=setup()
  act(0,'solo');act(0,'e2e4')
  const after=read()
  assert.equal(after.turn,'b')
  assert.ok(after.moves.includes(read(700).last))
  assert.equal(read().turn,'w')
  players.delete(0)
  assert.equal(read().white,undefined)
})
test('chess hedge shelters the worm and only nearby grounded players can play',()=>{
  const {act,read,players}=setup()
  const p=players.get(0)
  p.flight={}
  act(0,'solo')
  assert.equal(read().white,undefined)
  delete p.flight
  p.body.x[2]+=100
  act(0,'join')
  assert.equal(read().white,undefined)
  p.body.x[2]-=100
  assert.ok(nearChess(p))
  const server=require('./server')
  server.players.set(0,p)
  const h=server.hedgehogs[0]
  Object.assign(h,{x:chessBoard[0],z:chessBoard[2]+91,angle:-Math.PI/2})
  server.hunt(100)
  assert.equal(h.target,null)
  assert.ok(Math.hypot(h.x-chessBoard[0],h.z-chessBoard[2])>hedge.radius+hedge.halfWidth)
  server.players.clear()
})
