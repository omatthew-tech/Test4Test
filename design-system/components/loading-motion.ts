import { loadingArrowPath } from "./loading-geometry";

// Two identical opposing arrows repeat visually after half a circuit. Cache only
// that half, lazily, at 62.5 frames/second for the approved 1920 ms full circuit.
// The bounded cache survives SPA navigation; no storage or media requests occur.
const halfFrames = 60;
const paths: Array<string | undefined> = new Array(halfFrames);
export const initialLoadingPath = loadingArrowPath(0);
paths[0] = initialLoadingPath;

interface Subscriber {
  duration: number;
  lastFrame: number;
}

const subscribers = new Map<SVGPathElement, Subscriber>();
let request = 0;
let previousTime: number | undefined;
let elapsed = 0;

function paint(path: SVGPathElement, subscriber: Subscriber) {
  const index = Math.floor((elapsed / subscriber.duration) * halfFrames * 2) % halfFrames;
  if (index === subscriber.lastFrame) return;
  const geometry = (paths[index] ??= loadingArrowPath(index / (halfFrames * 2)));
  path.setAttribute("d", geometry);
  subscriber.lastFrame = index;
}

function tick(time: number) {
  if (previousTime !== undefined) elapsed += time - previousTime;
  previousTime = time;
  subscribers.forEach((subscriber, path) => paint(path, subscriber));
  request = requestAnimationFrame(tick);
}

export function animateLoadingPath(path: SVGPathElement, duration: number) {
  const subscriber = { duration, lastFrame: -1 };
  subscribers.set(path, subscriber);
  paint(path, subscriber);
  if (!request) request = requestAnimationFrame(tick);

  return () => {
    subscribers.delete(path);
    if (subscribers.size === 0) {
      cancelAnimationFrame(request);
      request = 0;
      previousTime = undefined;
    }
  };
}
