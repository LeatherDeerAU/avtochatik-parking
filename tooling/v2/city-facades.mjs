import {local,nearest} from './city-geometry.mjs';
import {createBuildingPlans} from '../../dist/building-plan.js';
import assert from 'node:assert/strict';

export function buildings(source,main,base,cellAt){
  const plans=createBuildingPlans(source),diagnostics=[],keys=new Set();
  for(const plan of plans){
    const {osmId:id,tags,levels,height:H,outer,holes,facades,base:y}=plan;
    const residential=['apartments','dormitory'].includes(tags.building);
    const kind=id==='118729769'?'shop':id==='71770837'?'civic':!residential&&levels<2?'service':
      /brick/.test(tags['building:material'])?'brick':levels>=9?'panel':'plaster';
    const tint={
      civic:'#eddab4',shop:'#9facb9',service:'#aba8a1',
      panel:['#efeadf','#d4ddd9','#eee1d4','#c9d1c9'][Number(id)%4],
      plaster:['#ebca99','#dfccad','#c9d6c6','#eed5ae','#ecd1a3'][Number(id)%5],
      brick:['#d89b6d','#dbc094','#d9ab86','#cea28e'][Number(id)%4]
    }[kind];
    const roof=base.layer('solid');
    roof.polygon(outer,holes,H+y,'#6b7176');
    const walls=base.layer(kind==='service'?'solid':'wall-'+kind);
    const pick=facades.filter(e=>!e.inner&&e.length>4).map(e=>{
      const center=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2];
      const s=nearest(center,main);
      const toward=[s.a[0]+(s.b[0]-s.a[0])*s.d/s.L-center[0],s.a[1]+(s.b[1]-s.a[1])*s.d/s.L-center[1]];
      const facing=(e.normal[0]*toward[0]+e.normal[1]*toward[1])/(s.dist||1);
      return {e,score:Math.min(22,e.length)*2+facing*42-s.dist*.24};
    }).sort((a,b)=>b.score-a.score)[0]?.e;
    let bays=0,entries=0,balconies=0;
    for(const edge of facades){
      assert(!keys.has(edge.id));keys.add(edge.id);
      const {length:w,normal:n,bayCount:count,bayWidth:pitch,yaw}=edge;
      const x=(edge.a[0]+edge.b[0])/2,z=(edge.a[1]+edge.b[1])/2;
      const at=local(x,z,yaw),mid=at(0,0,0);
      const cell=cellAt([mid[0],mid[2]]);
      cell.add(edge.id,edge.a,1.4);cell.add(edge.id,edge.b,1.4);
      const height=H/levels;
      const blank=w<2.15||kind==='service'||pitch<1.92;
      const surface=blank?roof:walls;
      // Wall texture is identical for a distant block and its near relief.
      // UV boundaries fall on whole storeys and whole bays at both ends.
      const offset=(Number(id)%4)/4;
      const q=(l,r,b,t,d)=>[at(l,b,d),at(r,b,d),at(r,t,d),at(l,t,d)];
      const contour=(a,b,d)=>surface.quad(q(-w/2,w/2,y+H*a,y+H*b,0),tint,[offset,a*levels/4,offset+count/4,b*levels/4],d);
      contour(0,.41/levels,[.30,.30,.76,.76]);contour(.41/levels,1-.085/levels,[.76,.76,1,1]);
      contour(1-.085/levels,1,[1,1,.48,.48]);
      roof.quad(q(-w/2,w/2,-.13,.37,.025),'#5f5e5a',undefined,[.25,.25,1,1]);
      roof.quad(q(-w/2,w/2,H+y-.19,H+y+.04,.05),'#727577');
      if(blank)continue;
      const geometry=cell.layer('solid');
      geometry.box(at,0,H+y+.062,.036,w,.127,.38,'#a09f98','open');
      if(kind==='civic'||kind==='plaster'){
        geometry.box(at,0,H-.23,.074,w,.13,.255,'#d7cdb5','open');
        geometry.box(at,0,height+y-.16,.052,w,.114,.20,'#d9cdb5','open');
      }
      const mainDoor=edge===pick;
      let end=-Infinity;
      for(let j=0;j<count;j++){
        const c=pitch*(j+.5)-w/2;
        assert(c-pitch*.474>=end-.001&&c+pitch*.474<=w/2+.001);
        end=c+pitch*.474;
        const door=mainDoor&&(j===Math.floor(count/2)||(count>14&&j%6===2&&Math.abs(j-Math.floor(count/2))>=4));
        for(let r=0;r<levels;r++){
          const floor=y+r*height;
          if(!r&&door){
            entries++;
            cell.instance('entry',at(c,y,.02),yaw,Math.min(pitch/3.2,1.12),height/3.35,1);
          }else{
            const balcony=residential&&r>0&&count>3&&(j+Number(id))%(levels>=9?4:5)===1;
            if(balcony)balconies++;
            cell.instance(kind==='shop'?'storefront':balcony?'balcony':'opening',at(c,floor,.016),yaw,pitch/3.15,height/3.35,1);
            bays++;
          }
        }
      }
      if(mainDoor){
        const name=kind==='shop'?'ОРЛОВСКИЙ':kind==='civic'?'АДМИНИСТРАЦИЯ':tags['addr:housenumber'];
        if(name&&w>5){
          const institution=kind==='shop'||kind==='civic';
          const p=at(institution?0:-w*.5+.65,institution?height+1.02:2.46,.27);
          cell.labels.push([name,p,yaw,institution?Math.min(w-.2,kind==='shop'?12:17):1.24,institution?1.06:.58,institution?'navy':'address']);
        }
      }
    }
    const a=plan.roofAnchor;
    if(H>6&&facades.some(f=>f.length>12)){
      const plant=cellAt(a);plant.add('roof/'+id,a,4);
      const p=local(...a,pick?.yaw||0);
      plant.layer('solid').box(p,0,H+y+.91,0,4.52,1.82,3.54,'#858983','base');
      plant.layer('solid').box(p,0,H+y+1.87,0,4.93,.16,3.78,'#494c4a');
    }
    diagnostics.push({id,kind,levels,height:H,name:plan.name,bays,balconies,entries,facades:facades.length,hidden:plan.diagnostics.hiddenFacadeMetres});
  }
  return {plans,diagnostics};
}
