import { useEffect, useEffectEvent, useRef } from "react";

interface ResumePoint {
  time: number;
  playing: boolean;
  muted: boolean;
  volume: number;
  rate: number;
}

interface RecoveryOptions {
  sourceKey: string;
  video: HTMLVideoElement | null;
  expiresAt?: number;
  renew: () => void;
  fail: (message: string) => void;
}

// Refresh only when a new request may be needed. Replacing a healthy stream on
// a five-minute timer would interrupt playback and discard buffered data.
export function usePlaybackRecovery({ sourceKey, video, expiresAt, renew, fail }: RecoveryOptions) {
  const resume = useRef<ResumePoint | null>(null);
  const attempted = useRef(false);
  const reconnect = useRef(false);
  const renewSource = useEffectEvent(renew);
  const showError = useEffectEvent(fail);

  useEffect(() => {
    resume.current = null;
    attempted.current = false;
    reconnect.current = false;
    const onOnline = () => {
      if (!reconnect.current) return;
      reconnect.current = false;
      attempted.current = true;
      renewSource();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [sourceKey]);

  useEffect(() => {
    if (!video) return;
    let handled = false;
    let playing = !video.paused;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let progressFrom = video.currentTime;
    const stopTimer = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const recover = (reason: "expired" | "error" | "stalled") => {
      if (handled) return;
      handled = true;
      stopTimer();
      const code = video.error?.code;
      if (reason !== "expired") {
        // Keep signed URLs, share tokens, identifiers and browser error messages private.
        console.warn("Recording playback interrupted", {
          reason,
          code,
          readyState: video.readyState,
          networkState: video.networkState,
          seconds: Math.floor(video.currentTime),
        });
      }
      resume.current ??= {
        time: video.currentTime,
        playing: playing || !video.paused,
        muted: video.muted,
        volume: video.volume,
        rate: video.playbackRate,
      };
      if (code === 3) {
        showError(
          "Your browser could not decode this recording. Try another browser or reload the video.",
        );
      } else if (!navigator.onLine && !attempted.current) {
        reconnect.current = true;
        showError("You’re offline. Playback will retry when you reconnect.");
      } else if (attempted.current || code === 1) {
        showError(
          code === 4
            ? "Your browser could not open this video. Try another browser or reload the video."
            : "Playback was interrupted. Check your connection and reload the video.",
        );
      } else {
        attempted.current = true;
        renewSource();
      }
    };
    const restore = () => {
      const saved = resume.current;
      if (!saved || handled) return;
      resume.current = null;
      video.muted = saved.muted;
      video.volume = saved.volume;
      video.playbackRate = saved.rate;
      if (saved.time > 0) {
        video.currentTime =
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.min(saved.time, video.duration)
            : saved.time;
      }
      progressFrom = video.currentTime;
      // A browser may require another user gesture. Keep the play button usable.
      if (saved.playing) void video.play()?.catch(() => {});
    };
    const expired = () => expiresAt !== undefined && Date.now() >= expiresAt;
    const onPlay = () => {
      playing = true;
      if (expired()) recover("expired");
    };
    const onPause = () => {
      if (!video.error) playing = false;
      stopTimer();
    };
    const onSeek = () => {
      progressFrom = video.currentTime;
      if (expired()) recover("expired");
    };
    const onProgress = () => {
      if (!video.paused && !video.seeking && video.currentTime - progressFrom >= 10) {
        // Allow another recovery only after sustained successful playback.
        attempted.current = false;
      }
    };
    const onWaiting = () => {
      if (video.paused || handled || timer !== undefined) return;
      const position = video.currentTime;
      timer = setTimeout(() => {
        timer = undefined;
        if (!video.paused && !video.ended && video.currentTime === position) recover("stalled");
      }, 15_000);
    };
    const onError = () => recover("error");
    const handlers = {
      loadedmetadata: restore,
      play: onPlay,
      pause: onPause,
      seeking: onSeek,
      timeupdate: onProgress,
      waiting: onWaiting,
      stalled: onWaiting,
      playing: stopTimer,
      error: onError,
    };
    for (const [event, handler] of Object.entries(handlers)) video.addEventListener(event, handler);
    if (video.error) onError();
    else if (video.readyState >= 1) restore();
    return () => {
      stopTimer();
      for (const [event, handler] of Object.entries(handlers))
        video.removeEventListener(event, handler);
    };
  }, [video, expiresAt, sourceKey]);

  return () => {
    attempted.current = false;
    reconnect.current = false;
    renew();
  };
}
