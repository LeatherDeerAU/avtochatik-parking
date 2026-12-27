// Profile first-use texture loading separately from all timing comparisons.
// The cold Basis path includes the worker queue and initialization. The
// asynchronous GPU upload is intentionally not called decode time.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'textures',out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [index,mode] of ['ktx','plain','plain','ktx','ktx','plain','reject'].entries()){
  const c=await context(browser),p=await pageFor(c);
  try{
    await p.addInitScript(()=>{window.paintTime=[];window.decodeTime=[]});
    await p.route(/\/finish\.js(\?.*)?$/,async route=>{
      const response=await route.fetch();
      let body=await response.text();
      const change=(a,b)=>{assert.equal(body.split(a).length,2);body=body.replace(a,b)};
      change('const ktx=await pipeline;','const start=performance.now(),ktx=await pipeline;');
      change('t.name=name;',`t.name=name;
        paintTime.push({name,start,end:performance.now(),compressed:!!t.isCompressedTexture,
          bytes:t.isCompressedTexture?t.mipmaps.reduce((s,m)=>s+m.data.byteLength,0):t.image.width*t.image.height*4*4/3});`);
      await route.fulfill({response,body});
    });
    await p.route(/\/KTX2Loader\.js(\?.*)?$/,async route=>{
      const response=await route.fetch();
      let body=await response.text();
      const anchor='this.parse( buffer, onLoad, onError );';
      assert.equal(body.split(anchor).length,2);
      body=body.replace(anchor,`
       const t=performance.now(),source=buffer.byteLength;
       if(${mode==='reject'}&&url.includes('paint-normal')){
         onError(new Error('Simulated rejection in the laboratory'));
         return;
       }
       this.parse(buffer,r=>{
         decodeTime.push({path:new URL(url).pathname,start:t,end:performance.now(),source,ms:performance.now()-t});
         onLoad(r);
       },onError);`);
      await route.fulfill({response,body});
    });
    await go(p,target('B','peat')+(mode==='plain'?'&textures=plain':''));
    await p.waitForFunction(()=>document.getElementById('loading').hidden&&paintTime.length===4);
    const q=await p.evaluate(()=>{
      const files=performance.getEntriesByType('resource').filter(e=>/surface\/|basis_transcoder\.|brown_mud_02_Diffuse\.jpg/.test(e.name))
        .map(e=>({path:new URL(e.name).pathname,bytes:e.encodedBodySize,reported:e.transferSize}));
      const busy=a=>{
        let total=0,end=0;
        for(const row of a.slice().sort((x,y)=>x.start-y.start)){
          total+=Math.max(0,row.end-Math.max(row.start,end));end=Math.max(end,row.end);
        }
        return total;
      };
      return {files,paintTime,decodeTime,total:busy(paintTime),decode:busy(decodeTime),ready:lab.ready,
        fileBytes:files.reduce((s,f)=>s+f.bytes,0),textureBytes:paintTime.reduce((s,t)=>s+t.bytes,0)};
    });
    report.push({mode,index,...q,errors:p.errors});save(out+'/manifest.json',report);
    console.log(mode,q.paintTime.length,q.decodeTime.length,q.fileBytes,q.textureBytes,q.total.toFixed(1),q.decode.toFixed(1));
    assert.deepEqual(p.errors,[]);
    assert.equal(q.decodeTime.length,mode==='ktx'?4:mode==='plain'?0:3);
    for(const t of q.paintTime)assert.equal(t.compressed,mode==='ktx'||mode==='reject'&&t.name!=='paint-normal');
  }finally{await c.close()}
 }
}finally{await browser.close()}
