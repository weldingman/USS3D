const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const board=require('./board')

test('board validates, throttles and retains the latest 50 posts after restart',async t=>{
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const file=dir+'/messages.json'
  const player={name:'Uss 1',apple:-1,body:{ground:true,x:[0,290,0]}}
  const lookup=token=>token==='valid'?player:null
  let preview
  let handle=board(file,lookup,posts=>{preview=posts})
  async function request(message,ip='guest',token='valid',side=-1,u=.25,v=.75){
    const req=require('node:stream').Readable.from([JSON.stringify({message,token,side,u,v})])
    Object.assign(req,{method:message===undefined?'GET':'POST',headers:{'content-type':'application/json'},socket:{remoteAddress:ip}})
    const res={setHeader(){},writeHead(status){this.status=status;return this},end(body){this.body=body}}
    await handle(req,res)
    return res.status||JSON.parse(res.body)
  }
  assert.equal(await request('kaugel'),403)
  player.body.x=require('./world').noticeBoard.slice()
  player.body.x[2]-=40
  assert.equal(await request('vale külg','guest','valid',1),403)
  assert.equal(await request('võõras','guest','invalid'),403)
  player.falling=true
  assert.equal(await request('õhus'),403)
  player.falling=false
  assert.equal(await request('vigane','guest','valid',-1,1.1),400)
  assert.equal(await request('  '),400)
  assert.equal(await request('x'.repeat(241)),400)
  assert.equal((await request(' Tere! '))[0].message,'Tere!')
  assert.equal(await request('Veel'),429)
  for(let i=0;i<50;i++)await request(String(i),String(i))
  assert.deepEqual(preview.slice(0,2).map(p=>p.message),['49','48'])
  handle=board(file,lookup,posts=>{preview=posts})
  assert.deepEqual(preview.slice(0,2).map(p=>p.message),['49','48'])
  assert.deepEqual([preview[0].u,preview[0].v],[.25,.75])
  player.body.x[2]+=80
  assert.equal(await request('vale külg'),403)
  await request('tagumine','other','valid',1)
  assert.deepEqual(preview.slice(0,3).map(p=>p.side),[1,-1,-1])
  const posts=await request()
  assert.equal(posts[0].name,player.name)
  assert.equal(posts.length,50)
  assert.equal(posts[0].message,'tagumine')
})

test('ink is side-specific, partially erasable and persistent',async t=>{
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-ink-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const player={apple:-1,body:{ground:true,x:require('./world').noticeBoard.slice()}}
  player.body.x[2]-=40
  const layers={}
  const open=()=>board(dir+'/board.json',()=>player,()=>{},(side,bits)=>{layers[side]=Buffer.from(bits,'base64')})
  const handle=open()
  async function draw(points,erase=false,side=-1){
    const req=require('node:stream').Readable.from([JSON.stringify({side,points,erase})])
    Object.assign(req,{method:'POST',headers:{'content-type':'application/json'},socket:{}})
    const res={setHeader(){},writeHead(status){this.status=status;return this},end(){}}
    await handle(req,res)
    return res.status
  }
  function marked(x,side=-1){
    const n=470*90+x
    return !!(layers[side][n>>3]&(1<<(n%8)))
  }
  assert.equal(await draw([[470,90]]),400)
  assert.equal(await draw([[80,90]],false,1),403)
  assert.equal(await draw([[10,90],[150,90]]),204)
  assert.ok(marked(80)&&!marked(80,1))
  assert.equal(await draw([[80,75],[80,105]],true),204)
  open()
  assert.ok(marked(30)&&!marked(80)&&marked(130))
  player.body.x[2]-=150
  assert.equal(await draw([[30,90]],true),403)
  assert.ok(marked(30))
})

test('eraser removes only selected posts on the nearby side and persists the change',async t=>{
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-erase-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const file=dir+'/messages.json'
  fs.writeFileSync(file,JSON.stringify([{message:'old'},{message:'next',side:-1},{message:'back',side:1}]))
  const player={apple:-1,body:{ground:true,x:require('./world').noticeBoard.slice()}}
  let posts
  const open=()=>board(file,()=>player,list=>{posts=list})
  const handle=open()
  const remove=[posts[0].id,posts[2].id]
  async function erase(erase=true){
    const req=require('node:stream').Readable.from([JSON.stringify({side:-1,erase,points:[[42,50]],remove})])
    Object.assign(req,{method:'POST',headers:{'content-type':'application/json'},socket:{}})
    const res={setHeader(){},writeHead(status){this.status=status;return this},end(){}}
    await handle(req,res)
    return res.status
  }
  player.body.x[2]-=150
  assert.equal(await erase(),403)
  player.body.x[2]+=100
  assert.equal(await erase(false),400)
  assert.equal(posts.length,3)
  assert.equal(await erase(),204)
  assert.deepEqual(posts.map(p=>p.message),['next','back'])
  open()
  assert.deepEqual(posts.map(p=>p.message),['next','back'])
})
