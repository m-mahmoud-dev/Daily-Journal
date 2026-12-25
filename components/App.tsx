"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { INITIAL, JournalStore } from "@/lib/store";
import { Gate } from "./Gate";
import { Journal } from "./Journal";
import { useLicense } from "./useLicense";

// Made on first use in the browser. The server only ever renders the loading state.
let shared: JournalStore | null = null;
const getStore = () => (shared ??= new JournalStore());
const subscribe = (fn: () => void) => getStore().subscribe(fn);

export function App(props: { publicKey: JsonWebKey | null; onSale: boolean; price: string }) {
  const state = useSyncExternalStore(
    subscribe,
    () => getStore().snapshot(),
    () => INITIAL,
  );
  const premium = useLicense(props.publicKey, props.onSale, props.price);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    if (!globalThis.crypto?.subtle) {
      setFailed("Daily Journal needs a secure address (https) to encrypt your entries.");
      return;
    }
    getStore()
      .init()
      .catch(() => setFailed("This browser is blocking storage, so a journal cannot be kept here. Private windows often do this."));
  }, []);

  if (failed) {
    return (
      <main className="gate">
        <h1>Daily Journal</h1>
        <p role="alert">{failed}</p>
      </main>
    );
  }
  if (state.phase === "loading") return <main className="gate" aria-busy="true" />;
  if (state.phase === "open") return <Journal store={getStore()} state={state} premium={premium} />;
  return <Gate key={state.phase} store={getStore()} isNew={state.phase === "new"} notice={premium.message} />;
}
