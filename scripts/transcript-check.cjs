const fs=require('fs'),assert=require('node:assert/strict'),from=require('node:module').createRequire(process.cwd()+'/package.json'),ts=from('typescript')
const src=fs.readFileSync('src/components/StitchProject.tsx','utf8')
const out={}
new Function('exports','require',ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(out,from)
const row={output:{displayName:'day.mp4',durationMs:100},clips:[{name:'one',durationMs:50},{name:'two',durationMs:50}]}
const project={title:'Morning',transcript:'00:01 A walk',cuts:[{index:1,keep:false},{index:0,keep:true}]}
const data={version:1,file:'day.mp4',duration:100,clips:[['one',50],['two',50]],project}
const read=d=>out.parseProject(JSON.stringify(d),row)
assert.deepEqual(read(data),project)
assert.throws(()=>read({...data,file:'other.mp4'}))
assert.throws(()=>read({...data,project:{...project,cuts:[project.cuts[1],project.cuts[1]]}}))
assert.throws(()=>read({...data,project:{...project,transcript:'a'.repeat(150001)}}))
console.log('Edit plan roundtrip, wrong output, duplicate cuts, transcript limit passed')

const clips=[{durationMs:1500},{durationMs:3600000}]
for (const [line,expected] of Object.entries({'[00:01.499] Max':0,'00:01,500 -->':1,'01:00:00 Hello':1,'1:99 nope':-1,'01:00:02':-1,'plain':-1,'00:00':0})) assert.equal(out.cueClip(line,clips),expected)
assert.equal(out.cueClip('00:01', [{durationMs:0}]),-1)
console.log('Original timeline and invalid cues passed')

const footage=[{name:'first',durationMs:1500},{name:'second',durationMs:3000}]
const plan={cuts:[{index:1,keep:true},{index:0,keep:true}],transcript:'00:01.500 Max\n00:00.100 Road\nuntimed'}
const result=out.cutSheet(plan,footage)
assert.equal(result.duration,'00:00:04.500')
assert.equal(result.skipped,1)
assert.match(result.text,/00:00:00.000 Max/)
assert.match(result.text,/00:00:03.100 Road/)
plan.cuts[0].keep=false
assert.doesNotMatch(out.cutSheet(plan,footage).text,/Max|second/)
assert.equal(out.cutSheet(plan,[{durationMs:0}]),null)
assert.match(plan.transcript,/Max/)
console.log('Cut timeline reorder, omitted clips, missing durations and source preservation passed')

const source=[{uri:'a',localStamp:'stampA',durationMs:1200},{uri:'b',localStamp:'stampB',durationMs:2200}]
const picked=source.map(x=>({...x,isPortrait:true}))
const reversed=[{index:1,keep:true},{index:0,keep:true}]
assert.deepEqual(out.plannedClips({clips:source},reversed,picked),[picked[1],picked[0]])
assert.deepEqual(out.plannedClips({clips:source},reversed.slice(0,1),picked),[picked[1]])
for(const chosen of [[],picked.slice(0,1),picked.concat(picked),[...picked,{uri:'x'}],[{...picked[0],durationMs:666},picked[1]]])
 assert.throws(()=>out.plannedClips({clips:source},reversed,chosen))
assert.throws(()=>out.plannedClips({clips:source,trashedAt:1},reversed,picked))
assert.equal(picked[0].uri,'a')
console.log('Reselection, order, exclusion, missing, changed, duplicate, unrelated and trashed clips passed')
