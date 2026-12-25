"use client";
import React, { useState } from "react";
import type { Stitch } from "@/lib/stitchLedger";

type Cut = { index: number; keep: boolean };
type Project = { title: string; transcript: string; cuts: Cut[] };
export function parseProject(raw: string, row: Stitch): Project {
  const data = JSON.parse(raw);
  if (
    data.version !== 1 ||
    data.file !== row.output.displayName ||
    data.duration !== row.output.durationMs ||
    JSON.stringify(data.clips) !==
      JSON.stringify(row.clips.map((c) => [c.name, c.durationMs]))
  )
    throw Error("This project belongs to a different stitch.");
  const { title, transcript, cuts } = data.project;
  if (
    typeof title !== "string" ||
    title.length > 120 ||
    typeof transcript !== "string" ||
    transcript.length > 150000 ||
    !Array.isArray(cuts) ||
    cuts.length !== row.clips.length ||
    new Set(cuts.map((c) => c.index)).size !== cuts.length ||
    cuts.some(
      (c) =>
        typeof c.keep !== "boolean" ||
        !Number.isInteger(c.index) ||
        c.index < 0 ||
        c.index >= cuts.length,
    )
  )
    throw Error("Invalid project.");
  return {
    title,
    transcript,
    cuts: cuts.map(({ index, keep }: Cut) => ({ index, keep })),
  };
}
// Map transcript cues to the original timeline, regardless of planned order.
function cueTime(line:string) {
  const match=line.match(/^\s*\[?(?:(\d{1,3}):)?(\d{1,2}):([0-5]\d)(?:[.,](\d{1,3}))?(?=\]|\s|$)/)
  if(!match || (match[1] && Number(match[2])>59)) return -1
  const at=((Number(match[1]||0)*60+Number(match[2]))*60+Number(match[3]))*1000+Number((match[4]||'').padEnd(3,'0'))
  return at
}
export function cueClip(line:string, clips:Stitch['clips']) {
  const at=cueTime(line)
  if(at<0)return -1
  let end=0
  for (let i=0;i<clips.length;i++) {
    const ms=clips[i].durationMs
    if(!ms || !Number.isFinite(ms) || ms<0) return -1
    end+=ms
    if(at<end) return i
  }
  return -1
}
// An edit decision sheet only. Each line is anchored by its starting cue.
export function cutSheet(project: Project, clips: Stitch['clips']) {
  const offsets:number[]=[]
  let original=0
  for(const c of clips){
    if(!c.durationMs || !Number.isSafeInteger(c.durationMs) || c.durationMs<0) return null
    offsets.push(original)
    original+=c.durationMs
  }
  const buckets=clips.map(()=>[] as {at:number; text:string}[])
  let skipped=0
  for(const line of project.transcript.split(/\r?\n/)){
    if(!line.trim())continue
    const at=cueTime(line)
    if(at<0 || at>=original){skipped++;continue}
    let lo=0,hi=offsets.length
    while(lo+1<hi){const mid=(lo+hi)>>1;if(offsets[mid]<=at)lo=mid;else hi=mid}
    buckets[lo].push({at:at-offsets[lo],text:line.replace(/^\s*\[?(?:\d{1,3}:)?\d{1,2}:\d\d(?:[.,]\d{1,3})?\]?\s*/,'').replace(/^-->.*/, '').trim()})
  }
  const clock=(ms:number)=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0')
  let total=0
  const lines:string[]=[]
  for(const {index,keep} of project.cuts){
    if(!keep)continue
    lines.push(clock(total)+' · '+clips[index].name)
    for(const cue of buckets[index].sort((a,b)=>a.at-b.at)){
      if(cue.text)lines.push(clock(total+cue.at)+' '+cue.text)
      else skipped++
    }
    total+=clips[index].durationMs!
  }
  return {text:lines.join('\n'),duration:clock(total),skipped}
}
function CutPreview({project,row}:{project:Project;row:Stitch}){
  const [opened,show]=useState(false)
  const sheet=React.useMemo(()=>opened?cutSheet(project,row.clips):null,[opened,project,row.clips])
  return <details onToggle={e=>show(e.currentTarget.open)}>
    <summary>Preview revised timeline</summary>
    {opened && (!sheet?<p>Source durations are incomplete.</p>:!sheet.text?<p>Keep at least one clip.</p>:<>
      <p>Estimated length {sheet.duration}. Only retained clips and lines starting with a time and text are shown. {sheet.skipped} unplaced or empty lines. The original transcript stays intact.</p>
      <textarea aria-label="Revised timeline for copying" readOnly rows={8} style={{width:'100%',color:'inherit',background:'transparent'}} value={sheet.text}/>
    </>)}
  </details>
}
// Reuse only the local clips explicitly reselected by the editor. A history
// record by itself cannot establish current access or orientation metadata.
export function plannedClips<T extends Stitch['clips'][number]>(row: Stitch, cuts: Cut[], picked:T[]):T[]{
  if(row.trashedAt)throw Error("Source cleanup already recorded. Start a fresh stitch.")
  const kept=cuts.filter(c=>c.keep)
  if(!kept.length)throw Error("Keep at least one clip.")
  if(!picked.length)throw Error("Use Add clips to reselect the original videos first.")
  const selected=new Map<string,T>()
  for(const clip of picked){
    if(!clip.localStamp || selected.has(clip.localStamp) || !row.clips.some(c=>c.localStamp===clip.localStamp && c.durationMs===clip.durationMs))
      throw Error("Select only the original local clips, once each. Unrelated, changed or cloud clips cannot be matched.")
    selected.set(clip.localStamp,clip)
  }
  const used=new Set<string>()
  return kept.map(({index})=>{
    const source=row.clips[index]
    const match=source?.localStamp && selected.get(source.localStamp)
    if(!match || !match.localStamp || match.durationMs!==source.durationMs || used.has(match.localStamp))
      throw Error("Reselect each retained original once. Missing or duplicate sources cannot be restored.")
    used.add(match.localStamp)
    return match
  })
}
export function StitchProject({ row, apply, busy }: { row: Stitch; apply?:(cuts:Cut[])=>void; busy?:boolean }) {
  const key = "nimue.project.v1." + row.output.contentUri;
  const [error, setError] = useState("");
  const [project, set] = useState<Project | null>(null);
  const [query, search] = useState("");
  const [transfer, write] = useState("");
  function open() {
    try {
      const raw = localStorage.getItem(key);
      set(
        raw
          ? parseProject(raw, row)
          : {
              title: row.output.displayName.slice(0, 120),
              transcript: "",
              cuts: row.clips.map((_, index) => ({ index, keep: true })),
            },
      );
    } catch {
      setError("Could not read this project. Existing data retained.");
    }
  }
  const style = {
    color: "#d5f6ff",
    background: "#172942",
    border: "1px solid #52708b",
    padding: 10,
    borderRadius: 9,
    minHeight: 44,
  };
  if (!project)
    return (
      <>
        <button style={style} onClick={open}>
          Open edit plan & transcript
        </button>
        {error}
      </>
    );
  const json = () =>
    JSON.stringify({
      version: 1,
      file: row.output.displayName,
      duration: row.output.durationMs,
      clips: row.clips.map((c) => [c.name, c.durationMs]),
      project,
    });
  function change(p: Partial<Project>) {
    set({ ...project!, ...p });
    setError("Unsaved edits");
  }
  const lines = project.transcript
    .split("\n")
    .filter(
      (l) => query.trim() && l.toLowerCase().includes(query.toLowerCase()),
    );
  return (
    <section style={{ display: "grid", gap: 8 }}>
      {apply && !row.trashedAt && <details>
        <summary>Prepare another cut</summary>
        <p>Reselect the original local clips in the composer. This puts retained clips in plan order and removes excluded clips from the selection. Check titles, audio and captions before rendering. Nothing on disk changes here.</p>
        <button type="button" disabled={busy} style={style} onClick={()=>{
          try{apply(project.cuts);setError('Ready in composer. Review settings and use Stitch to save a new video. Save your project separately to retain edits.')}
          catch(e){setError(e instanceof Error?e.message:'Could not apply this plan.')}
        }}>Apply plan to selected clips</button>
      </details>}
      <CutPreview project={project} row={row} />
      <h3>Next cut · {project.cuts.filter((c) => c.keep).length} clips</h3>
      <p>
        Keep the originals for future cuts. Saving leaves the
        video and cleanup permissions unchanged.
      </p>
      <input
        aria-label="Project name"
        style={style}
        value={project.title}
        maxLength={120}
        onChange={(e) => change({ title: e.target.value })}
      />
      {project.cuts.map(({ index, keep }, i) => (
        <div key={index}>
          <button
            style={style}
            disabled={!i}
            aria-label={"Move clip " + (i + 1) + " up"}
            onClick={() => {
              const cuts = project.cuts.slice();
              cuts.splice(i - 1, 0, ...cuts.splice(i, 1));
              change({ cuts });
            }}
          >
            ↑
          </button>{" "}
          <label>
            <input
              type="checkbox"
              checked={keep}
              onChange={() =>
                change({
                  cuts: project.cuts.map((c) =>
                    c.index === index ? { index, keep: !keep } : c,
                  ),
                })
              }
            />{" "}
            {row.clips[index].name}
          </label>
        </div>
      ))}
      <textarea
        style={style}
        rows={6}
        maxLength={150000}
        placeholder="Paste transcript with timestamps or editing notes"
        value={project.transcript}
        onChange={(e) => change({ transcript: e.target.value })}
      />
      <input
        style={style}
        placeholder="Search transcript"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {query.trim() && (
        <section aria-label="Transcript matches">
          <p>{lines.length} matches · first 10 shown. Times refer to the original stitch. Check clip boundaries before saving.</p>
          {lines.slice(0,10).map((line,n)=>{
            const index=cueClip(line,row.clips)
            const cut=project.cuts.find(c=>c.index===index)
            return <div key={n} style={{overflowWrap:"anywhere",marginBottom:12}}>
              <p>{line}</p>
              {cut ? <button type="button" style={style} onClick={()=>change({cuts:project.cuts.map(c=>c.index===index?{...c,keep:!c.keep}:c)})}>
                {cut.keep?"Exclude":"Restore"} whole clip {index+1} · {row.clips[index].name}
              </button> : <small>No matching clip timestamp</small>}
            </div>
          })}
        </section>
      )}
      <button
        style={style}
        onClick={() => {
          try {
            localStorage.setItem(key, json());
            setError("Saved on this device");
          } catch {
            setError("Storage full or unavailable. Copy a backup below.");
          }
        }}
      >
        Save project
      </button>
      <details>
        <summary>Backup or restore plan</summary>
        <p>
          Includes clip names and transcript. Keep private. Restore needs the
          matching stitch history. No video files are included.
        </p>
        <button style={style} onClick={() => write(json())}>
          Prepare backup text
        </button>
        <textarea
          style={{ ...style, width: "100%" }}
          rows={4}
          value={transfer}
          onChange={(e) => write(e.target.value)}
          placeholder="Copy backup text or paste a saved plan"
        />
        <button
          style={style}
          onClick={() => {
            try {
              change(parseProject(transfer, row));
            } catch {
              setError("Backup is invalid or belongs to another stitch.");
            }
          }}
        >
          Load into editor
        </button>
      </details>
      <p role="status">{error}</p>
    </section>
  );
}
