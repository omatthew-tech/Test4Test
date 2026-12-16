import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Cluster, LoadingIndicator, Stack } from "@test4test/design-system";
import styles from "./preview.module.css";

// The preview now exercises the production component, including its shared cache.
function LoadingPreview() {
  const [paused, setPaused] = useState(false);
  const [complete, setComplete] = useState(false);
  return (
    <div className={styles.preview}>
      <main className={styles.stage}>
        <h1 className="ds-sr-only">Loading animation preview</h1>
        <LoadingIndicator
          className={styles.loading}
          paused={paused || complete}
          label={complete ? "Ready to go." : "Loading page…"}
        />
      </main>
      <footer className={styles.controls} aria-label="Loading preview controls">
        <Stack gap="sm" className={styles.controlsContent}>
          <p className={styles.caption}>Test4Test · Loading preview</p>
          <Cluster className={styles.buttons}>
            <Button
              variant="secondary"
              disabled={complete}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? "Resume animation" : "Pause animation"}
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                setComplete((value) => !value);
                setPaused(false);
              }}
            >
              {complete ? "Replay loading" : "Finish preview"}
            </Button>
          </Cluster>
          <p className={styles.motionNote}>Your reduced-motion preference is respected.</p>
        </Stack>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<LoadingPreview />);
