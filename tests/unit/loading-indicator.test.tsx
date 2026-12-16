import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Profiler } from "react";
import { LoadingIndicator } from "@test4test/design-system";

let nextFrame = 0;
let frames: Map<number, FrameRequestCallback>;
let preference: EventTarget & { matches: boolean };
let observers: Array<{
  notify: IntersectionObserverCallback;
  element?: Element;
  disconnect: () => void;
}>;

beforeEach(() => {
  frames = new Map();
  observers = [];
  preference = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => preference);
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "120ms" }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = ++nextFrame;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      entry: (typeof observers)[number];
      constructor(notify: IntersectionObserverCallback) {
        this.entry = { notify, disconnect: vi.fn() };
        observers.push(this.entry);
      }
      observe(element: Element) {
        this.entry.element = element;
      }
      disconnect() {
        this.entry.disconnect();
      }
    },
  );
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function visible(index: number, isIntersecting: boolean) {
  act(() =>
    observers[index].notify(
      [{ isIntersecting } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
}

function tick(time: number) {
  const callbacks = [...frames.values()];
  frames.clear();
  act(() => callbacks.forEach((callback) => callback(time)));
}

it("shows only the mark for page transitions and preserves explicit sign-in text", () => {
  const { rerender } = render(<LoadingIndicator variant="page" />);
  const status = screen.getByRole("status", { name: "Loading page…" });
  expect(status.textContent).toBe("");
  expect(status.querySelector("svg")).not.toBeNull();
  expect(status.getAttribute("aria-live")).toBe("polite");

  rerender(<LoadingIndicator variant="page" label="Signing you in" />);
  expect(screen.getByRole("status", { name: "Signing you in" }).textContent).toBe("Signing you in");
});

it("keeps a named status visible with a decorative SVG and no focus targets", () => {
  const { container } = render(
    <LoadingIndicator label="Loading tests" description="Preparing available tests." paused />,
  );
  expect(screen.getByRole("status", { name: "Loading tests" }).textContent).toContain(
    "Preparing available tests.",
  );
  expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(container.querySelector("button, a, [tabindex]")).toBeNull();
  expect(frames.size).toBe(0);
});

it("shares one scheduler and updates SVG geometry without React renders", () => {
  const commits = vi.fn();
  const { container, unmount } = render(
    <Profiler id="loading" onRender={commits}>
      <LoadingIndicator label="First" />
      <LoadingIndicator label="Second" />
    </Profiler>,
  );
  const commitCount = commits.mock.calls.length;
  expect(frames.size).toBe(0);
  visible(0, true);
  visible(1, true);
  expect(frames.size).toBe(1);
  const paths = container.querySelectorAll("path");
  tick(100);
  const previous = paths[0].getAttribute("d");
  tick(148);
  expect(paths[0].getAttribute("d")).not.toBe(previous);
  expect(paths[1].getAttribute("d")).toBe(paths[0].getAttribute("d"));
  expect(container.querySelectorAll("use")[0].getAttribute("href")).not.toBe(
    container.querySelectorAll("use")[1].getAttribute("href"),
  );
  expect(commits.mock.calls.length).toBe(commitCount);
  unmount();
  expect(frames.size).toBe(0);
  observers.forEach((observer) => expect(observer.disconnect).toHaveBeenCalledOnce());
});

it("stops offscreen and in hidden tabs, and resets to a static mark for reduced motion", () => {
  const { container } = render(<LoadingIndicator />);
  const initialLoadingPath = container.querySelector("path")?.getAttribute("d");
  visible(0, true);
  tick(200);
  tick(250);
  visible(0, false);
  expect(frames.size).toBe(0);
  visible(0, true);
  expect(frames.size).toBe(1);
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(frames.size).toBe(0);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(frames.size).toBe(1);
  act(() => {
    preference.matches = true;
    preference.dispatchEvent(new Event("change"));
  });
  expect(frames.size).toBe(0);
  expect(container.querySelector("path")?.getAttribute("d")).toBe(initialLoadingPath);
  expect(screen.getByRole("status", { name: "Loading page…" }).textContent).toBe("");
});

it("does not schedule motion when reduced motion is already enabled, or after pausing", () => {
  preference.matches = true;
  const { rerender } = render(<LoadingIndicator />);
  visible(0, true);
  expect(frames.size).toBe(0);
  act(() => {
    preference.matches = false;
    preference.dispatchEvent(new Event("change"));
  });
  expect(frames.size).toBe(1);
  rerender(<LoadingIndicator paused />);
  expect(frames.size).toBe(0);
});

it("reuses a bounded set of valid SVG frames over repeated circuits", () => {
  const { container } = render(<LoadingIndicator />);
  visible(0, true);
  const path = container.querySelector("path")!;
  const paths = new Set<string>();
  tick(0);
  for (let frame = 1; frame <= 240; frame += 1) {
    tick(frame * 16);
    const geometry = path.getAttribute("d")!;
    paths.add(geometry);
    expect(geometry).not.toContain("NaN");
    expect((geometry.match(/M/g) ?? []).length).toBe(1);
    expect(geometry.endsWith("Z")).toBe(true);
  }
  expect(paths.size).toBeGreaterThan(30);
  expect(paths.size).toBeLessThanOrEqual(60);
  expect(container.querySelector("use")?.getAttribute("transform")).toBe("rotate(180 512 494.5)");
});
