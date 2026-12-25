"use client";
import { getCurrentEnterprise, apiFetch } from "@/lib/payload-client";
import { activeTenantSlug } from "@/lib/enterprise";
import { useRouter } from "next/navigation";
import React from "react";
export function briefingCards(text: string) {
  if (!text.startsWith("Your Guardian briefing\n\n")) return [];
  return text
    .split("\n\n")
    .slice(1)
    .map((line) => {
      const match =
        /^(.{1,90}) · \[([^\[\]\n]{1,120})\]\((\/posts\/[a-z0-9-]+(?:\?t=[1-9]\d{0,5})?)\)$/i.exec(
          line,
        );
      return match
        ? { label: match[1], title: match[2], path: match[3] }
        : { label: line, title: "", path: "" };
    });
}
export function BriefingCards({
  text,
  open,
}: {
  text: string;
  open?: (path: string) => void;
}) {
  const cards = briefingCards(text);
  if (!cards.length) return null;
  return (
    <section aria-label="Guardian briefing">
      <strong> Your Guardian briefing</strong>
      <div style={{ display: "grid", gap: 8, marginBlock: 10 }}>
        {cards.map(({ path, title, label }, i) => {
          const body = (
            <>
              <span style={{ fontSize: "0.85em", opacity: 0.85 }}>{label}</span>
              <br />
              <strong>{title} ↗</strong>
            </>
          );
          const style = {
            padding: 12,
            background: "transparent",
            color: "inherit",
            border: "1px solid #8196ab88",
            borderRadius: 12,
            overflowWrap: "anywhere" as const,
            textAlign: "left" as const,
          };
          if (!path)
            return (
              <p style={{ margin: 0 }} key={i}>
                {label}
              </p>
            );
          return open ? (
            <button
              type="button"
              style={style}
              key={i}
              onClick={() => open(path)}
            >
              {body}
            </button>
          ) : (
            <a key={i} href={path} style={style}>
              {body}
            </a>
          );
        })}
      </div>
    </section>
  );
}

export function MobileBriefing({ text }: { text: string }) {
  const router = useRouter();
  const [message, say] = React.useState("");
  const origin = getCurrentEnterprise().baseUrl;
  async function open(path: string) {
    try {
      say("Opening story…");
      const ent = getCurrentEnterprise();
      if (ent.baseUrl !== origin) throw Error();
      const slug = path.split("?")[0].slice(7);
      const time = new URL(path, origin).searchParams.get("t");
      let tenant = Number(ent.tenantId);
      if (!tenant) {
        const portal = activeTenantSlug(ent);
        if (!portal) throw Error();
        const res = await apiFetch(
          "/api/tenants?depth=0&limit=1&where[slug][equals]=" +
            encodeURIComponent(portal),
        );
        if (!res.ok) throw Error();
        tenant = Number((await res.json()).docs[0]?.id);
      }
      if (
        !Number.isSafeInteger(tenant) ||
        tenant < 1 ||
        origin !== getCurrentEnterprise().baseUrl
      )
        throw Error();
      const res = await apiFetch(
        "/api/posts?limit=1&depth=0&select[tenant]=true&where[tenant][equals]=" +
          tenant +
          "&where[slug][equals]=" +
          encodeURIComponent(slug) +
          "&where[access][equals]=public&where[_status][equals]=published&where[publishedOn][less_than_equal]=" +
          encodeURIComponent(new Date().toISOString()),
        { cache: "no-store" },
      );
      if (!res.ok) throw Error();
      const post = (await res.json()).docs[0];
      if (
        !Number.isSafeInteger(post?.id) ||
        Number(post.tenant) !== tenant ||
        getCurrentEnterprise().baseUrl !== origin
      )
        throw Error();
      say("");
      router.push("/posts/view?id=" + post.id + (time ? "&t=" + time : ""));
    } catch {
      say("Story unavailable. Reopen your briefing in this portal.");
    }
  }
  return (
    <>
      <BriefingCards text={text} open={open} />
      <span role="status">{message}</span>
    </>
  );
}
