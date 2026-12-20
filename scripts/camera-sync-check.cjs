const ts=require('typescript')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const store=new Map()
const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
const requests=[]
const selected={baseUrl:'https://mlb.spacesangels.com',tenantId:45,role:'owner'}
let id=10
const native={
  requestPhotoPermission:async()=>({granted:true}),
  getPhotoPermissionStatus:async()=>({granted:true}),
  isOnWifi:async()=>({wifi:true}),
  scanNewPhotos:async()=>({photos:[{id:'1',displayName:'Screenshot_1.jpg',dateAddedMs:100},{id:'2',displayName:'image.jpg',takenMs:99,dateAddedMs:101}]}),
  readPhotoBase64:async()=>({base64:'AQID',mimeType:'image/jpeg'})
}
const mocks={
  '@capacitor/core':{registerPlugin:()=>native,Capacitor:{isNativePlatform:()=>true,getPlatform:()=>'android'}},
  './payload-client':{getAuthToken:()=>'testing',getCurrentEnterprise:()=>({baseUrl:'https://uap.spacesangels.com'})},
  './portals':{cameraDirectory:async()=>({userId:id,sites:[selected]})}
}
const api={}
const fetch=async(url,opts)=>{
  requests.push({url,body:opts.method==='POST'?JSON.parse(opts.body):null})
  return {ok:true,json:async()=>({ok:true,key:'k',url:'https://upload.invalid',doc:{id:9},spaceId:15,channel:'photos'})}
}
const source=fs.readFileSync('src/lib/cameraSync.ts','utf8')
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,
  {exports:api,require:key=>mocks[key],window:{localStorage,atob},Blob,fetch,atob,console,URL,Uint8Array,Date})
async function run(){
  api.saveCameraSyncConfig({enabled:true,targetBaseUrl:'https://uap.spacesangels.com'})
  assert.equal(api.getCameraSyncConfig().enabled,false)
  await assert.rejects(api.syncCameraFolderNow(),/destination/)
  const target={syncUserId:10,syncSpaceId:15,targetBaseUrl:selected.baseUrl,targetTenantId:45,lastSyncedMs:0}
  api.saveCameraSyncConfig(target)
  id=11
  await assert.rejects(api.syncCameraFolderNow(),/destination/)
  id=10
  api.saveCameraSyncConfig({targetTenantId:46})
  await assert.rejects(api.syncCameraFolderNow(),/destination/)
  assert.equal(requests.length,0)
  api.saveCameraSyncConfig(target)
  const result=await api.syncCameraFolderNow()
  assert.equal(result.uploaded,1,JSON.stringify(result))
  assert.equal(requests.length,4)
  for(const r of requests.filter(r=>r.body)){
    assert.equal(new URL(r.url).origin,selected.baseUrl)
    assert.equal(r.body.tenantId??r.body.tenant,45)
    assert.equal(r.body.cameraSync,true)
  }
  assert.equal(requests[3].body.syncSpaceId,15)
  assert.equal(requests[3].body.deviceLabel,'Nimue photo taken '+new Date(99).toISOString())
  assert.equal(requests[0].body.filename,'image.jpg')
  assert.equal((await api.syncCameraFolderNow()).uploaded,0)
  console.log('PASS migration, account mismatch, tenant mismatch, browsing isolation, private space, screenshot exclusion, deduplication')
}
run().catch(err=>{console.error(err);process.exitCode=1})
