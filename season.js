// Only time spent with at least one player advances the thaw.
module.exports=function seasonClock(){
  const delay=30000,duration=120000,resetAfter=300000
  let elapsed=0,activeSince=null,emptySince=null
  return function update(occupied,now){
    if(activeSince!==null){
      elapsed=Math.min(delay+duration,elapsed+Math.max(0,now-activeSince))
      if(!occupied)emptySince=now
    }else if(emptySince!==null&&now-emptySince>=resetAfter)elapsed=0
    activeSince=occupied?now:null
    if(occupied)emptySince=null
    return Math.max(0,elapsed-delay)/duration
  }
}
