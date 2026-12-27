// Install one matched asset + shader pair in a laboratory page only.
// "old" is the first seamless tree with all 3,296 triangles to the horizon.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export async function canopy(p,which){
  if(which==='live')return;
  const dir={'old':'maple-1','fold':'maple-next','cast':'maple-cast'}[which];
  assert(dir);
  const versions={};
  for(const [path,file,type] of [['/street-detail.js','street-detail.js','application/javascript'],['/assets/rain/acer.glb','acer.glb','model/gltf-binary']]){
    let body=readFileSync(new URL('../../outputs/'+dir+'/'+file,import.meta.url));
    // Keep the parked fleet visible even when replaying the pre-optimisation
    // maple module. The only variable under test here is the tree geometry.
    if(path==='/street-detail.js'&&!body.includes('campus.parking?.cull')){
      const anchor='    distances.length=0;';
      assert(body.includes(anchor));
      body=Buffer.from(body.toString().replace(anchor,
        '    campus.parking?.cull(sphere=>visibleTo(camera,clip,sphere,horizon)||reflect&&visibleTo(mirror,wet,sphere,horizon),sunTarget,clip,night);\n'+anchor));
    }
    versions[file]=createHash('sha256').update(body).digest('hex');
    await p.route(u=>u.pathname===path,r=>r.fulfill({contentType:type,body}));
  }
  return versions;
}
