const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const board=require('./board')

test('board validates, throttles and retains the latest 50 posts after restart',async t=>{
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const file=dir+'/messages.json'
  let handle=board(file)
  async function request(message,ip='guest'){
    const req=require('node:stream').Readable.from([JSON.stringify({message})])
    Object.assign(req,{method:message===undefined?'GET':'POST',headers:{'content-type':'application/json'},socket:{remoteAddress:ip}})
    const res={setHeader(){},writeHead(status){this.status=status;return this},end(body){this.body=body}}
    await handle(req,res)
    return res.status||JSON.parse(res.body)
  }
  assert.equal(await request('  '),400)
  assert.equal(await request('x'.repeat(241)),400)
  assert.equal((await request(' Tere! '))[0].message,'Tere!')
  assert.equal(await request('Veel'),429)
  for(let i=0;i<50;i++)await request(String(i),String(i))
  handle=board(file)
  const posts=await request()
  assert.equal(posts.length,50)
  assert.equal(posts[0].message,'49')
})
