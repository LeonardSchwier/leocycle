const listeners = new Set<() => void>();

export const router = {
  path: () => location.pathname,
  subscribe(listener: () => void) {
    listeners.add(listener);
    window.addEventListener("popstate", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("popstate", listener);
    };
  },
  go(path: string) {
    if (path === location.pathname) return;
    history.pushState(null, "", path);
    listeners.forEach((listener) => listener());
  },
};
