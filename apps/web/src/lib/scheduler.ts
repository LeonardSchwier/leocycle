export function after(milliseconds: number, run: () => void): () => void {
  const handle = window.setTimeout(run, milliseconds);
  return () => window.clearTimeout(handle);
}

export function every(milliseconds: number, run: () => void): () => void {
  const handle = window.setInterval(run, milliseconds);
  return () => window.clearInterval(handle);
}

export function frameLoop(step: (seconds: number, now: number, elapsed: number) => void): () => void {
  let previous = performance.now();
  const reset = () => {
    previous = performance.now();
  };
  document.addEventListener("visibilitychange", reset);
  let handle = window.requestAnimationFrame(function frame(now) {
    handle = window.requestAnimationFrame(frame);
    if (document.hidden) return;
    const elapsed = Math.max((now - previous) / 1000, 0);
    previous = now;
    step(Math.min(elapsed, 0.25), now, elapsed);
  });
  return () => {
    document.removeEventListener("visibilitychange", reset);
    window.cancelAnimationFrame(handle);
  };
}
