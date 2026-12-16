import {createServer} from 'vite';
import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
process.env.VITE_DS_FIXTURES='1';
process.env.VITE_TEST_ACCOUNT_EMAIL='avery@demo.test4test.app';
process.env.VITE_SUPABASE_URL='';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='';
process.env.VITE_SUPABASE_ANON_KEY='';
const vite=await createServer({configFile:resolve('vite.config.ts'),server:{host:'127.0.0.1',port:4189,strictPort:true,watch:null}});
await vite.listen();
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
const result={};
try {
 await page.goto('http://127.0.0.1:4189/sign-in',{waitUntil:'networkidle'});
 result.fields=await page.evaluate(()=>{
   const input=document.querySelector('input[type=email]'),root=document.querySelector('#root>div'),original=root.className;
   input.style.transition='none';
   const rule=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}}).find(r=>r.selectorText?.includes('inputError'));
   const errorClass=rule.selectorText.match(/\.([^\s.,]+inputError[^\s.,]*)/)?.[1];
   const color=()=>getComputedStyle(input).borderColor;
   const r={rootClass:original,errorClass,normal:color()};input.focus();r.focused=color();input.blur();
   input.classList.add(errorClass);r.error=color();root.className='';r.canonicalError=color();input.classList.remove(errorClass);r.canonicalNormal=color();input.focus();r.canonicalFocused=color();root.className=original;return r;
 });
 await page.goto('http://127.0.0.1:4189/profile?ds-user=user-avery',{waitUntil:'networkidle'});
 await page.addStyleTag({content:'* { transition: none !important; }'});
 const danger=page.getByRole('button',{name:'Delete account',exact:true});
 result.danger={normal:await danger.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color}))};
 await danger.hover();result.danger.hover=await danger.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color}));
 await page.screenshot({path:resolve('artifacts/style-audit-2026-10-27/profile-danger-hover.png'),fullPage:true});
 await page.goto('http://127.0.0.1:4189/earn?ds-tester=unlocked',{waitUntil:'networkidle'});
 result.progress=await page.evaluate(()=>({webkitSelectorSupported:CSS.supports('selector(progress::-webkit-progress-value)'),mozSelectorSupported:CSS.supports('selector(progress::-moz-progress-bar)'),parsedValueRules:[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}}).filter(r=>r.selectorText?.includes('progress-value')).map(r=>r.cssText)}));
 await page.goto('http://127.0.0.1:4189/admin?ds-user=user-avery',{waitUntil:'networkidle'});
 await page.setViewportSize({width:320,height:720});
 result.adminOverflow=await page.evaluate(()=>[...document.querySelectorAll('main *')].map(e=>({text:e.textContent?.trim().slice(0,160),classes:e.className,w:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,scrollWidth:e.scrollWidth})).filter(e=>e.right>321||e.scrollWidth>e.w+2));
 await page.screenshot({path:resolve('artifacts/style-audit-2026-10-27/admin-320.png'),fullPage:true});
 writeFileSync('artifacts/style-audit-2026-10-27/probes.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
} finally {await browser.close();await vite.close();}
