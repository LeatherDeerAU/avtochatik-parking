// Pack local occlusion and surface properties. Never mix the four
// linear channels with sRGB data. The JPG floor has bottom-left texture UVs.
import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {encodeToKTX2} from 'ktx2-encoder';
import {PNG} from 'pngjs';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const sharp=require('sharp');
const folder='dist/assets/surface/';
mkdirSync(folder,{recursive:true});
const cap=(x,min=0,max=1)=>Math.max(min,Math.min(x,max));
const byte=x=>Math.round(cap(x)*255);
const noise=(i,j)=>{
  let n=Math.imul(i,123593)+Math.imul(j,131841);
  n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
};
async function output(name,data,width,height,color=false){
  const png=PNG.sync.write({width,height,data});
  if(!color)writeFileSync(folder+name+'.png',png);
  const bytes=await encodeToKTX2(png,{isUASTC:!color,needSupercompression:!color,
    qualityLevel:218,generateMipmap:true,isPerceptual:color,isSetKTX2SRGBTransferFunc:color,
    isNormalMap:name.endsWith('normal'),imageDecoder:async()=>({data,width,height})});
  writeFileSync(folder+name+'.ktx2',bytes);
  console.log(name,width,height,png.length,bytes.length);
}
if(process.argv.includes('--detail')||process.argv.length===2){
  const {microfinish}=await import('./microfinish.mjs');
  await microfinish({sharp,output,noise,byte});
  if(process.argv.includes('--detail'))process.exit(0);
}
for(const model of (process.argv.includes('--jimny')?['jimny-jb74']:process.argv.includes('--pajero')?['pajero-h58a']:['pajero-h58a','jimny-jb74'])){
  const data=readFileSync('outputs/coachwork/'+model+'.occlusion');
  const f=new Float32Array(data.buffer,data.byteOffset,data.length/4);
  const n=1024,px=n*n,orm=Buffer.alloc(4*px),coverage=new Uint8Array(px);
  // The texel bake prevents a shadow under a handle from extending
  // to the opposite end of the quad.
  const raw=readFileSync('outputs/coachwork/'+model+'.ao');
  if(raw.length!==px*4)throw Error('Incorrect AO atlas size');
  const occlusion=new Float32Array(raw.buffer,raw.byteOffset,px);
  if(!occlusion.every(Number.isFinite))throw Error('Invalid AO sample');
  for(let i=0;i<px;i++)orm.set([255,237,245,0],4*i);
  for(let i=0;i<f.length;i+=21){
    const u=f[i]*n,v=f[i+1]*n,b=f[i+7]*n,c=f[i+8]*n,d=f[i+14]*n,e=f[i+15]*n;
    const determinant=(c-e)*(u-d)+(d-b)*(v-e);
    if(Math.abs(determinant)<1e-6)continue;
    for(let j=cap(Math.floor(Math.min(v,c,e)),0,n);j<Math.min(n,Math.ceil(Math.max(v,c,e)));j++)
      for(let k=cap(Math.floor(Math.min(u,b,d)),0,n);k<Math.min(n,Math.ceil(Math.max(u,b,d)));k++){
        const a=((c-e)*(k+.5-d)+(d-b)*(j+.5-e))/determinant;
        const h=((e-v)*(k+.5-d)+(u-d)*(j+.5-e))/determinant;
        const l=1-a-h;if(Math.min(a,h,l)<-1e-6)continue;
        const sample=q=>a*f[i+q]+h*f[i+7+q]+l*f[i+14+q];
        const id=j*n+k;
        const ao=occlusion[id],x=sample(3),y=sample(4),z=sample(5),up=sample(6);
        const arch=cap(1-Math.abs(Math.abs(z)-1.12)/.65)*cap((Math.abs(x)-.35)*3.2);
        const splash=cap((1.06-y)*1.25+.35*arch+.09*Math.sin(z*12+x*9)-.23*Math.max(0,up));
        const grit=(noise(k,j)-.5)*.027;
        orm.set([byte(ao),byte(.85+.12*splash+.08*(1-ao)+grit),byte(.99-.13*splash+grit*.38),byte(splash)],id*4);
        coverage[id]=1;
      }
  }
  console.log('UV coverage',model,coverage.reduce((a,b)=>a+b)/px);
  for(let pass=1;pass<=6;pass++){
    for(let i=0;i<px;i++)if(!coverage[i]){
      for(const src of [i-1,i+1,i-n,i+n])if(coverage[src]===pass&&Math.abs(i%n-src%n)<=1){
        orm.copy(orm,i*4,src*4,src*4+4);coverage[i]=pass+1;break;
      }
    }
  }
  await output(model+'-orm',orm,n,n);
}
if(process.argv.includes('--jimny')||process.argv.includes('--pajero'))process.exit(0);
// Fine orange peel, shared by both vehicles. Direction from the slope of a
// wrapped height field. Keep the impact small even in grazing reflections.
const n=256,normal=Buffer.alloc(n*n*4);
const height=(x,y)=>noise(x&255,y&255)+.33*noise((x>>1)&127,(y>>1)&127);
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const dx=(height(x-1,y)-height(x+1,y))*.24;
  const dy=(height(x,y+1)-height(x,y-1))*.24;
  const l=.5/Math.hypot(dx,dy,1);
  normal.set([byte(.5+dx*l),byte(.5+dy*l),byte(.5+l),255],4*(y*n+x));
}
await output('paint-normal',normal,n,n);
const image=await sharp('dist/assets/forest/brown_mud_02_Diffuse.jpg').flip().ensureAlpha().raw().toBuffer({resolveWithObject:true});
await output('brown-mud',image.data,image.info.width,image.info.height,true);
