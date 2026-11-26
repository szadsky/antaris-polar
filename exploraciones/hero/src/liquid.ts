import * as THREE from 'three';

/** Matte powder snow revealed by a soft, fading pointer brush. */
export function mountLiquid() {
 const host=document.querySelector<HTMLElement>('#contenido');
 if(!host || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 let r: THREE.WebGLRenderer;
 try { r=new THREE.WebGLRenderer({alpha:true}); } catch {return;}
 host.append(r.domElement); r.domElement.setAttribute('aria-hidden','true'); r.setPixelRatio(Math.min(devicePixelRatio,1.5));
 const waves=Array.from({length:32},()=>new THREE.Vector4(0,0,-100,0));
 const uniforms={t:{value:0},aspect:{value:1},waves:{value:waves}};
 const mat=new THREE.ShaderMaterial({transparent:true,depthTest:false,uniforms,
 vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`
 varying vec2 v; uniform float t,aspect; uniform vec4 waves[32];
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
 void main(){
   vec2 p=v*vec2(aspect,1.);
   float brush=0.,rim=0.;
   float drift=noise(p*42.)*.65+noise(p*110.)*.35;
   for(int i=0;i<32;i++){
     vec4 w=waves[i];float age=t-w.z;if(age<0.||age>3.5)continue;
     float d=length((v-w.xy)*vec2(aspect,1.));
     float radius=w.w;
     float irregular=d+(drift-.5)*.014;
     float fade=(1.-smoothstep(.25,3.5,age))*smoothstep(0.,.08,age);
     // A feathered powder brush, fixed in place: no propagating rings.
     brush=max(brush,(1.-smoothstep(radius*.15,radius,irregular))*fade);
     rim=max(rim,exp(-pow((irregular-radius*.72)/(radius*.24),2.))*fade);
   }
   // Grains stay attached to the snow rather than flickering each frame.
   vec2 pixel=gl_FragCoord.xy;
   float fine=noise(pixel*.62),coarse=noise(pixel*.16);
   float crystals=smoothstep(.77,.96,hash(floor(pixel*.7)));
   float powder=(fine-.5)*.17+(coarse-.5)*.10;
   float shade=brush*(powder-.022)+rim*.018+crystals*brush*.07;
   float edge=smoothstep(0.,.035,v.y)*smoothstep(0.,.035,1.-v.y);
   gl_FragColor=vec4(vec3(shade>0.?1.:0.),abs(shade)*edge);
 }`});
 const geo=new THREE.PlaneGeometry(2,2),scene=new THREE.Scene(),camera=new THREE.Camera();scene.add(new THREE.Mesh(geo,mat));
 let index=0,lastMove=0,lastWave=-100,visible=false,frame=0;
 const now=()=>performance.now()/1000;
 function draw(){frame=0;if(!visible||document.hidden)return;uniforms.t.value=now();r.render(scene,camera);if(now()-lastWave<4.2)frame=requestAnimationFrame(draw);}
 function start(){if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(draw);}
 function add(e:PointerEvent,strength:number){const b=host!.getBoundingClientRect();lastWave=now();waves[index++%32].set((e.clientX-b.left)/b.width,1-(e.clientY-b.top)/b.height,lastWave,strength);start();}
 const move=(e:PointerEvent)=>{if(now()-lastMove<.025)return;lastMove=now();add(e,.085);};
 const click=(e:PointerEvent)=>add(e,.12);
 const resize=new ResizeObserver(()=>{r.setSize(host.clientWidth,host.clientHeight);uniforms.aspect.value=host.clientWidth/host.clientHeight;start();});resize.observe(host);
 const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;start();});observer.observe(host);
 host.addEventListener('pointermove',move);host.addEventListener('pointerdown',click);document.addEventListener('visibilitychange',start);
 import.meta.hot?.dispose(()=>{cancelAnimationFrame(frame);resize.disconnect();observer.disconnect();host.removeEventListener('pointermove',move);host.removeEventListener('pointerdown',click);document.removeEventListener('visibilitychange',start);geo.dispose();mat.dispose();r.dispose();r.domElement.remove();});
}

