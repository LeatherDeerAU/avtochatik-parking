import {launch,context,pageFor,root,save,describe,percentile} from '../browser.mjs';
import {serve} from './server.mjs';
import {mkdirSync} from 'node:fs';
import {once} from 'node:events';
const [name='gpu-lab',duration=21,rounds=3,...only]=process.argv.slice(2);
const out=root+'runs/'+name;mkdirSync(out,{recursive:true});
const server=serve().listen(0,'127.0.0.1');await once(server,'listening');
const browser=await launch(),summary=[],modes=only.length?only:['r170','r188','forced','gpu'];
try{
  for(let i=0;i<rounds;i++)for(const mode of (i%2?[...modes].reverse():modes)){
    const c=await context(browser),p=await pageFor(c),warnings=[];
    p.on('console',e=>{if(e.type()==='warning')warnings.push(e.text().slice(0,400))});
    try{
      await p.goto('http://127.0.0.1:'+server.address().port+'/?mode='+mode);
      await p.waitForFunction(()=>window.result?.ready,null,{timeout:30000});
      const row=await p.evaluate(ms=>window.run(ms),duration*1000);
      row.errors=p.errors;row.warnings=warnings;row.browser=browser.version();
      await p.screenshot({path:out+'/'+mode+'-'+i+'.jpg',quality:94,scale:'css'});
      save(out+'/'+mode+'-'+i+'.json',row);
      const {rows,...rest}=row;
      const report={...rest,...describe(rows.map(r=>r[0])),main95:percentile(rows.map(r=>r[1]),.95),calls:percentile(rows.map(r=>r[2]),.5),tris:percentile(rows.map(r=>r[3]),.5)};
      summary.push(report);
      console.log(mode,i,row.backend,row.webgpu,row.gpu,Math.round(row.first),report.fps.toFixed(2),report.p95.toFixed(1),report.tris,p.errors.length,warnings.length);
    }catch(error){console.error(mode,error.message);summary.push({mode,failed:error.message,errors:p.errors,warnings})}
    finally{await c.close()}
    save(out+'/manifest.json',summary);
  }
}finally{await browser.close();server.close()}
