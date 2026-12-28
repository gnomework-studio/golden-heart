import * as THREE from 'three';
import { ENV_FOG, ENV_GLSL, env } from './env';

/** Hot-spring water: clear at the edge, milky blue-green in the middle, always gently on the move. */
export function makeSpring(r: number): THREE.Mesh {
  const mat = new THREE.MeshLambertMaterial({ transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvP = position.xz; vWP = (modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec2 vP;\n${ENV_GLSL}\nvec3 gW; float gDeep;`)
      .replace('#include <color_fragment>', `
        vec2 q = vWP.xz; float t = uTime;
        vec2 sl = (texture2D(uNoise, q*.11+vec2(t*.013,t*.009)).rg + texture2D(uNoise, q*.19-vec2(t*.017,-t*.011)).rg + texture2D(uNoise, q*.43+vec2(-t*.03,t*.024)).rg - 1.5)*.42;
        // Springs well up in three places and push slow rings outward
        for (int i=0;i<3;i++){ vec2 c = vec2(cos(float(i)*2.1),sin(float(i)*2.1))*3.6; vec2 e = vP-c; float d = length(e); sl += e/max(d,.1)*sin(d*5.-t*2.6)*.05*exp(-d*.55); }
        gW = normalize(vec3(sl.x, 1., sl.y));
        gDeep = smoothstep(0., 3.4, ${r.toFixed(2)}-length(vP));
        float caustic = pow(1.-abs(texture2D(uNoise, q*.26+gW.xz*.35+t*.012).b-.5)*2., 9.);
        diffuseColor.rgb = mix(vec3(.10,.17,.17), vec3(.035,.30,.31), gDeep) + caustic*vec3(.10,.22,.20)*(1.-gDeep*.6);
        diffuseColor.a = mix(.55, .93, gDeep);`)
      .replace('#include <emissivemap_fragment>', `
        vec3 vd = normalize(vWP-cameraPosition); vec3 rr = reflect(vd, gW); rr.y = abs(rr.y);
        float fres = .04+.96*pow(1.-max(0.,dot(-vd,gW)),5.);
        vec3 sk = mix(uSkyLow,uSkyTop,pow(clamp(rr.y,0.,1.),.5));
        sk += uSunCol*pow(max(0.,dot(rr,normalize(uSunDir))),140.)*2.;
        sk += vec3(.12,.85,.45)*uAuroraLight*texture2D(uNoise, rr.xz*.4).b*.7;
        vec3 lamp = texture2D(uGlowMap,(vWP.xz+gW.xz*9.-uGlowAt)/560.+.5).rgb; lamp *= lamp*4.*uLamps;
        totalEmissiveRadiance += sk*fres + lamp*(.10+fres*.8) + diffuseColor.rgb*(.16+.5*uLamps);
        diffuseColor.a = max(diffuseColor.a, fres);`)
      .replace('#include <fog_fragment>', ENV_FOG('vWP'));
  };
  return new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), mat);
}
