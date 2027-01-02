"use client";
import React, { useEffect, useState } from "react";
import { Conversation } from "./Conversation";
import { apiFetch, getCurrentEnterprise } from "@/lib/payload-client";
import { hydrateToken } from "@/lib/auth";
import { PortalRibbon } from "@/components/PortalRibbon";
export default function Explore() {
  const [base, set] = useState("");
  useEffect(() => {
    const check = () => set(getCurrentEnterprise().baseUrl.replace(/\/$/, ""));
    void hydrateToken().then(check);
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);
  return (
    <main style={{ paddingTop: "calc(4rem + env(safe-area-inset-top))" }}>
      <PortalRibbon backHref="/" backLabel="HOME" />
      {base && (
        <Conversation
          key={base}
          request={(url, options) => {
            if (getCurrentEnterprise().baseUrl.replace(/\/$/, "") !== base)
              throw Error("Reopen this portal.");
            return apiFetch(String(url), options);
          }}
          base={base}
        />
      )}
    </main>
  );
}
