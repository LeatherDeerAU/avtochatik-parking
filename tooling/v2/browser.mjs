import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
export const root=fileURLToPath(new URL('../../outputs/v2/',import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH=resolve(root,'browsers');
process.env.TMPDIR=resolve(root,'scratch');
mkdirSync(process.env.TMPDIR,{recursive:true});
const {chromium}=await import('playwright');
export const save=(path,x)=>writeFileSync(path,JSON.stringify(x,null,2)+'\n');
export async function launch({headless=true}={}){
  return chromium.launch({channel:process.env.GAME_BROWSER||(process.platform==='win32'?'msedge':'chromium'),headless,downloadsPath:process.env.TMPDIR,
    args:['--enable-gpu',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--enable-precise-memory-info','--disable-background-networking','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--no-default-browser-check']});
}
export const routes={benois:'place=benois',feodo:'place=feodosiyskaya',peat:'place=shapki&stop=peat&car=pajero',ford:'place=shapki&stop=ford&car=pajero',ridge:'place=shapki&stop=ridge&car=jimny',trophy:'place=shapki&stop=trophy&car=pajero',jimny:'place=shapki&stop=peat&car=jimny'};
export const ports={A:4360,B:Number(process.env.GAME_PORT||4361),C:4363,P:4361,delay:4362};
export const viewport={width:1280,height:720};
export const target=(key,route,online=0)=>'http://127.0.0.1:'+ports[key]+'/?online='+online+'&'+(routes[route]||route);
export async function context(browser,opts={}){
  const c=await browser.newContext({viewport,deviceScaleFactor:2,locale:'ru-RU',...opts});
  await c.addInitScript(()=>{
    let seed=18073;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    performance.setResourceTimingBufferSize(2048);
    window.lab={long:[],ready:0,first:0,after:0,events:[],clock:[]};
    new PerformanceObserver(e=>{for(const t of e.getEntries())lab.long.push([t.startTime,t.duration])}).observe({type:'longtask',buffered:true});
    const observer=new MutationObserver(()=>{
      if(!document.getElementById('loading')?.classList.contains('done'))return;
      observer.disconnect();
      lab.ready=performance.now();
      requestAnimationFrame(()=>{lab.first=performance.now();requestAnimationFrame(()=>lab.after=performance.now())});
    });
    observer.observe(document,{subtree:true,attributes:true,attributeFilter:['class']});
  });
  return c;
}
export async function pageFor(c){
  const page=await c.newPage(),errors=[];
  page.on('pageerror',e=>{errors.push(e.stack);console.error(String(e.stack).slice(0,600))});
  page.on('console',e=>{if(e.type()==='error'){errors.push(e.text().slice(0,900));console.error(e.text().slice(0,700))}});
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
  page.errors=errors;
  return page;
}
export async function go(page,url){
  const r=await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  if(!r.ok())throw Error(url+' '+r.status());
  await page.waitForFunction(()=>window.lab.after||document.querySelector('#error:not([hidden])'),null,{timeout:90000});
  if(!await page.evaluate(()=>!!lab.after))throw Error('Load failed: '+JSON.stringify(page.errors));
}
export async function metadata(page,browser){
  const client=await page.context().newCDPSession(page);
  const bytes=await (await page.request.get(new URL('/world.js',page.url()).href)).body();
  const version=createHash('sha256').update(bytes).digest('hex');
  const metrics=await page.evaluate(async()=>{
    const el=document.querySelector('#world canvas'),gl=el.getContext('webgl2'),i=gl.getExtension('WEBGL_debug_renderer_info');
    const adapter=await navigator.gpu?.requestAdapter();
    const power=await navigator.getBattery?.().then(b=>({charging:b.charging,level:b.level})).catch(()=>null);
    return {power,screenRate:screen.frameRate??null,userAgent:navigator.userAgent,screen:[screen.width,screen.height],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,canvas:[el.width,el.height],aa:gl.getContextAttributes().antialias,gpu:i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):null,timer:!!gl.getExtension('EXT_disjoint_timer_query_webgl2'),webgpu:adapter&&[adapter.info.vendor,adapter.info.architecture,adapter.info.description],heap:performance.memory?.usedJSHeapSize};
  });
  await client.detach();
  return {date:new Date().toISOString(),cpu:cpus()[0]?.model,os:process.platform,arch:process.arch,chrome:browser.version(),version,...metrics};
}
export function percentile(a,q){
  return [...a].sort((a,b)=>a-b)[Math.max(0,Math.ceil(q*a.length)-1)]??null;
}
export function describe(a){
  const avg=a.reduce((s,n)=>s+n,0)/a.length;
  return {n:a.length,avg,fps:1000/avg,p50:percentile(a,.5),p95:percentile(a,.95),p99:percentile(a,.99),max:Math.max(...a),over16:a.filter(t=>t>16.70001).length/a.length,over33:a.filter(t=>t>33.30001).length/a.length};
}
