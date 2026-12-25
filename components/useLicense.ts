"use client";
import { useCallback, useEffect, useState } from "react";
import { getLicense, putLicense } from "@/lib/db";
import { isCurrent, type License, needsRefresh, readLicense } from "@/lib/license";

async function post(path: string, body: object = {}): Promise<{ status: number; data: Record<string, string> }> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

const OFFLINE = "Could not reach the server. Check your connection and try again.";

export interface Premium {
  active: boolean;
  onSale: boolean;
  price: string;
  token: string | null;
  license: License | null;
  busy: boolean;
  message: string;
  upgrade: () => Promise<void>;
  manage: () => Promise<void>;
  activate: (token: string) => Promise<void>;
}

export function useLicense(publicKey: JsonWebKey | null, onSale: boolean, price: string): Premium {
  const [token, setToken] = useState<string | null>(null);
  const [license, setLicense] = useState<License | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const accept = useCallback(
    async (next: string) => {
      const read = publicKey && (await readLicense(publicKey, next));
      if (!read || !isCurrent(read)) return false;
      await putLicense(next);
      setToken(next);
      setLicense(read);
      return true;
    },
    [publicKey],
  );

  useEffect(() => {
    if (!publicKey) return;
    void (async () => {
      const checkout = new URLSearchParams(location.search).get("checkout");
      if (checkout) {
        try {
          const { data } = await post("/api/license", { checkout });
          if (data.token && (await accept(data.token))) {
            // Removed only once it has worked, so reloading the page tries again.
            history.replaceState(null, "", "/");
            setMessage("Premium is on. Thank you.");
          } else setMessage(data.error ?? "The payment could not be confirmed. Reload this page to try again.");
        } catch {
          setMessage(OFFLINE);
        }
        return;
      }
      const saved = await getLicense();
      const read = saved ? await readLicense(publicKey, saved) : null;
      if (!saved || !read) return;
      setToken(saved);
      setLicense(read);
      if (!needsRefresh(read)) return;
      try {
        const { status, data } = await post("/api/license", { token: saved });
        if (data.token) await accept(data.token);
        else if (status === 402) {
          await putLicense(null);
          setToken(null);
          setLicense(null);
          setMessage("Your premium plan has ended. Your journal is unchanged.");
        }
      } catch {
        // Offline: the saved licence is good until it expires.
      }
    })().catch(() => setMessage("Premium could not be checked in this browser."));
  }, [publicKey, accept]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch {
      setMessage(OFFLINE);
    } finally {
      setBusy(false);
    }
  };

  const go = (path: string, body?: object) =>
    run(async () => {
      const { data } = await post(path, body);
      if (data.url) location.assign(data.url);
      else setMessage(data.error ?? "Something went wrong. Try again.");
    });

  return {
    active: isCurrent(license),
    onSale,
    price,
    token,
    license,
    busy,
    message,
    upgrade: () => go("/api/checkout"),
    manage: () => go("/api/portal", { token }),
    activate: (text) =>
      run(async () => {
        const key = text.trim();
        if (await accept(key)) return setMessage("Premium is on in this browser.");
        // An older key from another device may still belong to a paid plan.
        const { data } = await post("/api/license", { token: key });
        if (data.token && (await accept(data.token))) setMessage("Premium is on in this browser.");
        else setMessage("That licence key is not valid or has ended.");
      }),
  };
}
