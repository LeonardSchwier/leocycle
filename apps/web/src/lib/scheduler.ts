export function after(milliseconds: number, run: () => void): () => void {
  const handle = window.setTimeout(run, milliseconds);
  return () => window.clearTimeout(handle);
}

export function every(milliseconds: number, run: () => void): () => void {
  const handle = window.setInterval(run, milliseconds);
  return () => window.clearInterval(handle);
}

export function frameLoop(step: (seconds: number, now: number) => void): () => void {
  let previous = performance.now();
  let handle = window.requestAnimationFrame(function frame(now) {
    handle = window.requestAnimationFrame(frame);
    const seconds = Math.min((now - previous) / 1000, 0.25);
    previous = now;
    step(Math.max(seconds, 0), now);
  });
  return () => window.cancelAnimationFrame(handle);
}
