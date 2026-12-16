import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import { breakpoints } from "@test4test/design-system";

const narrowQuery = `(max-width: ${breakpoints["medium-max"]})`;
type Position = { x: number; y: number };

// Viewport layout only: recording never branches on an operating system or user agent.
export function useRecordingOverlay() {
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia(narrowQuery).matches);
  const [isOpen, setIsOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [dockLeft, setDockLeft] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const minimizeRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    start: Position;
    origin: Position;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const restoreFocusRef = useRef(false);

  const constrain = (next: Position) => {
    const size = dotRef.current?.querySelector("button")?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    return {
      x: Math.max(
        left,
        Math.min(next.x, left + (viewport?.width ?? window.innerWidth) - (size?.width ?? 0)),
      ),
      y: Math.max(
        top,
        Math.min(next.y, top + (viewport?.height ?? window.innerHeight) - (size?.height ?? 0)),
      ),
    };
  };

  useEffect(() => {
    const query = window.matchMedia(narrowQuery);
    const update = () => setIsNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!isNarrow) setMinimized(false);
  }, [isNarrow]);

  useEffect(() => {
    if (!isOpen || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    if (minimized) {
      setPosition((current) => (current ? constrain(current) : null));
      dotRef.current?.querySelector("button")?.focus();
    } else minimizeRef.current?.querySelector("button")?.focus();
  }, [isOpen, minimized]);

  useEffect(() => {
    const update = () => setPosition((current) => (current ? constrain(current) : null));
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || minimized) return;
    const frame = frameRef.current;
    const body = frame?.contentDocument?.body;
    if (!frame || !body) return;
    // Runtime measured content height; max-height in CSS keeps controls scrollable.
    let animationFrame = 0;
    const measure = () => {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        const root = body.firstElementChild;
        if (!root) return;
        const height = `${Math.ceil(root.getBoundingClientRect().height)}px`;
        if (frame.style.height !== height) frame.style.height = height;
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animationFrame);
    };
  }, [isOpen, minimized]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x: bounds.x, y: bounds.y },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.start.x;
    const dy = event.clientY - drag.start.y;
    // Ignore normal tap jitter; threshold scales with the accessible target.
    if (Math.hypot(dx, dy) > event.currentTarget.clientWidth / 8) drag.moved = true;
    if (drag.moved) setPosition(constrain({ x: drag.origin.x + dx, y: drag.origin.y + dy }));
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    suppressClickRef.current = dragRef.current.moved;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" || event.key === " ") suppressClickRef.current = false;
    const directions: Record<string, Position> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    setPosition(
      constrain({
        x: bounds.x + direction.x * bounds.width,
        y: bounds.y + direction.y * bounds.height,
      }),
    );
  };

  return {
    isNarrow,
    isOpen,
    minimized,
    position,
    dockLeft,
    frameRef,
    dotRef,
    minimizeRef,
    open: () => {
      setIsOpen(true);
      setMinimized(false);
    },
    close: () => {
      setIsOpen(false);
      setMinimized(false);
    },
    minimize: () => {
      restoreFocusRef.current = true;
      setMinimized(true);
    },
    restore: () => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      restoreFocusRef.current = true;
      setMinimized(false);
    },
    dock: () => {
      setDockLeft((left) => !left);
      setPosition(null);
    },
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: () => {
        dragRef.current = null;
        suppressClickRef.current = false;
      },
      onLostPointerCapture: () => {
        dragRef.current = null;
      },
      onKeyDown,
    },
  };
}
