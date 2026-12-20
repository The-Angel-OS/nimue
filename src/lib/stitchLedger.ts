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

export function localDay(at:number) {
  const d = new Date(at)
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}

export function dailyDraft(row:Stitch, day:string) {
  if (!row.archive || !/^[\w-]{11}$/.test(row.archive.id) || !/^\d{4}-\d\d-\d\d$/.test(day)) return ''
  const start = new Date(day+'T00:00:00')
  if (!Number.isFinite(start.getTime()) || localDay(start.getTime()) !== day) return ''
  const next = new Date(start)
  next.setDate(next.getDate()+1)
  const end = new Date(next.getTime()-1)
  return [
    'In this portal, use compile_photoblog to create a new draft titled Daily walk — '+day+'. Do not publish.',
    'Pair my '+row.clips.length+'-clip YouTube stitch https://www.youtube.com/watch?v='+row.archive.id+
    ' (stitchVideoId '+row.archive.id+') with my synced camera photos.',
    'Use startIso '+start.toISOString()+' and endIso '+end.toISOString()+' with maxPhotos 40.',
    'If the tool cannot match them, stop and tell me. Return the draft link.'
  ].join(' ')
}
