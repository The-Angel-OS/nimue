'use client'
import {useState,useEffect} from 'react'
import {getCurrentEnterprise} from '@/lib/payload-client'

export function portalDestination(origin:string,slug?:string){
 if(!/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com$/.test(origin))return null
 if(slug===undefined)return origin+'/shop'
 return /^[a-z0-9][a-z0-9-]{0,199}$/i.test(slug)?origin+'/posts/'+slug:null
}
export function PortalStore(){
 const [origin,set]=useState('')
 useEffect(()=>{
 const refresh=()=>{try{set(new URL(getCurrentEnterprise().baseUrl).origin)}catch{set('')}}
 refresh()
 window.addEventListener('nimue:portal',refresh)
 return ()=>window.removeEventListener('nimue:portal',refresh)
 },[])
 return origin?<StoryShop key={origin} origin={origin}/>:null
}
export function StoryShop({origin,slug}:{origin:string;slug?:string}){
 const [note,update]=useState('')
 const [valid,set]=useState(true)
 useEffect(()=>{
 const changed=()=>set(false)
 window.addEventListener('nimue:portal',changed)
 return ()=>window.removeEventListener('nimue:portal',changed)
 },[])
 const story=slug?portalDestination(origin,slug):null,shop=portalDestination(origin)
 if(!valid||!shop)return null
 async function open(url:string){
 if(new URL(getCurrentEnterprise().baseUrl).origin!==origin){set(false);return}
 update('Close the browser to return to Nimue.')
 try{
 const {Browser}=await import('@capacitor/browser')
 await Browser.open({url})
 }catch{
 window.open(url,'_blank','noopener,noreferrer')
 }
 }
 return <aside style={{border:'1px solid #345267',borderRadius:14,padding:14,margin:'16px 0'}}>
 <small>{new URL(origin).hostname} · Web</small>
 <div style={{display:'flex',flexWrap:'wrap',gap:14}}>
 {story&&<button style={{color:'#a4e7df',padding:'12px 0'}} onClick={()=>void open(story)}>Full story &amp; offers ↗</button>}
 <button style={{color:'#a4e7df',padding:'12px 0'}} onClick={()=>void open(shop)}>Portal shop ↗</button>
 <button style={{color:'#a4e7df',padding:'12px 0'}} onClick={()=>void open(origin+'/dashboard/my-orders')}>My orders &amp; tracking ↗</button></div>
 <small role="status">{note||'Checkout opens on the portal. You may need to sign in there.'}</small>
 </aside>
}
