const fs=require('node:fs')
const path=require('node:path')

const key='uss3d:save:v1'
const allowed=/^(?:\.flights\.json|\.chess\.json|messages\.json(?:\.ink-?1)?|\.worms\/[0-9a-f-]{36}\.json)$/

function persistence(dir,env=process.env,request=fetch){
  const url=env.UPSTASH_REDIS_REST_URL,token=env.UPSTASH_REDIS_REST_TOKEN
  if(!url&&!token)return null
  if(!url||!token||new URL(url).protocol!=='https:')throw Error('Kontrolli Upstash REST URL-i ja tokenit')
  const pending=new Map()
  let writing
  async function command(args){
    const res=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(args)})
    if(!res.ok)throw Error('Upstash HTTP '+res.status)
    const result=await res.json()
    if(result.error||result.result==null)throw Error('Upstashi käsk ebaõnnestus')
    return result.result
  }
  function changed(file){
    const name=path.relative(dir,file)
    if(!allowed.test(name))throw Error('Tundmatu salvestusfail')
    pending.set(name,fs.readFileSync(file).toString('base64'))
  }
  async function restore(){
    const data=await command(['HGETALL',key])
    if(!Array.isArray(data)||data.length%2)throw Error('Vigane salvestus')
    const records=new Map()
    for(let i=0;i<data.length;i+=2)records.set(data[i],data[i+1])
    for(const [name,value] of records){
      if(!allowed.test(name))continue
      const file=path.join(dir,name)
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file+'.tmp',Buffer.from(value,'base64'))
      fs.renameSync(file+'.tmp',file)
    }
    // Seed a new database from existing local saves, never overwrite remote ones.
    if(!records.size){
      const files=['.flights.json','.chess.json','messages.json','messages.json.ink1','messages.json.ink-1']
      if(fs.existsSync(dir+'/.worms'))for(const name of fs.readdirSync(dir+'/.worms'))files.push('.worms/'+name)
      for(const name of files)if(allowed.test(name)&&fs.existsSync(dir+'/'+name))changed(dir+'/'+name)
      await flush()
    }
    return records.has('world')?JSON.parse(records.get('world')):null
  }
  async function drain(){
    while(pending.size){
      const entries=[...pending].slice(0,40)
      await command(['HSET',key,...entries.flat()])
      for(const [name,value] of entries)if(pending.get(name)===value)pending.delete(name)
    }
  }
  function flush(world){
    if(world)pending.set('world',JSON.stringify(world))
    if(!writing)writing=drain().finally(()=>{writing=null})
    return writing
  }
  async function saveBoard(files){
    const pairs=[]
    for(const [file,data] of files){
      const name=path.relative(dir,file)
      if(!allowed.test(name)||!name.startsWith('messages.json'))throw Error('Tundmatu tahvlifail')
      pairs.push(name,Buffer.from(data).toString('base64'))
    }
    await command(['HSET',key,...pairs])
  }
  return {restore,changed,flush,saveBoard}
}
module.exports=persistence
