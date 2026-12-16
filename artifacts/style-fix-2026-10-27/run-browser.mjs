import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
process.env.VITE_DS_FIXTURES='1';
process.env.VITE_TEST_ACCOUNT_EMAIL='avery@demo.test4test.app';
process.env.VITE_SUPABASE_URL='';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='';
process.env.VITE_SUPABASE_ANON_KEY='';
const server=await createServer({configFile:resolve('vite.config.ts'),server:{host:'127.0.0.1',port:4190,strictPort:true,watch:null}});
await server.listen();
try {
 process.exitCode=await new Promise((resolveExit,reject)=>{
  const child=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','--config=artifacts/style-fix-2026-10-27/playwright.config.ts',...process.argv.slice(2)],{stdio:'inherit',env:process.env});
  child.once('error',reject);child.once('exit',code=>resolveExit(code??1));
 });
}finally{await server.close();}
