const fs=require('node:fs')
const {gates}=require('./bee-course')
const {randomUUID}=require('node:crypto')

function identity(req){
  return /(?:^|;\s*)uss3d=([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:;|$)/.exec(req.headers.cookie||'')?.[1]
}

function identify(req,res){
  const key=identity(req)||randomUUID()
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Set-Cookie','uss3d='+key+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict')
}

// Only stable orchard coordinates survive a changing crop or a server restart.
function snapshot(p){
  const {name,tree,score,length,id}=p
  const stable=p.apple<0&&!p.flight&&!p.falling&&p.body?.peel===undefined
  const saved={name,tree,score,length,id,crowned:p.crowned,ruby:p.ruby,sapphire:p.sapphire,emerald:p.emerald,diamond:p.diamond,node:stable?p.node:0,body:stable?p.body:null}
  // Flight resumes at the same gate. Keep the original clock, never stale controls.
  if(p.courseBest)saved.courseBest=p.courseBest
  if(stable&&p.bee&&p.body?.ground){
    saved.bee=true
    if(p.beeTime&&!p.flower&&!p.comb){
      saved.beeTime=p.beeTime
      saved.airVelocity=p.airVelocity
    }
    saved.nectar=p.nectar
    if(p.look)saved.look=p.look.slice()
    if(p.course)saved.course={index:p.course.index,start:p.course.start}
  }
  if(stable&&!p.trailing&&p.tailSpace==='orchard'&&!p.path.length){
    saved.links=p.links
    saved.tailHead=p.tailHead
    saved.tailSpace='orchard'
  }
  return saved
}

function storage(dir,changed=()=>{}){
  const active=new Map()
  function save(slot){
    const data=JSON.stringify(snapshot(slot.player))
    if(data===slot.last)return
    try{
      fs.mkdirSync(dir,{recursive:true})
      fs.writeFileSync(slot.file+'.tmp',data)
      fs.renameSync(slot.file+'.tmp',slot.file)
      changed(slot.file)
      slot.last=data
    }catch(error){console.error('Ussi salvestamine ebaõnnestus',error.code)}
  }
  function join(req,ws,players,leave){
    const key=identity(req)
    const previous=active.get(key)
    const file=key&&dir+'/'+key+'.json'
    let saved
    if(previous)saved=snapshot(previous.player)
    else if(file){
      try{saved=JSON.parse(fs.readFileSync(file,'utf8'))}
      catch(error){if(error.code!=='ENOENT')console.error('Ussi laadimine ebaõnnestus',error.code)}
    }
    const id=previous||saved&&!players.has(saved.id)?saved.id:
      Array.from({length:8},(_,i)=>i).find(i=>!players.has(i))
    if(id===undefined)return
    const player={id,name:'Uss '+(id+1),node:0,score:0,last:0}
    leave(player)
    if(saved)Object.assign(player,saved,{id,safeUntil:Date.now()+2000})
    const run=player.course
    if(run&&(!player.bee||!Number.isInteger(run.index)||!gates[run.index]||
      !Number.isSafeInteger(run.start)||run.start>Date.now()))delete player.course
    const slot={player,ws,file}
    if(key)active.set(key,slot)
    players.set(id,player)
    if(previous)previous.ws.close(4001)
    ws.on('close',()=>{
      if(players.get(id)!==player)return
      players.delete(id)
      if(key){
        save(slot)
        active.delete(key)
      }
    })
    return player
  }
  return {join,flush(){for(const slot of active.values())save(slot)}}
}
module.exports={identify,identity,storage}
