# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: microphone-journeys.spec.ts >> Android uses the same recording setup and supports a movable recording dot
- Location: tests\playwright\microphone-journeys.spec.ts:232:3

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 568
Received:    828
```

# Page snapshot

```yaml
- generic [ref=e4]:
  - banner [ref=e6]:
    - link "Skip to content" [ref=e7] [cursor=pointer]:
      - /url: "#main-content"
    - generic [ref=e9]:
      - link "Test4Test home" [ref=e10] [cursor=pointer]:
        - /url: /
        - img [ref=e11]
        - generic [ref=e14]: Test4Test
      - button "Open navigation" [ref=e16] [cursor=pointer]:
        - img [ref=e17]
  - main [ref=e18]:
    - generic [ref=e20]:
      - generic [ref=e21]:
        - heading "Test session" [level=1] [ref=e22]
        - generic [ref=e23]:
          - generic [ref=e24]:
            - generic [ref=e25]:
              - generic [ref=e26]:
                - generic [ref=e27]: App link
                - link "palettepilot.app" [ref=e29] [cursor=pointer]:
                  - /url: https://palettepilot.app
                  - text: palettepilot.app
                  - img [ref=e30]
              - button "Report" [ref=e34] [cursor=pointer]:
                - img [ref=e35]
                - generic [ref=e37]: Report
            - generic [ref=e38]:
              - generic [ref=e39]: Tester instructions
              - list [ref=e40]:
                - listitem [ref=e41]: Create a board and inspect how easy it is to add references.
          - generic [ref=e42]:
            - generic [ref=e43]:
              - generic [ref=e44]: Recording live
              - generic [ref=e45]:
                - heading "Task 1 of 1" [level=2] [ref=e46]
                - paragraph [ref=e47]: Create a board and inspect how easy it is to add references.
              - generic [ref=e48]:
                - strong [ref=e49]: 00:00
                - generic [ref=e50]: elapsed
            - generic [ref=e51]:
              - link "Open website again" [ref=e52] [cursor=pointer]:
                - /url: https://palettepilot.app
                - text: Open website again
                - img [ref=e53]
              - button "Show floating recorder" [ref=e57] [cursor=pointer]
              - button "Finish recording" [ref=e58] [cursor=pointer]
          - status [ref=e59]:
            - img [ref=e60]
            - generic [ref=e63]: Recording live. Use the floating recorder to finish when you are done.
      - button "Recording in progress. Open recording controls" [active] [ref=e64]
      - generic [ref=e66]: Drag or use arrow keys to move the recording dot. Tap or press Enter to open recording controls.
      - status [ref=e67]: Recording continues with controls minimized.
```

# Test source

```ts
  212 |     Object.defineProperty(navigator, "mediaDevices", {
  213 |       configurable: true,
  214 |       value: {
  215 |         enumerateDevices: async () => [
  216 |           {
  217 |             deviceId: "test-microphone",
  218 |             groupId: "test-group",
  219 |             kind: "audioinput",
  220 |             label: "Test microphone",
  221 |             toJSON: () => ({}),
  222 |           },
  223 |         ],
  224 |         getDisplayMedia: async () => displayStream,
  225 |         getUserMedia: async () => microphoneStream,
  226 |       },
  227 |     });
  228 |   });
  229 | }
  230 | 
  231 | for (const platform of ["iPhone", "Android"]) {
  232 |   test(`${platform} uses the same recording setup and supports a movable recording dot`, async ({
  233 |     page,
  234 |   }, testInfo) => {
  235 |     await page.setViewportSize({ width: 390, height: 844 });
  236 |     await installMicrophoneFixture(page);
  237 |     await page.addInitScript((name) => {
  238 |       Object.defineProperty(navigator, "userAgent", {
  239 |         configurable: true,
  240 |         value: `Mozilla/5.0 (${name}) Mobile Safari/605.1.15`,
  241 |       });
  242 |       Object.defineProperty(navigator, "userAgentData", {
  243 |         configurable: true,
  244 |         value: { mobile: true, platform: name },
  245 |       });
  246 |       Object.defineProperty(window, "documentPictureInPicture", {
  247 |         configurable: true,
  248 |         value: undefined,
  249 |       });
  250 |     }, platform);
  251 |     await page.goto(
  252 |       "/test/submission-palette?ds-user=user-avery&ds-recording=1&ds-recording-upload=controlled",
  253 |     );
  254 |     await expect(page.getByRole("list", { name: "Recording setup" })).toBeVisible();
  255 |     await expect(page.getByText(/iOS recording|Android recording|Review task/)).toHaveCount(0);
  256 |     await page.screenshot({ path: testInfo.outputPath("setup-390.png"), fullPage: true });
  257 |     await page.getByRole("button", { name: "Enable microphone" }).click();
  258 |     await page.evaluate(() => {
  259 |       window.__testMicrophoneIsLoud = true;
  260 |     });
  261 |     await expect(page.getByRole("img", { name: "Microphone test passed" })).toBeVisible();
  262 |     await page.getByRole("button", { name: "Share screen" }).click();
  263 |     await page.getByRole("button", { name: "Get started" }).click();
  264 |     const controls = page.frameLocator('iframe[title="Floating recording controls"]');
  265 |     await controls.getByRole("button", { name: "Click here to start" }).click();
  266 |     await controls.getByRole("button", { name: "Start task" }).click();
  267 |     await expect.poll(() => page.evaluate(() => window.__testMediaRecorderStartCount)).toBe(1);
  268 |     const minimize = page.getByRole("button", { name: "Minimize recording controls" });
  269 |     await expect(minimize).toBeVisible();
  270 |     await page.screenshot({
  271 |       path: testInfo.outputPath("recording-expanded-390.png"),
  272 |       fullPage: true,
  273 |     });
  274 |     await minimize.click();
  275 |     const dot = page.getByRole("button", {
  276 |       name: "Recording in progress. Open recording controls",
  277 |     });
  278 |     await expect(dot).toBeFocused();
  279 |     const before = await dot.boundingBox();
  280 |     expect(before?.width).toBeGreaterThanOrEqual(44);
  281 |     await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
  282 |     await page.mouse.down();
  283 |     await page.mouse.move(40, 230, { steps: 8 });
  284 |     await page.mouse.up();
  285 |     await expect(dot).toBeVisible();
  286 |     const after = await dot.boundingBox();
  287 |     expect(after!.x).toBeLessThan(before!.x);
  288 |     expect(after!.y).toBeLessThan(before!.y);
  289 |     await dot.press("ArrowRight");
  290 |     expect((await dot.boundingBox())!.x).toBeGreaterThan(after!.x);
  291 |     await page.screenshot({ path: testInfo.outputPath("recording-dot-390.png"), fullPage: true });
  292 |     await expect
  293 |       .poll(() =>
  294 |         page.evaluate(() => ({
  295 |           start: window.__testMediaRecorderStartCount,
  296 |           pause: window.__testMediaRecorderPauseCount,
  297 |           stop: window.__testMediaRecorderStopCount,
  298 |         })),
  299 |       )
  300 |       .toEqual({ start: 1, pause: 0, stop: 0 });
  301 |     expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  302 |     await dot.click();
  303 |     await expect(minimize).toBeFocused();
  304 |     await page.getByRole("button", { name: "Move recorder to left edge" }).click();
  305 |     await minimize.click();
  306 |     expect((await dot.boundingBox())!.x).toBeLessThan(44);
  307 |     await dot.press("ArrowRight");
  308 |     await page.setViewportSize({ width: 320, height: 568 });
  309 |     const resized = await dot.boundingBox();
  310 |     expect(resized!.x).toBeGreaterThanOrEqual(0);
  311 |     expect(resized!.x + resized!.width).toBeLessThanOrEqual(320);
> 312 |     expect(resized!.y + resized!.height).toBeLessThanOrEqual(568);
      |                                          ^ Error: expect(received).toBeLessThanOrEqual(expected)
  313 |     await page.setViewportSize({ width: 1440, height: 900 });
  314 |     await expect(dot).toHaveCount(0);
  315 |     await expect(minimize).toHaveCount(0);
  316 |     await expect(controls.getByRole("button", { name: "Pause recording" })).toBeVisible();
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
```