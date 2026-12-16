# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: microphone-journeys.spec.ts >> upload confirmation and saved-recording dropdown at 1440
- Location: tests\playwright\microphone-journeys.spec.ts:377:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false

Call Log:
- Timeout 5000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e4]:
    - banner [ref=e6]:
      - link "Skip to content" [ref=e7] [cursor=pointer]:
        - /url: "#main-content"
      - generic [ref=e9]:
        - link "Test4Test home" [ref=e10] [cursor=pointer]:
          - /url: /
          - img [ref=e11]
          - generic [ref=e14]: Test4Test
        - navigation "Primary" [ref=e15]:
          - link "Earn" [ref=e16] [cursor=pointer]:
            - /url: /earn
          - link "Share" [ref=e17] [cursor=pointer]:
            - /url: /share
          - link "Feedback" [ref=e18] [cursor=pointer]:
            - /url: /analytics
        - button "Profile menu" [ref=e21] [cursor=pointer]:
          - img [ref=e22]
    - main [ref=e25]:
      - generic [ref=e28]:
        - heading "Test session" [level=1] [ref=e29]
        - generic [ref=e30]:
          - generic [ref=e31]:
            - generic [ref=e32]:
              - generic [ref=e33]:
                - generic [ref=e34]: App link
                - link "palettepilot.app" [ref=e36] [cursor=pointer]:
                  - /url: https://palettepilot.app
                  - text: palettepilot.app
                  - img [ref=e37]
              - button "Report" [ref=e41] [cursor=pointer]:
                - img [ref=e42]
                - generic [ref=e44]: Report
            - generic [ref=e45]:
              - generic [ref=e46]: Tester instructions
              - list [ref=e47]:
                - listitem [ref=e48]: Create a board and inspect how easy it is to add references.
          - generic [ref=e49]:
            - generic [ref=e50]:
              - generic [ref=e51]: Uploading recording
              - heading "Uploading your browser recording" [level=2] [ref=e52]
              - paragraph [ref=e53]: Stay on this page while Test4Test saves the screen recording automatically.
            - generic [ref=e54]:
              - generic [ref=e55]: Confirming recording is saved
              - paragraph [ref=e57]: All recording data sent. Waiting for storage confirmation before you can submit.
              - generic [ref=e58]:
                - generic [ref=e59]:
                  - generic [ref=e60]: Recording upload
                  - generic [ref=e61]: 100%
                - progressbar "Recording upload" [ref=e62]: 100%
            - group [ref=e63]:
              - generic "Already recorded?" [active] [ref=e64] [cursor=pointer]:
                - generic [ref=e65]: Already recorded?
                - img [ref=e66]
              - generic [ref=e68]:
                - generic [ref=e69]:
                  - strong [ref=e70]: Already have a saved recording?
                  - generic [ref=e71]: If you downloaded a backup after a failed upload, attach it here and submit without recording again.
                - generic [ref=e72]:
                  - generic [ref=e73]: Upload saved recording
                  - button "Upload saved recording" [disabled] [ref=e74]
                  - generic [ref=e75]: "Accepted: MP4, MOV, or WEBM up to 1 GB."
            - button "Download backup" [ref=e76] [cursor=pointer]
  - iframe [ref=e77]:
    - region "Uploading recording" [ref=f2e3]:
      - generic [ref=f2e6]: Uploading recording
      - generic [ref=f2e7]:
        - paragraph [ref=f2e8]: Keep this window open while Test4Test saves your recording.
        - generic "Recording upload in progress" [ref=f2e9]
        - generic [ref=f2e11]:
          - generic [ref=f2e12]: Confirming recording is saved
          - generic [ref=f2e13]: All recording data sent. Waiting for storage confirmation before you can submit.
      - group [ref=f2e14]:
        - generic "Experiencing an error?" [ref=f2e15] [cursor=pointer]:
          - generic [ref=f2e16]: Experiencing an error?
          - img [ref=f2e17]
      - generic [ref=f2e19]:
        - button "Delete and re-record" [disabled] [ref=f2e20]:
          - img [ref=f2e21]
          - text: Delete and re-record
        - button "Submit test" [disabled] [ref=f2e25]
```

# Test source

```ts
  317 |     await page.setViewportSize({ width: 390, height: 844 });
  318 |     await minimize.click();
  319 |     await page.evaluate(() => window.__testEndScreenShare());
  320 |     await expect(dot).toHaveCount(0);
  321 |     await expect(controls.getByRole("region", { name: "Uploading recording" })).toBeVisible();
  322 |     await expect.poll(() => page.evaluate(() => window.__testMediaRecorderStopCount)).toBe(1);
  323 |     await page.evaluate(() => window.__testRecordingUploadControl?.succeed());
  324 |     await expect(page.getByRole("heading", { name: "RECORDING UPLOADED" })).toBeVisible();
  325 |     await expect(page.getByRole("complementary", { name: "Floating recorder" })).toBeHidden();
  326 |   });
  327 | }
  328 | 
  329 | test("unsupported screen capture keeps the common setup and offers saved upload", async ({
  330 |   page,
  331 | }) => {
  332 |   await page.setViewportSize({ width: 390, height: 844 });
  333 |   await installMicrophoneFixture(page);
  334 |   await page.addInitScript(() => {
  335 |     Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined });
  336 |   });
  337 |   await page.goto("/test/submission-palette?ds-user=user-avery&ds-recording=1");
  338 |   await page.getByRole("button", { name: "Enable microphone" }).click();
  339 |   await page.evaluate(() => {
  340 |     window.__testMicrophoneIsLoud = true;
  341 |   });
  342 |   await expect(page.getByRole("img", { name: "Microphone test passed" })).toBeVisible();
  343 |   await page.getByRole("button", { name: "Share screen" }).click();
  344 |   await expect(page.getByText(/This browser does not support screen recording/)).toBeVisible();
  345 |   await expect(page.getByLabel("Upload saved recording")).toBeVisible();
  346 |   await expect(page.getByRole("button", { name: "Get started" })).toBeDisabled();
  347 |   await expect(
  348 |     page.getByRole("button", { name: "Recording in progress. Open recording controls" }),
  349 |   ).toHaveCount(0);
  350 | });
  351 | 
  352 | async function startAndFinishNativeRecording(page: Page) {
  353 |   await page.getByRole("button", { name: "Enable microphone" }).click();
  354 |   await page.evaluate(() => {
  355 |     window.__testMicrophoneIsLoud = true;
  356 |   });
  357 |   await expect(page.getByRole("img", { name: "Microphone test passed" })).toBeVisible();
  358 |   await page.getByRole("button", { name: "Share screen" }).click();
  359 |   await page.getByRole("button", { name: "Get started" }).click();
  360 |   await page.evaluate(() => {
  361 |     window.__testRecordingPipDocument?.getElementById("recording-pip-start")?.click();
  362 |   });
  363 |   await page.evaluate(() => {
  364 |     window.__testRecordingPipDocument?.getElementById("recording-pip-start-task")?.click();
  365 |   });
  366 |   await expect.poll(() => page.evaluate(() => window.__testMediaRecorderStartCount)).toBe(1);
  367 |   await page.evaluate(() => {
  368 |     window.__testRecordingPipDocument?.getElementById("recording-pip-finish")?.click();
  369 |   });
  370 |   await expect.poll(() => page.evaluate(() => window.__testMediaRecorderStopCount)).toBe(1);
  371 | }
  372 | 
  373 | for (const viewport of [
  374 |   { width: 390, height: 844 },
  375 |   { width: 1440, height: 900 },
  376 | ]) {
  377 |   test(`upload confirmation and saved-recording dropdown at ${viewport.width}`, async ({
  378 |     page,
  379 |   }, testInfo) => {
  380 |     await page.setViewportSize(viewport);
  381 |     await installMicrophoneFixture(page);
  382 |     await page.goto(
  383 |       "/test/submission-palette?ds-user=user-avery&ds-recording=1&ds-recording-upload=controlled",
  384 |     );
  385 |     await startAndFinishNativeRecording(page);
  386 |     await expect
  387 |       .poll(() => page.evaluate(() => Boolean(window.__testRecordingUploadControl)))
  388 |       .toBe(true);
  389 |     await page.evaluate(() => window.__testRecordingUploadControl?.setProgress(100, "finalizing"));
  390 |     await expect(page.getByText("Confirming recording is saved", { exact: true })).toBeVisible();
  391 |     const disclosure = page.locator("summary").filter({ hasText: "Already recorded?" });
  392 |     await disclosure.press("Enter");
  393 |     await expect(page.getByLabel("Upload saved recording")).toBeVisible();
  394 |     await expect(page.getByLabel("Upload saved recording")).toBeDisabled();
  395 |     await expect(page.getByRole("button", { name: "Download backup", exact: true })).toBeEnabled();
  396 |     await expect
  397 |       .poll(() =>
  398 |         page.evaluate(() => ({
  399 |           status: window.__testRecordingPipDocument?.getElementById("recording-pip-upload-status")
  400 |             ?.textContent,
  401 |           enabledSubmit: Boolean(
  402 |             window.__testRecordingPipDocument?.querySelector(
  403 |               "button:not(:disabled)#recording-pip-submit",
  404 |             ),
  405 |           ),
  406 |         })),
  407 |       )
  408 |       .toEqual({ status: "Confirming recording is saved", enabledSubmit: false });
  409 |     await expect
  410 |       .poll(() =>
  411 |         page.evaluate(
  412 |           () =>
  413 |             (window.__testRecordingPipDocument?.documentElement.scrollHeight ?? 0) <=
  414 |             (window.__testRecordingPipDocument?.defaultView?.innerHeight ?? 0),
  415 |         ),
  416 |       )
> 417 |       .toBe(true);
      |        ^ Error: expect(received).toBe(expected) // Object.is equality
  418 |     await expect(disclosure).toBeFocused();
  419 |     expect(
  420 |       await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  421 |     ).toBe(true);
  422 |     const accessibility = await new AxeBuilder({ page }).include(".test-layout").analyze();
  423 |     expect(accessibility.violations).toEqual([]);
  424 |     await page.screenshot({
  425 |       path: testInfo.outputPath(`upload-confirmation-${viewport.width}.png`),
  426 |       fullPage: true,
  427 |     });
  428 |     await page.evaluate(() => window.__testRecordingUploadControl?.succeed());
  429 |     await expect(page.getByRole("button", { name: "Submit test", exact: true })).toBeEnabled();
  430 |   });
  431 | 
  432 |   for (const revision of [false, true]) {
  433 |     test(`recording-only ${revision ? "revision" : "legacy test"} unlocks submit without answers at ${viewport.width}`, async ({
  434 |       page,
  435 |     }) => {
  436 |       await page.setViewportSize(viewport);
  437 |       await installMicrophoneFixture(page);
  438 |       const path = revision
  439 |         ? "/submissions/response-palette-1/revise?ds-revision=1"
  440 |         : "/test/submission-palette?legacy=1";
  441 |       await page.goto(`${path}&ds-user=user-avery&ds-recording-upload=controlled`);
  442 |       await startAndFinishNativeRecording(page);
  443 |       await expect
  444 |         .poll(() => page.evaluate(() => Boolean(window.__testRecordingUploadControl)))
  445 |         .toBe(true);
  446 |       await page.evaluate(() => window.__testRecordingUploadControl?.succeed());
  447 |       const label = revision ? "Submit revised recording" : "Submit test";
  448 |       await expect(page.getByRole("button", { name: label, exact: true })).toBeEnabled();
  449 |       await expect(
  450 |         page.getByPlaceholder("Add a thoughtful answer with enough detail to be genuinely useful."),
  451 |       ).toHaveCount(0);
  452 |       await expect(page.locator(".test-session__questions")).toHaveCount(0);
  453 |       if (viewport.width === 390) {
  454 |         await expect(page.getByRole("complementary", { name: "Floating recorder" })).toBeHidden();
  455 |       } else
  456 |         await expect
  457 |           .poll(() =>
  458 |             page.evaluate(
  459 |               () =>
  460 |                 (
  461 |                   window.__testRecordingPipDocument?.getElementById(
  462 |                     "recording-pip-submit",
  463 |                   ) as HTMLButtonElement
  464 |                 )?.disabled,
  465 |             ),
  466 |           )
  467 |           .toBe(false);
  468 |       await page.reload();
  469 |       await expect(page.getByRole("button", { name: label, exact: true })).toBeEnabled();
  470 |     });
  471 |   }
  472 | }
  473 | 
  474 | test("floating recorder starts, pauses, resumes, and finalizes capture", async ({ page }) => {
  475 |   await page.setViewportSize({ width: 1440, height: 900 });
  476 |   await installMicrophoneFixture(page);
  477 |   await page.goto("/test/submission-palette?ds-user=user-avery&ds-recording=1");
  478 | 
  479 |   const getStarted = page.getByRole("button", { name: "Get started" });
  480 |   await expect(getStarted).toBeDisabled();
  481 | 
  482 |   await page.getByRole("button", { name: "Enable microphone" }).click();
  483 |   await page.evaluate(() => {
  484 |     window.__testMicrophoneIsLoud = true;
  485 |   });
  486 |   await expect(page.getByRole("img", { name: "Microphone test passed" })).toBeVisible();
  487 |   await page.getByRole("button", { name: "Share screen" }).click();
  488 |   await expect(getStarted).toBeEnabled();
  489 | 
  490 |   const recordingCard = page.locator(".recording-phase-card");
  491 |   await getStarted.click();
  492 |   await expect.poll(() => page.evaluate(() => window.__testMediaRecorderStartCount)).toBe(0);
  493 |   await expect(page.getByRole("heading", { name: "Your test is recording" })).toHaveCount(0);
  494 |   await expect
  495 |     .poll(() =>
  496 |       page.evaluate(() => ({
  497 |         finishButton:
  498 |           window.__testRecordingPipDocument?.getElementById("recording-pip-finish")?.textContent ??
  499 |           null,
  500 |         startButton: window.__testRecordingPipDocument
  501 |           ?.getElementById("recording-pip-start")
  502 |           ?.textContent?.trim(),
  503 |         startButtonArrow: Boolean(
  504 |           window.__testRecordingPipDocument
  505 |             ?.getElementById("recording-pip-start")
  506 |             ?.querySelector('svg[aria-hidden="true"]'),
  507 |         ),
  508 |         title: window.__testRecordingPipDocument?.title,
  509 |       })),
  510 |     )
  511 |     .toEqual({
  512 |       finishButton: null,
  513 |       startButton: "Click here to start",
  514 |       startButtonArrow: false,
  515 |       title: "Ready to record",
  516 |     });
  517 | 
```