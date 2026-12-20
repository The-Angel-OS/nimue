import type { ComposeResult, PickedVideoClip } from './videoComposer'
export type Stitch = {
  output: ComposeResult
  at: number
  clips: Pick<PickedVideoClip,'uri'|'name'|'localStamp'|'durationMs'>[]
  archive?: {id:string;title:string;author:string;verifiedAt:number}
  trashedAt?: number
}
export function youtubeId(value:string) {
  try {
    const url=new URL(value.trim())
    if (url.protocol!=='https:' || url.username || url.password || url.port) return
    const id=url.hostname==='youtu.be' ? url.pathname.slice(1)
      : ['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname) ?
        url.pathname==='/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)$/)?.[1] : null
    return id && /^[A-Za-z0-9_-]{11}$/.test(id)?id:undefined
  } catch {return}
}
export function cleanupList(row:Stitch,all:Stitch[]) {
  if(!row.archive || row.trashedAt || !row.clips.length) return []
  const allowed=new Map<string,{uri:string;localStamp:string}>()
  for(const c of row.clips){
    if(!c.localStamp || c.uri===row.output.contentUri || all.some(other=>other.output.contentUri===c.uri || c.localStamp?.startsWith(other.output.contentUri+'|') ||
      (!other.archive && other.clips.some(k=>k.localStamp===c.localStamp)))) return []
    allowed.set(c.localStamp,{uri:c.uri,localStamp:c.localStamp})
  }
  return [...allowed.values()]
}
const key='nimue.stitches.v1'
export function historyRows():Stitch[]{
  const data=JSON.parse(localStorage.getItem(key)||'[]')
  if(!Array.isArray(data))throw Error('Unable to read saved stitches.')
  return data
}
export function saveRow(row:Stitch):Stitch[]{
  const rows=historyRows().filter(s=>s.output.contentUri!==row.output.contentUri)
  if(row.archive && rows.some(s=>s.archive?.id===row.archive?.id)) throw Error('This upload already belongs to another stitch.')
  rows.push(row)
  rows.sort((a,b)=>b.at-a.at)
  localStorage.setItem(key,JSON.stringify(rows))
  return rows
}
export function recordStitch(output:ComposeResult,inputs:PickedVideoClip[]){
  return saveRow({output,at:Date.now(),clips:inputs.map(({uri,name,durationMs,localStamp})=>({uri,name,durationMs,localStamp}))})
}
