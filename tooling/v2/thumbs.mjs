import {launch,context,pageFor,go,target,ports} from './browser.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const browser=await launch();
try{
  const c=await context(browser,{deviceScaleFactor:1.7}),p=await pageFor(c);
  if(process.argv.includes('--offroad')){
    // Render current GLBs against alpha with the same studio lighting.
    await p.setViewportSize({width:802,height:374});
    await p.route('**/__review.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace('antialias:true','antialias:true,alpha:true,preserveDrawingBuffer:true');
      await route.fulfill({response,body});
    });
    for(const [name,id] of [['jimny',1],['pajero',7]]){
      await p.goto('http://127.0.0.1:'+ports.B+'/__review.html?model='+name+'&studio=1');
      await p.waitForFunction(()=>window.review);
      const thumb=await p.evaluate(()=>{
        const {camera,renderer,scene,model}=review;
        scene.background=null;renderer.setClearColor(0,0);
        for(const child of scene.children)if(child.isMesh)child.visible=false;
        camera.position.set(6,3.54,4);camera.lookAt(0,.82,0);
        camera.top=1.415;camera.bottom=-1.415;camera.right=1.415*401/187;camera.left=-camera.right;
        camera.updateProjectionMatrix();renderer.render(scene,camera);
        const tile=document.createElement('canvas');tile.width=401;tile.height=187;
        const g=tile.getContext('2d');g.imageSmoothingQuality='high';
        g.drawImage(renderer.domElement,0,0,401,187);
        return tile.toDataURL('image/webp',.96).split(',')[1];
      });
      if(!thumb||p.errors.length)throw Error('Studio thumbnail failed '+p.errors);
      writeFileSync('dist/assets/thumb/'+id+'.webp',Buffer.from(thumb,'base64'));
    }
  }else{
  await go(p,target('A','benois'));
  const tiles=await p.evaluate(()=>Array.from(document.querySelectorAll('.participant img'),el=>{
    const canvas=document.createElement('canvas');canvas.width=el.naturalWidth;canvas.height=el.naturalHeight;
    canvas.getContext('2d').drawImage(el,0,0);
    return canvas.toDataURL('image/webp',.94).split(',')[1];
  }));
  if(tiles.length!==8||tiles.some(v=>!v))throw Error('Missing thumbnail');
  mkdirSync('dist/assets/thumb',{recursive:true});
  tiles.forEach((v,i)=>writeFileSync('dist/assets/thumb/'+i+'.webp',Buffer.from(v,'base64')));
  }
}finally{await browser.close()}
