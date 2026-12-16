import { createServer } from 'vite';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve('artifacts/style-fix-2026-10-27');
mkdirSync(out, { recursive: true });
process.env.VITE_DS_FIXTURES = '1';
process.env.VITE_TEST_ACCOUNT_EMAIL = 'avery@demo.test4test.app';
process.env.VITE_SUPABASE_URL = '';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = '';
process.env.VITE_SUPABASE_ANON_KEY = '';
const vite = await createServer({ configFile: resolve('vite.config.ts'), server: { host:'127.0.0.1', port:4188, strictPort:true, watch:null } });
await vite.listen();
const browser = await chromium.launch({headless:true});
const requestedRoutes = process.argv.slice(2);
const routes = JSON.parse(readFileSync('tests/playwright/route-states.json','utf8')).filter(r=>!r.redirectOnly && (!requestedRoutes.length || requestedRoutes.includes(r.name)));
const results = [];
try {
  for (const route of routes) {
    console.log('Inspecting '+route.name);
    const context = await browser.newContext({reducedMotion:'reduce'});
    await context.route(/https:\/\/[^/]*\.supabase\.co\//, r=>r.abort());
    const page = await context.newPage();
    const record = {name:route.name,path:route.path,viewports:[]};
    try {
      await page.setViewportSize({width:1440,height:900});
      await page.goto('http://127.0.0.1:4188'+route.path,{waitUntil:'networkidle',timeout:60000});
      await page.locator('main').waitFor({timeout:60000});
      await page.evaluate(()=>document.fonts.ready);
      for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
        await page.setViewportSize(viewport);
        await page.screenshot({path:resolve(out,`${route.name}-${viewport.width}.png`),fullPage:true,animations:'disabled'});
        const metrics = await page.evaluate(()=>{
          const visible = e=>!!(e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
          const info = e=>{
            const s=getComputedStyle(e), r=e.getBoundingClientRect();
            return {tag:e.tagName,text:(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\s+/g,' ').slice(0,75),classes:typeof e.className==='string'?e.className:'',x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),font:s.fontFamily,size:s.fontSize,line:s.lineHeight,weight:s.fontWeight,padding:s.padding,radius:s.borderRadius,bg:s.backgroundColor,color:s.color};
          };
          return {scrollWidth:document.documentElement.scrollWidth,headings:[...document.querySelectorAll('main h1,main h2,main h3')].filter(visible).map(info),controls:[...document.querySelectorAll('main button, main a,main input,main select,main textarea')].filter(visible).map(info)};
        });
        const axe = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
        record.viewports.push({width:viewport.width,...metrics,violations:axe.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,html:n.html}))}))});
      }
      await page.setViewportSize({width:320,height:720});
      record.reflow320 = await page.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
    } catch(error) {record.error=String(error);}
    results.push(record);
    writeFileSync(resolve(out,requestedRoutes.length ? 'targeted-results.json' : 'results.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify({name:record.name,error:record.error,violations:record.viewports.map(v=>({width:v.width,ids:v.violations.map(x=>x.id)})),reflow320:record.reflow320}));
    await context.close();
  }
} finally { await browser.close(); await vite.close(); }
