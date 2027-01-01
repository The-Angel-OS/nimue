const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
const compiled=ts.transpileModule(fs.readFileSync('src/lib/people.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}})
const mod={}
new Function('exports',compiled.outputText)(mod)
const sample={owner:3,tenantId:1,roster:[{userId:'leo',isLeo:true},{userId:3},{userId:4,name:'Ana',dmSlug:'dm-3-4'},{userId:12,name:'Bea',dmSlug:'dm-12-3',hasChannel:true},{userId:7,name:'private@example.org',dmSlug:'dm-3-7'},{userId:9,dmSlug:'dm-4-9'},{userId:4,dmSlug:'dm-3-4'}]}
const list=mod.people(sample)
assert.deepEqual(list.map(x=>x.name),['Bea','Ana','Member 7'])
const dm={dmSpaceId:18,channel:{type:'dm',slug:'dm-12-3'}}
assert.throws(()=>mod.conversation(list[1],dm,true))
const route=voice=>new URL(mod.conversation(list[0],dm,voice),'https://example.org').searchParams
assert.equal(route(false).get('channel'),'dm-12-3')
assert.equal(route(false).get('draft'),null)
assert.match(route(true).get('draft'),/Join voice/)
assert.throws(()=>mod.people({...sample,owner:0}))
console.log('People, duplicate suppression, self exclusion, privacy, mismatched channel, invitation draft passed')
