import { base } from "./base";

const listeners = new Set<() => void>();
const prefix = base.replace(/\/$/, "");

function current(): string {
  const path = location.pathname;
  if (!prefix) return path;
  if (path === prefix) return "/";
  return path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : path;
}

export const router = {
  path: current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    window.addEventListener("popstate", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("popstate", listener);
    };
  },
  go(path: string) {
    if (path === current()) return;
    history.pushState(null, "", `${prefix}${path}`);
    listeners.forEach((listener) => listener());
  },
};
