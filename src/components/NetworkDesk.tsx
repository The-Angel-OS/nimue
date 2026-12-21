'use client'
import {useEffect,useState} from 'react'
import {getAuthToken,getCurrentEnterprise} from '@/lib/payload-client'

type Story={host:string;portal:string;slug:string;title:string;day:string}
type Studio={designs:number;drafts:number;orders:number;provider:string;printifyMode?:string}
const hosts=['www','hauntedmoon','mlb','uap','clearwater-cruisin'].map(n=>n+'.spacesangels.com')
const action={background:'none',color:'#93e1d7',border:'none',padding:'12px 0',fontSize:14,textAlign:'left' as const}
async function browse(url:string){
  const {Browser}=await import('@capacitor/browser')
  await Browser.open({url}).catch(()=>window.open(url,'_blank','noopener,noreferrer'))
}
export function NetworkDesk({origin}:{origin:string}){
  const [shelf,setShelf]=useState<{origin:string;items:{title:string;slug:string;cents:number|null}[]}>()
  const [stories,setStories]=useState<Story[]>()
  const [desk,setDesk]=useState<Studio>()
  const [expanded,setExpanded]=useState(false)
  const [revision,setRevision]=useState(0)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const c=new AbortController()
    const token=getAuthToken()
    const current=()=>!c.signal.aborted&&!document.hidden&&origin===new URL(getCurrentEnterprise().baseUrl).origin&&token===getAuthToken()
    const clear=()=>{c.abort();setShelf(undefined);setDesk(undefined);setStories(undefined);setFailed(false)}
    const refresh=()=>{clear();if(!document.hidden)setRevision(n=>n+1)}
    const check=setInterval(()=>{if(!c.signal.aborted&&!current())refresh()},1500)
    if(current()){
      const options={cache:'no-store' as const,credentials:'omit' as const,redirect:'error' as const,signal:c.signal}
      if(/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com$/.test(origin)){
        void fetch(origin+'/api/guardian/pulse?view=shop',options)
          .then(r=>r.ok?r.json():null).then(data=>{
            if(current()&&Array.isArray(data?.products))setShelf({origin,items:data.products.slice(0,4)})
          }).catch(()=>{})
      }
      if(token&&/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com$/.test(origin)){
        void fetch(origin+'/api/fulfillment-ops/pod/status?view=studio',{...options,headers:{Authorization:'JWT '+token}})
          .then(r=>r.ok?r.json():null).then(data=>{if(current()&&data?.studio)setDesk(data.studio)}).catch(()=>{})
      }
      if(expanded)void fetch(origin+'/api/guardian/pulse?view=network',options).then(r=>{if(!r.ok)throw Error();return r.json()})
        .then(data=>{
          if(!Array.isArray(data.stories))throw Error()
          if(current())setStories(data.stories.filter((s:Story)=>hosts.includes(s.host)&&'https://'+s.host!==origin&&typeof s.slug==='string'&&/^[a-z0-9-]+$/i.test(s.slug)).slice(0,4))
        }).catch(()=>{if(current())setFailed(true)})
    }
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('nimue:portal',clear)
    return ()=>{clearInterval(check);c.abort();document.removeEventListener('visibilitychange',refresh);window.removeEventListener('nimue:portal',clear)}
  },[origin,revision,expanded])
  return <div style={{borderTop:'1px solid #34455c',marginTop:6}}>
    <div style={{display:'flex',gap:18,flexWrap:'wrap'}}>
      <button type="button" style={action} onClick={()=>void browse(origin+'/community')}>Public Community ↗</button>
      <button type="button" style={action} onClick={()=>void browse(origin+'/learn')}>Learn ↗</button>
    </div>
    {desk&&<div style={{background:'#192e40',borderRadius:10,padding:14,marginTop:12}}>
      <strong>Creator desk</strong>
      <div style={{fontSize:13,marginTop:5}}>{desk.provider} · {desk.designs} live · {desk.drafts} drafts · {desk.orders} orders{desk.printifyMode && <div>Printify · {desk.printifyMode}</div>}</div>
      <button style={action} onClick={()=>void browse(origin+'/dashboard/products')}>Review catalog ↗</button>
      {desk.printifyMode&&<div style={{borderTop:'1px solid #34455c',marginTop:6}}>
        <button type="button" style={action} onClick={()=>void browse(origin+'/dashboard/products#supplier-check')}>Check Printify costs &amp; pricing ↗</button>
        <div style={{fontSize:13,color:'#abbed4'}}>Private review opens on {new URL(origin).hostname}. No order is placed.</div>
      </div>}
      <button style={action} onClick={()=>void browse(origin+'/dashboard/admin/site-log')}>Site Log &amp; journeys ↗</button>
    </div>}
    <button type="button" style={action} onClick={()=>void browse(origin+'/shop')}>Shop · {new URL(origin).hostname} ↗</button>
    {shelf?.origin===origin&&!shelf.items.length&&<div style={{fontSize:13,color:'#abbed4'}}>No featured products here yet. Check the portal for updates.</div>}
    {shelf?.origin===origin&&shelf.items.map(p=><button key={p.slug} style={{...action,display:'block',width:'100%',borderTop:'1px solid #34455c'}} onClick={()=>void browse(origin+'/products/'+encodeURIComponent(p.slug))}>
      {p.title} · {p.cents?'US$'+(p.cents/100).toFixed(2):'View options'} ↗
    </button>)}
    <button type="button" style={{...action,width:'100%',display:'flex',justifyContent:'space-between'}} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>Across the portals <span>{expanded?'−':'+'}</span></button>
    {expanded&&<>
      {failed?<button style={action} onClick={()=>{setFailed(false);setRevision(n=>n+1)}}>Couldn’t load stories. Retry</button>:!stories?<small>Looking for updates…</small>:!stories.length?<small>No other stories yet.</small>:stories.map(s=>
        <button key={s.host} style={{...action,display:'block',width:'100%',borderTop:'1px solid #34455c'}} onClick={()=>void browse('https://'+s.host+'/posts/'+encodeURIComponent(s.slug))}>
          <small>{s.portal} · {s.day}</small><div style={{color:'#f2f6fb',marginTop:4}}>{s.title} ↗</div>
        </button>)}
      <small>Stories open in the browser. Your active portal stays selected.</small>
    </>}
  </div>
}
