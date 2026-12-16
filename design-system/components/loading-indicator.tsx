import { useEffect, useId, useRef, type HTMLAttributes, type ReactNode } from "react";
import { animateLoadingPath, initialLoadingPath } from "./loading-motion";
import styles from "./loading-indicator.module.css";

export interface LoadingIndicatorProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  label?: string;
  description?: ReactNode;
  variant?: "page" | "section";
  paused?: boolean;
}

export function LoadingIndicator({
  label,
  description,
  variant = "section",
  paused = false,
  className = "",
  ...props
}: LoadingIndicatorProps) {
  const arrowId = useId();
  const pathRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const path = pathRef.current;
    if (!path || paused || typeof window.matchMedia !== "function") return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const token = getComputedStyle(path)
      .getPropertyValue("--ds-semantic-motion-interaction-duration")
      .trim();
    // brand-loading-motion: the approved circuit uses sixteen feedback beats.
    const duration = parseFloat(token) * (token.endsWith("ms") ? 1 : 1000) * 16;
    if (!Number.isFinite(duration) || duration <= 0) return;
    let visible = typeof IntersectionObserver === "undefined";
    let stop: (() => void) | undefined;
    const sync = () => {
      const shouldAnimate = visible && !document.hidden && !preference.matches;
      if (shouldAnimate && !stop) stop = animateLoadingPath(path, duration);
      if (!shouldAnimate && stop) {
        stop();
        stop = undefined;
      }
      if (preference.matches) path.setAttribute("d", initialLoadingPath);
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          });
    observer?.observe(path.ownerSVGElement!);
    sync();
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop?.();
      observer?.disconnect();
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [paused]);

  return (
    <div
      {...props}
      className={`${styles.indicator} ${variant === "page" ? styles.page : ""} ${className}`.trim()}
      data-loading-indicator={variant}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={label || "Loading page…"}
    >
      <svg
        className={styles.mark}
        viewBox="85 98 854 793"
        aria-hidden="true"
        focusable="false"
        data-loading-loop="true"
      >
        <path ref={pathRef} id={arrowId} d={initialLoadingPath} fill="currentColor" />
        <use href={`#${arrowId}`} transform="rotate(180 512 494.5)" />
      </svg>
      {label || description ? (
        <div className={styles.copy}>
          {label ? <p className={styles.label}>{label}</p> : null}
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
