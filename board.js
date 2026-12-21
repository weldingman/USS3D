const fs=require('node:fs')

const {nearBoard}=require('./world')
module.exports=function board(file,lookup,onChange=()=>{}){
  let posts=[]
  try{posts=JSON.parse(fs.readFileSync(file,'utf8'))}
  catch(error){if(error.code!=='ENOENT')throw error}
  onChange(posts.slice(0,2))
  const recent=new Map()
  return async function handle(req,res){
    res.setHeader('Cache-Control','no-store')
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
        if(body.length>2048)return res.writeHead(413).end()
      }
      data=JSON.parse(body)
    }catch{return res.writeHead(400).end()}
    const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():''
    const player=lookup(data?.token)
    if(!nearBoard(player))return res.writeHead(403).end()
    const name=player.name,message=clean(data?.message)
    if(!message||message.length>240||name.length>16)return res.writeHead(400).end()
    const time=Date.now()
    for(const [key,last] of recent)if(time-last>=5000)recent.delete(key)
    if(recent.has(ip))return res.writeHead(429).end()
    const next=[{name,message,time},...posts.slice(0,49)]
    try{
      fs.writeFileSync(file+'.tmp',JSON.stringify(next))
      fs.renameSync(file+'.tmp',file)
    }catch(error){
      console.error(error)
      return res.writeHead(503).end()
    }
    recent.set(ip,time)
    posts=next
    onChange(posts.slice(0,2))
    reply()
  }
}
