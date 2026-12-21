'use client'
import {useRouter} from 'next/navigation'
import {isAuthed} from '@/lib/auth'
import {setCurrentEnterprise} from '@/lib/payload-client'
const portals=[
 ['platform','www','The Angel OS'],
 ['clearwater-cruisin','clearwater-cruisin','Clearwater Cruisin’'],
 ['mlb','mlb','My Lunch Break'],
 ['uap','uap','UAP'],
 ['hauntedmoon','hauntedmoon','Haunted Moon']
]
export function ExplorePortals(){
 const router=useRouter()
 return <section style={{marginTop:20}}>
 <h2 style={{fontSize:18,marginBottom:8}}>Browse public portals</h2>
 <p style={{fontSize:14,marginBottom:12}}>Open a public feed without joining. Your photo sync destination stays the same.</p>
 {portals.map(([id,host,name])=><button key={id} style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',width:'100%',padding:'16px 10px',gap:8,color:'#a4e7df',borderBottom:'1px solid #34455c'}} onClick={()=>{
 if(isAuthed()){router.replace('/');return}
 setCurrentEnterprise({id,name,tenantSlug:id,baseUrl:'https://'+host+'.spacesangels.com'})
 router.replace('/posts')
 }}><strong>{name}</strong><span>{host}.spacesangels.com →</span></button>)}
 </section>
}
