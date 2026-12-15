"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const ROUTE: Readonly<Record<string, string>> = { manager: "/manager", crew: "/crew", home: "/home" };

/** Redeems a one-time link. The token travels in the URL fragment, so it never reaches server logs. */
export function InviteRedeem() {
  const router = useRouter();
  const [message, setMessage] = useState("Checking your link…");

  useEffect(() => {
    const token = window.location.hash.slice(1);
    history.replaceState(null, "", "/invite");
    fetch("/api/v1/invite", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (response) => {
        if (!response.ok) throw new Error("invalid");
        const { seat } = (await response.json()) as { seat: string };
        router.replace(ROUTE[seat] ?? "/");
      })
      .catch(() => setMessage("This link has expired or was already used. Ask your building manager for a new one."));
  }, [router]);

  return (
    <main id="main" className="page narrow">
      <h1 className="title">Opening your home</h1>
      <p role="status" className="lede">
        {message}
      </p>
    </main>
  );
}
