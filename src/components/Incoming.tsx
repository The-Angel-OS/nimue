"use client";
import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, getCurrentEnterprise } from "@/lib/payload-client";
import { notifyChannelMessage } from "@/lib/notify";
type Invite = {
  id: string;
  slug: string;
  space: number;
  from: number;
  ringing: boolean;
  started: string;
  base: string;
};
export async function signal(data: object) {
  const response = await apiFetch("/api/people/calls", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw Error("Ring unavailable");
  return response.json();
}
export default function Incoming() {
  const router = useRouter(),
    [invite, set] = useState<Invite>(),
    last = useRef("");
  useEffect(() => {
    let alive = true,
      busy = false;
    async function poll() {
      if (!alive || busy) return;
      busy = true;
      try {
        const base = getCurrentEnterprise().baseUrl;
        const data = await signal({ action: "poll" });
        if (!alive || base !== getCurrentEnterprise().baseUrl) return;
        const next = data.calls?.[0];
        set(next ? { ...next, base } : undefined);
        if (next?.ringing && last.current !== next.id) {
          last.current = next.id;
          if (document.hidden)
            void notifyChannelMessage(
              "People",
              "Nimue",
              "Incoming voice invitation",
              1,
            );
          else navigator.vibrate?.([350, 200, 350, 200, 350]);
        }
      } catch {
        if (alive) set(undefined);
      } finally {
        busy = false;
      }
    }
    const timer = setInterval(poll, 15000);
    void poll();
    document.addEventListener("visibilitychange", poll);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);
  if (!invite || invite.base !== getCurrentEnterprise().baseUrl) return null;
  function close(i: Invite, open: boolean) {
    if (i.base !== getCurrentEnterprise().baseUrl) return;
    set(undefined);
    void signal({ action: open ? "answer" : "dismiss", id: i.id }).catch(
      () => {},
    );
    if (open)
      router.push(
        "/chat?" +
          new URLSearchParams({
            space: String(i.space),
            channel: i.slug,
            name: "Member " + i.from,
            space_name: "People",
          }),
      );
  }
  return (
    <aside
      role="alert"
      style={{
        position: "fixed",
        inset: "calc(env(safe-area-inset-top) + 10px) 12px auto",
        padding: 16,
        borderRadius: 16,
        background: "#14384c",
        color: "white",
        zIndex: 9999,
      }}
    >
      {invite.ringing ? "Incoming voice invitation" : "Missed voice invitation"}{" "}
      · Member {invite.from} · {new Date(invite.started).toLocaleTimeString()}
      <div>
        <button style={{ padding: 10 }} onClick={() => close(invite, true)}>
          Open conversation
        </button>
        <button style={{ padding: 10 }} onClick={() => close(invite, false)}>
          Dismiss
        </button>
      </div>
    </aside>
  );
}
