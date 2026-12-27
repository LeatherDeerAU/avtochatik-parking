import {launch,context,pageFor,go,target} from './browser.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const browser=await launch();
try{
  const c=await context(browser,{deviceScaleFactor:1.7}),p=await pageFor(c);
  await go(p,target('A','benois'));
  const tiles=await p.evaluate(()=>Array.from(document.querySelectorAll('.participant img'),el=>{
    const canvas=document.createElement('canvas');canvas.width=el.naturalWidth;canvas.height=el.naturalHeight;
    canvas.getContext('2d').drawImage(el,0,0);
    return canvas.toDataURL('image/webp',.94).split(',')[1];
  }));
  if(tiles.length!==8||tiles.some(v=>!v))throw Error('Missing thumbnail');
  mkdirSync('dist/assets/thumb',{recursive:true});
  tiles.forEach((v,i)=>writeFileSync('dist/assets/thumb/'+i+'.webp',Buffer.from(v,'base64')));
}finally{await browser.close()}
