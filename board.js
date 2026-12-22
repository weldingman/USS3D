const fs=require('node:fs')
const {randomUUID}=require('node:crypto')

const {nearBoard,noticeBoard}=require('./world')
// Shared monochrome drawing layer, bounded independently of the stroke count.
function paint(bits,points,erase){
  const radius=erase?10:1.6
  function dab(x,y){
    for(let j=Math.max(0,Math.ceil(y-radius));j<=Math.min(269,y+radius);j++)
      for(let i=Math.max(0,Math.ceil(x-radius));i<=Math.min(469,x+radius);i++){
        if((i-x)**2+(j-y)**2>radius**2)continue
        const n=j*470+i,mask=1<<(n%8)
        if(erase)bits[n>>3]&=~mask
        else bits[n>>3]|=mask
      }
  }
  let [a,b]=points[0]
  for(const [x,y] of points){
    const steps=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/radius))
    for(let i=1;i<=steps;i++)dab(a+(x-a)*i/steps,b+(y-b)*i/steps)
    a=x;b=y
  }
}
module.exports=function board(file,lookup,onChange=()=>{},onInk=()=>{},saveBoard,temporary=false){
  const ink={}
  for(const side of [-1,1]){
    try{ink[side]=fs.readFileSync(file+'.ink'+side)}
    catch(error){
      if(error.code!=='ENOENT')throw error
      ink[side]=Buffer.alloc(Math.ceil(470*270/8))
    }
    onInk(side,ink[side].toString('base64'))
  }
  const limits=new WeakMap()
  let posts=[]
  try{posts=JSON.parse(fs.readFileSync(file,'utf8'))}
  catch(error){if(error.code!=='ENOENT')throw error}
  // Older messages belong to the side facing the orchard.
  for(const post of posts){
    post.side??=-1
    post.id??=randomUUID()
  }
  let queue=Promise.resolve()
  async function commit(next,side,bits){
    const files=[]
    if(next)files.push([file,JSON.stringify(next)])
    if(bits)files.push([file+'.ink'+side,bits])
    if(saveBoard)await saveBoard(files)
    for(const [path,data] of files){
      try{
        fs.writeFileSync(path+'.tmp',data)
        fs.renameSync(path+'.tmp',path)
      }catch(error){
        if(!saveBoard)throw error
        console.error('Tahvli kohaliku koopia kirjutamine ebaõnnestus',error)
      }
    }
    if(next){posts=next;publish()}
    if(bits){ink[side]=bits;onInk(side,bits.toString('base64'))}
  }
  function publish(){
    onChange(posts)
  }
  publish()
  const recent=new Map()
  return async function handle(req,res){
    res.setHeader('Cache-Control','no-store')
    if(temporary)res.setHeader('X-Board-Storage','temporary')
    function reply(){
      res.setHeader('Content-Type','application/json; charset=utf-8')
      res.end(JSON.stringify(posts))
    }
    if(req.method==='GET')return reply()
    if(req.method!=='POST')return res.writeHead(405).end()
    if(req.headers['content-type']!=='application/json')return res.writeHead(415).end()
    const ip=req.socket.remoteAddress
    let body='',data
    try{
      req.setEncoding('utf8')
      for await(const chunk of req){
        body+=chunk
        if(body.length>32768)return res.writeHead(413).end()
      }
      data=JSON.parse(body)
    }catch{return res.writeHead(400).end()}
    const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():''
    // Each edit must use the last confirmed board, including concurrent erasures.
    queue=queue.then(async()=>{
      const player=lookup(data?.token)
      if(!nearBoard(player))return res.writeHead(403).end()
      const side=Math.sign(player.body.x[2]-noticeBoard[2])
      if(!side||data.side!==side)return res.writeHead(403).end()
      if(data.points!==undefined){
        const {points,erase,remove=[]}=data
        if(!Array.isArray(remove)||remove.length>50||(!erase&&remove.length)||
          !remove.every(id=>typeof id==='string'))return res.writeHead(400).end()
        if(typeof erase!=='boolean'||!Array.isArray(points)||!points.length||points.length>2048||
          !points.every(p=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&Number.isInteger(p[1])&&
            p[0]>=0&&p[0]<470&&p[1]>=0&&p[1]<270))return res.writeHead(400).end()
        const now=Date.now()
        const times=(limits.get(player)||[]).filter(t=>now-t<1000)
        if(times.length>=16)return res.writeHead(429).end()
        limits.set(player,[...times,now])
        const next=Buffer.from(ink[side])
        paint(next,points,erase)
        const keep=posts.filter(p=>p.side!==side||!remove.includes(p.id))
        await commit(keep.length===posts.length?null:keep,side,next)
        return res.writeHead(204).end()
      }
      const {u,v}=data
      if(![u,v].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return res.writeHead(400).end()
      const name=player.name,message=clean(data?.message)
      if(!message||message.length>240||name.length>16)return res.writeHead(400).end()
      const time=Date.now()
      for(const [key,last] of recent)if(time-last>=5000)recent.delete(key)
      if(recent.has(ip))return res.writeHead(429).end()
      const next=[{id:randomUUID(),name,message,time,side,u,v},...posts.slice(0,49)]
      await commit(next)
      recent.set(ip,time)
      reply()
    }).catch(error=>{
      console.error(error)
      res.writeHead(503).end()
    })
    return queue
  }
}
