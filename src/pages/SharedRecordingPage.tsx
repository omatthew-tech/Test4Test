import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Alert,
  Button,
  LoadingIndicator,
  Stack,
  Surface,
  VideoPlayer,
} from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { loadSharedRecording } from "../lib/recordingShare";
import { usePlaybackRecovery } from "./usePlaybackRecovery";
import styles from "./RecordingViewPage.module.css";

export function SharedRecordingPage() {
  const { hash } = useLocation();
  const [recording, setRecording] = useState<Awaited<
    ReturnType<typeof loadSharedRecording>
  > | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const reload = usePlaybackRecovery({
    sourceKey: hash,
    video: recording && !error ? video : null,
    expiresAt: recording?.expiresAt,
    renew: () => {
      setRecording(null);
      setRetry((value) => value + 1);
    },
    fail: setError,
  });

  useEffect(() => {
    let cancelled = false;
    setRecording(null);
    setError("");
    void loadSharedRecording(hash.slice(1))
      .then((value) => {
        if (!cancelled) setRecording(value);
      })
      .catch((reason) => {
        if (!cancelled)
          setError(reason instanceof Error ? reason.message : "This recording is unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, [hash, retry]);

  return (
    <AppShell eyebrowLabel={null} hideMemberChrome>
      <Stack className={styles.content} gap="xl">
        <header className={styles.recordingHeader}>
          <p className={styles.position}>Shared recording</p>
          <h1>{recording?.productName ?? "View recording"}</h1>
        </header>
        {error ? (
          <Alert tone="danger" title="Recording unavailable">
            <Stack gap="md">
              <p>{error}</p>
              <div>
                <Button onClick={reload}>Try again</Button>
              </div>
            </Stack>
          </Alert>
        ) : recording ? (
          <Surface className={styles.playerSurface} padding="none" tone="raised">
            <VideoPlayer
              label={`${recording.productName} recording`}
              src={recording.url || undefined}
              title={recording.fileName}
              videoRef={setVideo}
            />
          </Surface>
        ) : (
          <div className={styles.playerStatus}>
            <LoadingIndicator label="Loading recording" />
          </div>
        )}
      </Stack>
    </AppShell>
  );
}
