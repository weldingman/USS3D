const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const persistence=require('./persistence')
const env={UPSTASH_REDIS_REST_URL:'https://example.invalid',UPSTASH_REDIS_REST_TOKEN:'test'}

function directory(t){
  const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/uss-cloud-')
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  return dir
}
function database(){
  const fields=new Map()
  return async(url,options)=>{
    assert.equal(url,env.UPSTASH_REDIS_REST_URL)
    assert.equal(options.headers.Authorization,'Bearer test')
    const [cmd,key,...pairs]=JSON.parse(options.body)
    assert.equal(key,'uss3d:save:v1')
    if(cmd==='HGETALL')return Response.json({result:[...fields].flat()})
    assert.equal(cmd,'HSET')
    for(let i=0;i<pairs.length;i+=2)fields.set(pairs[i],pairs[i+1])
    return Response.json({result:pairs.length/2})
  }
}
test('a fresh server restores player, board, ink on both sides and orchard data',async t=>{
  const request=database(),dir=directory(t),empty=directory(t)
  const first=persistence(dir,env,request)
  const name='.worms/'+require('node:crypto').randomUUID()+'.json'
  fs.mkdirSync(dir+'/.worms')
  fs.writeFileSync(dir+'/'+name,JSON.stringify({name:'Ülle',score:40}))
  await first.restore()
  const files=['.flights.json','messages.json','messages.json.ink1','messages.json.ink-1']
  for(const file of files){
    fs.writeFileSync(dir+'/'+file,file==='messages.json'?'[{"message":"Tere!"}]':Buffer.from([0,255,1]))
    first.changed(dir+'/'+file)
  }
  const world={apples:[{gone:['1,2,3']}],hedgehogs:[{x:1}],scraps:[]}
  await first.flush(world)
  assert.deepEqual(await persistence(empty,env,request).restore(),world)
  for(const file of [name,...files])assert.deepEqual(fs.readFileSync(empty+'/'+file),fs.readFileSync(dir+'/'+file))
})
test('failed reads do not overwrite storage and failed writes are retried',async t=>{
  const request=database(),dir=directory(t)
  let down=true
  const store=persistence(dir,env,(url,opts)=>down?new Response(null,{status:503}):request(url,opts))
  await assert.rejects(store.restore(),/503/)
  down=false
  await store.restore()
  down=true
  await assert.rejects(store.flush({v:1}),/503/)
  down=false
  await store.flush()
  assert.deepEqual(await persistence(directory(t),env,request).restore(),{v:1})
  assert.equal(persistence(dir,{}),null)
  assert.throws(()=>persistence(dir,{UPSTASH_REDIS_REST_URL:'https://example.invalid'}))
})

test('concurrent board posts survive immediate cold start without a periodic flush',async t=>{
  const request=database(),dir=directory(t),empty=directory(t)
  const store=persistence(dir,env,request)
  await store.restore()
  const player={name:'Uss',apple:-1,body:{ground:true,x:require('./world').noticeBoard.slice()}}
  player.body.x[2]-=40
  const handle=require('./board')(dir+'/messages.json',()=>player,undefined,undefined,store.saveBoard)
  async function send(message){
    const req=require('node:stream').Readable.from([JSON.stringify({message,side:-1,u:.2,v:.3})])
    Object.assign(req,{method:'POST',headers:{'content-type':'application/json'},socket:{remoteAddress:message}})
    const res={setHeader(){},end(data){this.data=JSON.parse(data)}}
    await handle(req,res)
    return res.data
  }
  await Promise.all([send('Tere'),send('Head ööd')])
  await persistence(empty,env,request).restore()
  const posts=JSON.parse(fs.readFileSync(empty+'/messages.json'))
  assert.deepEqual(posts.map(p=>p.message).sort(),['Head ööd','Tere'])
})
