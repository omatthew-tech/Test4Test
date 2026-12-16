import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const source = readFileSync('tests/playwright/microphone-journeys.spec.ts', 'utf8');
const fixture = source.slice(source.indexOf('async function installMicrophoneFixture'), source.indexOf('async function startAndFinishNativeRecording'));
const compiled = ts.transpileModule(`${fixture}\nexport { installMicrophoneFixture };`, {compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}}).outputText;
const {installMicrophoneFixture} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
process.env.VITE_DS_FIXTURES='1';
process.env.VITE_TEST_ACCOUNT_EMAIL='avery@demo.test4test.app';
process.env.VITE_SUPABASE_URL='';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='';
process.env.VITE_SUPABASE_ANON_KEY='';
const server=await createServer({configFile:resolve('vite.config.ts'),server:{host:'127.0.0.1',port:4192,strictPort:true,watch:null}});
await server.listen();
const browser=await chromium.launch();
const metrics=[];
try {
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 await installMicrophoneFixture(page);
 await page.goto('http://127.0.0.1:4192/test/submission-palette?ds-user=user-avery&ds-recording=1&ds-recording-upload=controlled');
 await page.getByRole('button',{name:'Enable microphone'}).click();
 await page.evaluate(()=>window.__testMicrophoneIsLoud=true);
 await page.getByRole('img',{name:'Microphone test passed'}).waitFor();
 await page.getByRole('button',{name:'Share screen'}).click();
 await page.getByRole('button',{name:'Get started'}).click();
 const frame=page.locator('iframe[title="Test recording controls"]');
 await frame.evaluate(e=>{e.style.left='12px';e.style.top='12px';e.style.zIndex='9999';});
 const pip=page.frameLocator('iframe[title="Test recording controls"]');
 async function capture(name){
  await pip.locator('.recording-pip').waitFor();
  await page.evaluate(()=>window.__testRecordingPipDocument.fonts.ready);
  await frame.screenshot({path:resolve('artifacts/style-fix-2026-10-27',`pip-${name}.png`)});
  metrics.push(await page.evaluate(name=>{const d=window.__testRecordingPipDocument,w=d.defaultView;return {name,width:d.documentElement.clientWidth,scrollWidth:d.documentElement.scrollWidth,height:d.documentElement.clientHeight,scrollHeight:d.documentElement.scrollHeight,controls:[...d.querySelectorAll('button')].map(e=>{const r=e.getBoundingClientRect(),s=w.getComputedStyle(e);return {text:e.textContent.trim(),width:r.width,height:r.height,font:s.fontFamily,size:s.fontSize,radius:s.borderRadius};})};},name));
 }
 await capture('ready');
 await pip.locator('#recording-pip-start').click();
 await capture('task-ready');
 await pip.locator('#recording-pip-start-task').click();
 await capture('live');
 await pip.locator('#recording-pip-pause').click();
 await capture('paused');
 await pip.locator('#recording-pip-resume').click();
 await pip.locator('#recording-pip-finish').click();
 await pip.locator('#recording-pip-upload-recovery-summary').waitFor();
 await capture('uploading');
 await pip.locator('#recording-pip-upload-recovery-summary').click();
 await capture('recovery');
 await page.evaluate(()=>window.__testRecordingUploadControl.succeed());
 await pip.getByRole('button',{name:'Earn credits'}).waitFor().catch(()=>{});
 await capture('uploaded');
 writeFileSync('artifacts/style-fix-2026-10-27/pip-metrics.json',JSON.stringify(metrics,null,2));
 console.log(JSON.stringify(metrics));
}finally{await browser.close();await server.close();}
