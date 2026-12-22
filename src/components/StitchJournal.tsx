'use client'
import {useEffect,useState} from 'react'
import {TripBook} from './TripBook'
import {getCurrentEnterprise,getAuthToken} from '@/lib/payload-client'
import {getCameraSyncConfig} from '@/lib/cameraSync'
import type {Stitch} from '@/lib/stitchLedger'

export function StitchJournal({archive,day}:{archive:NonNullable<Stitch['archive']>;day:string}){
 const [target,load]=useState<ReturnType<typeof getCameraSyncConfig>>()
 useEffect(()=>{load(getCameraSyncConfig())},[])
 if(!target?.syncUserId||!target.targetTenantId||!target.targetBaseUrl)return <small>Set up My Nimue in Camera Sync to link videos to the journal.</small>
 const origin=target.targetBaseUrl.replace(/\/$/,'')
 function current(){
 const base=getCurrentEnterprise().baseUrl
 const config=getCameraSyncConfig()
 if(!/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com\/?$/.test(base)||config.targetBaseUrl!==target?.targetBaseUrl||config.syncUserId!==target.syncUserId)return null
 return getAuthToken()
 }
 return <TripBook archive={archive} day={day} origin={origin} token={current} expectedOwner={Number(target.syncUserId)} expectedSite={Number(target.targetTenantId)}/>
}
