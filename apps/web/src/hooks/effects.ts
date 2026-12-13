import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { live } from "../lib/store";
import { router } from "../lib/router";
import { i18n } from "../i18n";
import { every } from "../lib/scheduler";

export const useLive = () => useSyncExternalStore(live.subscribe, live.get);
export const usePath = () => useSyncExternalStore(router.subscribe, router.path);
export const useLanguage = () => useSyncExternalStore(i18n.subscribe, i18n.language);

export function useResource<T>(key: string, load: () => Promise<T>) {
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setResult({ key, data }),
      (error: Error) => current && setResult({ key, error: error.message }),
    );
    return () => {
      current = false;
    };
  }, [key, version]);
  const fresh = result.key === key;
  return { data: fresh ? result.data : undefined, error: fresh ? result.error : undefined, reload: () => setVersion((v) => v + 1) };
}

export function usePolling(active: boolean, milliseconds: number, run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => (active ? every(milliseconds, () => latest.current()) : undefined), [active, milliseconds]);
}

export function useMounted<E extends HTMLElement>(attach: (element: E) => () => void, key: string) {
  const ref = useRef<E>(null);
  useEffect(() => (ref.current ? attach(ref.current) : undefined), [key]);
  return ref;
}

export function useKeys(handle: (event: KeyboardEvent) => void) {
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    const listener = (event: KeyboardEvent) => latest.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}
