import { App } from "@capacitor/app";
import { apiFetch, getCurrentEnterprise } from "./payload-client";
import { activeTenantSlug } from "./enterprise";

// Opt-in smoke test for the isolated Android build. Never log account or content data.
export async function checkSession(active: boolean) {
  if (
    process.env.NEXT_PUBLIC_GUARDIAN_QA !== "1" ||
    (await App.getInfo()).id !== "com.angels.nimue.guardianqa"
  )
    return;
  const result = (state: string) => console.info("GuardianQA62 " + state);
  if (!active) return result("signed-out");
  const ent = getCurrentEnterprise();
  const origin = new URL(ent.baseUrl);
  if (
    origin.protocol !== "https:" ||
    !origin.hostname.endsWith(".spacesangels.com")
  )
    return result("other-host");
  const slug = activeTenantSlug(ent);
  const read = async (path: string) => {
    if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
    const res = await apiFetch(path, { cache: "no-store" });
    if (!res.ok) throw Error();
    return res.json();
  };
  let stage = "session";
  try {
    if (!(await read("/api/users/me?depth=0")).user?.id) throw Error();
    stage = "tenant";
    const id = Number(
      ent.tenantId ??
        (slug
          ? (
              await read(
                "/api/tenants?limit=1&depth=0&select[slug]=true&where[slug][equals]=" +
                  encodeURIComponent(slug),
              )
            ).docs[0]?.id
          : null),
    );
    if (!Number.isSafeInteger(id) || id <= 0) throw Error();
    stage = "favorites";
    const saved =
      (await read("/api/payload-preferences/portal-stories-v1-" + id)).value ??
      [];
    if (
      !Array.isArray(saved) ||
      !saved.every((v) => Number.isSafeInteger(v) && v > 0)
    )
      throw Error();
    result("session-favorites-ok");
    stage = "people";
    const { people } = await import("./people");
    const directory = await read("/api/messages-ops/dm-roster");
    if (Number(directory.tenantId) !== id) throw Error();
    people(directory);
    result("people-ok");
    if(directory.portal && directory.role) result("portal-role-ok")
    stage="history"
    const post=async(path:string,data:object)=>{
      if(getCurrentEnterprise().baseUrl!==ent.baseUrl)throw Error()
      const res=await apiFetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})
      if(!res.ok)throw Error()
      return res.json()
    }
    const path="/api/leo/conversations"
    const ctx=await post(path,{action:"context"})
    if(ctx.tenant!==id||Number(ctx.owner)!==Number(directory.owner))throw Error()
    if(!Array.isArray((await post(path,{...ctx,action:"list"})).threads))throw Error()
    result("history-ok")
    stage="invites"
    if(!Array.isArray((await post("/api/people/calls",{action:"poll"})).calls))throw Error()
    result("invites-ok")
    if(ctx.owner)return



    if (id === 5 && origin.hostname === "clearwater-cruisin.spacesangels.com") {
      stage = "quest";
      const value =
        (await read("/api/payload-preferences/clearwater-walk-v1")).value
          ?.completed ?? 0;
      if (!Number.isInteger(value) || value < 0 || value > 3) throw Error();
      result("quest-ok");
      stage = "leo-channel";
      const { resolveLeoChannel, askLeoStream } = await import("./leo");
      if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
      const channel = await resolveLeoChannel();
      if (!channel || !/^dm-[0-9]+-leo$/.test(channel.channelSlug))
        throw Error();
      stage = "leo-quest";
      if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
      const reply = await askLeoStream(
        "Show my quest progress",
        channel,
        () => {},
      );
      if (
        !reply.text.includes("Clearwater field walk") ||
        !reply.text.includes(value + " / 3")
      )
        throw Error();
      result("leo-quest-ok");
      stage = "leo-favorites";
      if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
      const list = await askLeoStream(
        "Show my saved stories",
        channel,
        () => {},
      );
      if (!/^(Your saved stories|No public account favorites)/.test(list.text))
        throw Error();
      result("leo-favorites-ok");
      stage = "briefing";
      if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
      const replyBrief = await askLeoStream(
        "My Guardian briefing",
        channel,
        () => {},
      );
      if (
        !replyBrief.text.startsWith("Your Guardian briefing") ||
        !replyBrief.text.includes(value + " / 3")
      )
        throw Error();
      result("leo-briefing-ok");
      stage = "cards";
      const { briefingCards } = await import("../components/BriefingCards");
      if (!briefingCards(replyBrief.text).length) throw Error();
      result("cards-ok");
      stage = "moments";
      const { moments } = await import("../components/Moments");
      const list59 = moments(
        (await read("/api/payload-preferences/portal-moments-v1-" + id)).value,
      );
      result(list59.length ? "moments-ok" : "moments-empty");
      stage = "timeline";
      const { marker, recentChanges } =
        await import("../components/WatchMemory");
      const account = (await read("/api/users/me?depth=0")).user?.id;
      const events = await recentChanges(
        (path, init) => {
          if (getCurrentEnterprise().baseUrl !== ent.baseUrl) throw Error();
          return apiFetch(path, init);
        },
        id,
        true,
        Number(account),
      );
      result(events.length ? "timeline-ok" : "timeline-empty");
      stage = "resume";
      const point = marker(
        (await read("/api/payload-preferences/portal-watch-v1-" + id)).value,
      );
      if (!point) return result("resume-empty");
      if (!replyBrief.text.includes("?t=" + point.seconds + ")")) throw Error();
      result("resume-ok");
    }
  } catch {
    result(stage + "-unavailable");
  }
}
