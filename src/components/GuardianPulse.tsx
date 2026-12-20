'use client'

import {NetworkDesk} from './NetworkDesk'
import {GuardianDesks} from './GuardianDesks'
import {useEffect,useState} from 'react'
import {getCurrentEnterprise,payloadFetch} from '@/lib/payload-client'

type Signal={portal:string;checked:string;latest:{title:string;slug:string;day:string}|null;lead:{motif:string;day:string}|null}
type View={origin:string;name:string;data?:Signal|null;cached?:boolean;error?:boolean}

export function GuardianPulse(){
 const [view,setView]=useState<View>()
 useEffect(()=>{
   let active=true,seq=0,origin=''
   async function refresh(){
     if(document.hidden)return
     const site=getCurrentEnterprise()
     const url=new URL(site.baseUrl)
     const ticket=++seq
     origin=url.origin
     if(url.protocol!=='https:'||!/(^|\.)spacesangels\.com$/.test(url.hostname)){
       setView(undefined)
       return
     }
     const base={origin:url.origin,name:site.name}
     setView(prev=>prev?.origin===base.origin?prev:base)
     try{
       const result=await payloadFetch<Signal>('/api/guardian/pulse')
       if(!active||seq!==ticket||getCurrentEnterprise().baseUrl!==site.baseUrl)return
       setView({...base,data:result.data,cached:result.source==='cache',error:!result.data})
     }catch{if(active&&seq===ticket)setView({...base,error:true})}
   }
   void refresh()
   const check=setInterval(()=>{if(!document.hidden&&new URL(getCurrentEnterprise().baseUrl).origin!==origin)void refresh()},2500)
   const timer=setInterval(refresh,300000)
   document.addEventListener('visibilitychange',refresh)
   const switchPortal=()=>{setView(undefined);void refresh()}
   window.addEventListener('nimue:portal',switchPortal)
   window.addEventListener('online',refresh)
   return ()=>{window.removeEventListener('nimue:portal',switchPortal);active=false;clearInterval(timer);clearInterval(check);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh)}
 },[])
 if(!view)return null
 const {data,origin}=view
 const color=origin.includes('hauntedmoon.')?'#d7b5ff':origin.includes('mlb.')?'#f5b269':origin.includes('uap.')?'#7be2c8':'#99ccff'
 async function open(path:string){
   const url=origin+path
   try{const {Browser}=await import('@capacitor/browser');await Browser.open({url})}
   catch{window.open(url,'_blank','noopener,noreferrer')}
 }
 const button={display:'block',color:'inherit',textAlign:'left' as const,background:'none',fontSize:14,border:0,padding:'9px 0',lineHeight:1.4}
 return <section aria-label="Guardian briefing" style={{width:'min(100%,32rem)',textAlign:'left',borderLeft:'5px solid '+color,borderRadius:12,padding:'10px 14px',background:'#10192a',color:'#e4edf7'}}>
   <strong style={{color}}>{data?.portal||view.name} · {new Date().getHours()<12?'Morning briefing':'Guardian briefing'}</strong>
   <div style={{fontSize:12,opacity:.8}}>{data?(view.cached?'Saved copy':'Checked')+' · '+new Date(data.checked).toLocaleString():view.error?'Activity unavailable':'Checking this portal…'}</div>
   {data?.latest&&<button style={button} onClick={()=>void open('/posts/'+encodeURIComponent(data.latest!.slug))}>{data.latest.day} · {data.latest.title} ↗</button>}
   {data?.lead&&<button style={{...button,color}} onClick={()=>void open('/api/guardian/field-notes')}>Field notes · {data.lead.motif} · {data.lead.day} ↗</button>}
   <button style={button} onClick={()=>void open('/api/guardian/quests')}>Open Guardian quests ↗</button>
   <NetworkDesk key={'network:'+origin} origin={origin}/>
   <GuardianDesks key={origin} origin={origin}/>
 </section>
}
