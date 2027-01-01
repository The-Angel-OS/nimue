"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getCurrentEnterprise, apiFetch } from "@/lib/payload-client";
import { hydrateToken } from "@/lib/auth";
import { PortalRibbon } from "@/components/PortalRibbon";
import { people, conversation, type Person } from "@/lib/people";

export default function People() {
  const router = useRouter();
  const [query, search] = useState(""),
    [directory, set] = useState<{
      site: string;
      base: string;
      tenant: string;
      owner: string;
      list: Person[];
    }>(),
    [error, say] = useState(""),
    [pending, open] = useState(""),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const ent = getCurrentEnterprise();
    const base = ent.baseUrl;
    set(undefined);
    say("");
    void (async () => {
      await hydrateToken();
      if (!active || base !== getCurrentEnterprise().baseUrl) return;
      const r = await apiFetch("/api/messages-ops/dm-roster", {
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      const list = people(data);
      if (active && base === getCurrentEnterprise().baseUrl)
        set({
          site: ent.name,
          base,
          tenant: String(data.tenantId),
          owner: String(data.owner),
          list,
        });
    })().catch(() => {
      if (active) say("Sign in to this portal and check your membership.");
    });
    return () => {
      active = false;
    };
  }, [attempt]);
  async function choose(person: Person, voice: boolean) {
    if (!directory || pending) return;
    const current = () => directory.base === getCurrentEnterprise().baseUrl;
    say("");
    open(person.id);
    try {
      if (!current()) throw Error();
      const r = await apiFetch("/api/dm/find-or-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: directory.tenant,
          targetUserId: person.id,
          expectedOwner: directory.owner,
        }),
      });
      if (!r.ok) throw Error();
      const url = conversation(person, await r.json(), voice);
      if (!current()) throw Error();
      router.push(url);
    } catch {
      say(
        "Could not verify this private conversation. Refresh People and try again.",
      );
    } finally {
      open("");
    }
  }
  const rows = directory?.list.filter((p) =>
    (p.name + " " + p.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <main
      style={{
        maxWidth: 680,
        margin: "0 auto",
        padding: "calc(4rem + env(safe-area-inset-top)) 1rem 4rem",
      }}
    >
      <PortalRibbon backHref="/" backLabel="HOME" />
      <h1 style={{ fontSize: 28, fontWeight: 700 }}>People</h1>
      <p style={{ color: "var(--lcars-blue)" }}>
        {directory?.site || "Current portal"}
      </p>
      <p style={{ fontSize: 14, marginBlock: 12 }}>
        Meet members here. Conversations follow the two of you across shared
        portals. Leo stays separate.
      </p>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <input
          type="search"
          aria-label="Find a member"
          placeholder="Find by name or member number"
          value={query}
          onChange={(e) => search(e.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            border: "1px solid #8294aa88",
            borderRadius: 16,
            padding: 12,
            background: "#122031",
            color: "white",
          }}
        />
        <button disabled={!!pending} onClick={() => retry((x) => x + 1)}>
          Refresh
        </button>
      </div>
      <p role="status">
        {error ||
          (!directory
            ? "Loading members…"
            : !rows?.length
              ? query
                ? "No matches here."
                : "No other members yet. Check that you both joined this portal."
              : "")}
      </p>
      {rows?.map((person) => (
        <article
          key={person.id}
          style={{ borderBottom: "1px solid #8294aa55", paddingBlock: 16 }}
        >
          <strong style={{ overflowWrap: "anywhere" }}>{person.name}</strong>
          <p style={{ fontSize: 13, opacity: 0.8 }}>
            Member {person.id} ·{" "}
            {person.known ? "Existing conversation" : "New conversation"}
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
            {["Message", "Voice room"].map((label, i) => (
              <button
                key={label}
                disabled={!!pending}
                onClick={() => choose(person, !!i)}
                style={{
                  borderRadius: 24,
                  minHeight: 44,
                  padding: "8px 18px",
                  color: "#081522",
                  background: i ? "#9acafa" : "#ffbb71",
                  fontWeight: 600,
                }}
              >
                {pending === person.id ? "Opening…" : label}
              </button>
            ))}
          </div>
        </article>
      ))}
      <p style={{ marginBlock: 16, fontSize: 13 }}>
        Voice room prepares an invitation for you to send. Both people tap Join
        voice in the same conversation. No phone ring or automatic microphone.
      </p>
      <Link href="/leo" style={{ color: "var(--lcars-blue)" }}>
        Talk privately to Leo ↗
      </Link>
    </main>
  );
}
