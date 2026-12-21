'use client'
import {useEffect,useRef,useState} from 'react'
import {getAuthToken,getCurrentEnterprise} from '@/lib/payload-client'

type Summary={checked:number;unresolved:number;losses:number}
export function MerchantCard({origin,open}:{origin:string;open:()=>void}){
 const [report,show]=useState<Summary|null>(null)
 const [step,set]=useState<'idle'|'checking'|'error'|'ready'>('idle')
 const pending=useRef<AbortController|null>(null)
 useEffect(()=>{
 const clear=()=>{pending.current?.abort();show(null);set('idle')}
 document.addEventListener('visibilitychange',clear)
 window.addEventListener('nimue:portal',clear)
 return ()=>{pending.current?.abort();document.removeEventListener('visibilitychange',clear);window.removeEventListener('nimue:portal',clear)}
 },[origin])
 async function check(){
 const token=getAuthToken()
 if(!token||origin!==new URL(getCurrentEnterprise().baseUrl).origin||!/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com$/.test(origin))return
 pending.current?.abort()
 const c=new AbortController()
 pending.current=c
 set('checking');show(null)
 try{
 const res=await fetch(origin+'/api/fulfillment-ops/pod/status?view=merchant-summary',{credentials:'omit',redirect:'error',cache:'no-store',signal:c.signal,headers:{Authorization:'JWT '+token}})
 if(!res.ok)throw Error()
 const {summary:s,version}=await res.json()
 if(c.signal.aborted||document.hidden||getAuthToken()!==token||origin!==new URL(getCurrentEnterprise().baseUrl).origin)return
 if(version!==1||![s?.checked,s?.losses,s?.unresolved].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=20)||s.losses>s.checked)throw Error()
 show(s);set('ready')
 }catch{if(!c.signal.aborted)set('error')}
 }
 const action={background:'none',border:0,color:'#93e1d7',padding:'12px 0',fontSize:14,textAlign:'left' as const}
 return <section style={{borderTop:'1px solid #34455c',marginTop:6}}>
 <button type="button" style={action} disabled={step==='checking'} onClick={check}>{step==='checking'?'Checking US delivery…':step==='ready'?'Refresh delivery check':'Can we cover US shipping?'}</button>
 <div role="status" style={{fontSize:14,lineHeight:1.5}}>
 {step==='error'?'Could not verify supplier rates. Review the connection.':report&&<>
 <strong>{report.checked===0?'No drafts with verified rates':report.losses?report.losses+' of '+report.checked+' drafts need a price review':'Each checked draft covers at least one rate'}</strong>
 <div>{report.losses?'Even the lowest rate uses up the difference on those items. ':''}{report.unresolved} unresolved · one item, before fees and returns.</div></>}
 </div>
 <button type="button" style={action} onClick={open}>Review prices on {new URL(origin).hostname} ↗</button>
 </section>
}
