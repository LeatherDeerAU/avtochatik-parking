import * as T from 'three';

// Opaque screen-door coverage. Near and far representations share a sample
// threshold, so their overlap never draws twice or needs an alpha sort.
export function fadeFoliage(material,{focus,reverse=false,shadow=false,start=34,end=59,arrival}={}){
  function install(material){
    const previous=material.onBeforeCompile;
    const key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+(arrival?'-timed':'')+'-grove-'+(focus?'floor'+start+'-'+end:reverse?'far':'near');
    material.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer);
      if(focus)shader.uniforms.treeFocus=focus;
      // Terrain batches have a single scalar tint repeated across RGB.
      // Carry their insertion time in the redundant G component, retaining
      // shared geometry and a single program for all the forest cells.
      if(arrival){
        shader.uniforms.groveTime=arrival;
        shader.vertexShader='uniform float groveTime;\n'+shader.vertexShader.replace('#include <color_vertex>',`
          #include <color_vertex>
          #ifdef USE_INSTANCING_COLOR
            vColor.g=vColor.r;
          #endif
        `);
      }
      shader.vertexShader='varying float vTreeFade;\n'+
        (focus?'uniform vec2 treeFocus;\n':'attribute float treeFade;\n')+
        shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vTreeFade=${focus?'1.-smoothstep('+start+'.0,'+end+'.0,distance(instanceMatrix[3].xz,treeFocus))':'treeFade'};
          #ifdef USE_INSTANCING_COLOR
            ${arrival?'vTreeFade*=smoothstep(0.,.42,groveTime-instanceColor.g);':''}
          #endif
          if(vTreeFade<=0.)transformed=vec3(0.);
        `);
      shader.fragmentShader='varying float vTreeFade;\n'+
        shader.fragmentShader.replace('#include <alphatest_fragment>',`
          #include <alphatest_fragment>
          if(vTreeFade<1.){
            float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
            if(${reverse?'noise<1.-vTreeFade':'noise>=vTreeFade'})discard;
          }
        `);
    };
  }
  install(material);
  if(shadow){
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
    install(depth);
    return depth;
  }
}
