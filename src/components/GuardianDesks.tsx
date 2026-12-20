'use client'

import {useEffect,useState} from 'react'
import {getAuthToken,getCurrentEnterprise} from '@/lib/payload-client'

type Desk={jobs:{path:string;stage:string;date:string}[];issues:{area:string;priority:string;number:number}[]}
type Pick={topic:string;title:string;question:string;novelty:number;watch:string}
const flagship='https://www.spacesangels.com'
const research='https://uap.spacesangels.com/api/guardian/research'
async function open(url:string){
 try{const {Browser}=await import('@capacitor/browser');await Browser.open({url})}
 catch{window.open(url,'_blank','noopener,noreferrer')}
}
export function GuardianDesks({origin}:{origin:string}){
 const [desk,setDesk]=useState<Desk>()
 const [picks,setPicks]=useState<Pick[]>()
 const [status,setStatus]=useState('')
 const [show,setShow]=useState(false)
 const isHome=origin===flagship||origin==='https://spacesangels.com'
 const isUap=origin==='https://uap.spacesangels.com'
 useEffect(()=>{
  if(!isHome&&!isUap)return
  let token=getAuthToken(),controller:AbortController|undefined
  const reset=()=>{controller?.abort();setDesk(undefined);setPicks(undefined);setStatus('');setShow(false)}
  const here=()=>new URL(getCurrentEnterprise().baseUrl).origin===origin
  async function load(){
   reset()
   if(document.hidden||!here())return
   token=getAuthToken()
   const c=new AbortController()
   controller=c
   const live=()=>!c.signal.aborted&&!document.hidden&&here()&&token===getAuthToken()
   if(isHome&&token){
    void fetch(origin+'/api/guardian/bridge?format=mobile',{headers:{Authorization:'JWT '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:c.signal})
     .then(async res=>res.ok?await res.json():null)
     .then(data=>{if(live()&&Array.isArray(data?.jobs)&&Array.isArray(data?.issues))setDesk(data)})
     .catch(()=>{})
   }
   try{
    const response=await fetch(research+'?format=json',{credentials:'omit',cache:'no-store',signal:c.signal})
    if(!response.ok)throw Error()
    const data=await response.json()
    if(live()&&Array.isArray(data.picks))setPicks(data.picks.slice(0,3))
   }catch{if(live())setStatus('Live research unavailable')}
  }
  void load()
  const watch=setInterval(()=>{if(!here()){controller?.abort();setDesk(undefined)}else if(token!==getAuthToken())void load()},1000)
  document.addEventListener('visibilitychange',load)
  window.addEventListener('online',load)
  return ()=>{controller?.abort();clearInterval(watch);document.removeEventListener('visibilitychange',load);window.removeEventListener('online',load)}
 },[origin,isHome,isUap])
 if(!isHome&&!isUap)return null
 const button={display:'block',color:'#8ce7d7',background:'transparent',border:0,padding:'12px 0',textAlign:'left' as const,fontSize:15}
 return <div style={{borderTop:'1px solid #34455c',marginTop:6,fontSize:14,lineHeight:1.5}}>
  <button type="button" aria-expanded={show} style={button} onClick={()=>setShow(v=>!v)}>UAP research · {picks?picks.length+' leads':status||'Checking…'} {show?'−':'+'}</button>
  {show&&<>
   <small>Higher novelty means less overlap with the archive. Verify the source separately.</small>
   {picks?.map(p=><article key={p.watch} style={{marginTop:12}}>
    <strong>{p.topic} · {p.novelty}/100</strong><div>{p.title}</div><small>{p.question}</small>
    {/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}&t=\d+s$/.test(p.watch)&&<button type="button" style={button} onClick={()=>void open(p.watch)}>Play reference ↗</button>}
   </article>)}
   <button type="button" style={button} onClick={()=>void open(research)}>Open research desk ↗</button>
  </>}
  {desk&&<details><summary style={{padding:'12px 0'}}>Engineering · {desk.jobs.length} recent proposals</summary>
    <p>Lab results stay private. Review the diff and tests in your signed-in browser before applying a change.</p>
    {desk.jobs.length===0&&<p>No recent patch requests.</p>}
    {desk.jobs.map((j,i)=><p key={i} style={{overflowWrap:'anywhere'}}>{j.stage} · {j.date}<br/>{j.path}</p>)}
    <strong>Priority issues</strong>
    {desk.issues.length===0&&<p>No current priority list.</p>}
    {desk.issues.map(i=><div key={i.number}>#{i.number} · {i.priority} · {i.area}{Number.isSafeInteger(i.number)&&i.number>0&&<button type="button" style={button} onClick={()=>void open("https://github.com/The-Angel-OS/angels-os/issues/"+i.number)}>Inspect issue ↗</button>}</div>)}
    <button type="button" style={button} onClick={()=>void open(flagship+'/api/guardian/bridge#engineering')}>Review in browser ↗</button>
  </details>}
 </div>
}
