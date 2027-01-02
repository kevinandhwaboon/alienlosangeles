// Wader builder and poses, moved from reference/wader-study.html.
import * as T from 'three';
import { Q, V, add, bake, ball, box, cyl, ik, sleeve, span } from './kit';

export type WaderState='ready'|'advance'|'fire'|'pinned'|'cut'|'dead';

/* ================= WADER: deep-sea colony wearing a humanoid ceramic frame =================
   Faces +z. Split two-blade head, slab armour on the front and left (+x), coil gun held in both hands, core exposed on the back. */
const WET=new T.MeshStandardMaterial({vertexColors:true,roughness:.5}),CER=new T.MeshStandardMaterial({vertexColors:true,roughness:.6});
// Grey aliens on grey streets: a faint cool light along the silhouette keeps them readable.
for(const m of[WET,CER])m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 totalEmissiveRadiance+=vec3(.30,.46,.62)*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5)*.55;`)};
const as=(c: number,set: T.Material)=>{const m=new T.MeshStandardMaterial({color:c});m.userData.set=set;return m};
const A={flesh:as(0x474d53,WET),deep:as(0x2a2f34,WET),cable:as(0x25292e,WET),cer:as(0x656c71,CER),pale:as(0x959b9e,CER),dark:as(0x3a4045,CER)};
export const haloTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d')!,r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,190,80,.9)');r.addColorStop(.35,'rgba(255,140,30,.32)');r.addColorStop(1,'rgba(255,120,0,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();
function lump(p: T.Object3D,m: T.Material,r: number,x: number,y: number,z: number,sx: number,sy: number,sz: number,f: (a: number,y: number)=>number){const g=new T.SphereGeometry(1,16,10),a=g.attributes.position;for(let i=0;i<a.count;i++){const X=a.getX(i),Y=a.getY(i),Z=a.getZ(i),k=r*f(Math.atan2(X,Z),Y);a.setXYZ(i,X*k*sx,Y*k*sy,Z*k*sz)}g.computeVertexNormals();return add(p,g,m,x,y,z)}
// curved glazed plate: thick in the middle, chipped pale rim, scalloped lower edge
function plate(p: T.Object3D,r: number,p0: number,p1: number,l0: number,l1: number,c=[0,.36,0]){const g=new T.BoxGeometry(1,1,1,8,4,1),a=g.attributes.position,co=new Float32Array(a.count*3),base=new T.Color(0x60676c),rim=new T.Color(0xa2a8ab),q=new T.Color();
 for(let i=0;i<a.count;i++){const u=a.getX(i)+.5,v=a.getY(i)+.5,w=a.getZ(i)+.5,edge=Math.min(u,1-u,v,1-v),ph=p0+(p1-p0)*u,taper=1-.35*Math.pow(Math.abs(u*2-1),3),mid=(l0+l1)/2,la=mid+(l0+(l1-l0)*v-mid)*taper-(1-v)*.015*Math.abs(Math.sin(u*6.3));
  const R=r+.05*(1-v)+(w?.03+.03*Math.min(1,edge*5)+.004*Math.sin(v*19):0);a.setXYZ(i,c[0]+Math.sin(ph)*Math.cos(la)*R,c[1]+Math.sin(la)*R,c[2]+Math.cos(ph)*Math.cos(la)*R);
  q.copy(base).lerp(rim,edge<.03?.85:edge<.11?.3:.04*Math.sin(v*19+u*7)+.05);co.set([q.r,q.g,q.b],i*3)}
 g.setAttribute('color',new T.BufferAttribute(co,3));g.computeVertexNormals();return add(p,g,A.cer)}
const tube=(p: T.Object3D,m: T.Material,r: number,...pts: [number,number,number][])=>add(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(q=>V(...q))),7,r,4),m);
const L1=.55,L2=.55,A1=.4,A2=.4;
function blade(p: T.Object3D,x: number,h: number,tilt: number){const s=new T.Shape();s.moveTo(-.09,0);s.quadraticCurveTo(.06,-.03,.11,.05);s.quadraticCurveTo(.17,.2,.07,.4);s.quadraticCurveTo(.02,.5,-.06,.52);s.quadraticCurveTo(-.05,.38,-.13,.3);s.quadraticCurveTo(-.19,.14,-.09,0);
 const g=new T.ExtrudeGeometry(s,{depth:.045,bevelEnabled:true,bevelThickness:.016,bevelSize:.016,bevelSegments:1,curveSegments:6});g.translate(0,0,-.022);const o=add(p,g,A.cer,x,0,0);o.scale.y=h;o.rotation.set(0,-Q,0);
 o.rotation.set(tilt,-Q,0,'YXZ');for(const[y,z]of[[.12,.09],[.21,.1],[.3,.08]])box(p,A.dark,.012,.022,.09,x+Math.sign(x)*(.042+y*.12),y*h,z-.04)}
export function wader(id=0){const root=new T.Group(),up=new T.Group(),head=new T.Group(),gun=new T.Group();root.add(up);up.add(head,gun);
 const glow=[0,1,2].map(()=>{const m=new T.MeshStandardMaterial({color:0x4a3c2c,emissive:0xffa03a,roughness:.3});m.userData.set=m;return m}),core=new T.MeshStandardMaterial({color:0x5a3a1c,emissive:0xff8e20,roughness:.25});core.userData.set=core;
 // pelvis, corded waist, ribbed trunk
 lump(up,A.deep,.2,0,0,0,1.05,.75,.85,a=>1+.05*Math.sin(a*6));plate(up,.2,-.75,.75,-.75,.35,[0,-.02,.01]);for(const s of[-1,1])plate(up,.19,s*1.6-.6,s*1.6+.6,-.9,.2,[s*.05,.0,0]);
 lump(up,A.flesh,.17,0,.19,0,1.05,1.1,.85,a=>1+.07*Math.sin(a*9));
 for(const s of[-1,1]){tube(up,A.cable,.022,[s*.1,.0,.12],[s*.17,.16,.12],[s*.16,.3,.16]);tube(up,A.cable,.022,[s*.15,.0,-.06],[s*.21,.17,-.05],[s*.2,.33,-.05])}
 lump(up,A.flesh,.31,0,.53,-.02,1.08,1,.74,(a,y)=>1+.035*Math.sin(a*11)*(1-y*y));
 // armour is lopsided: slabs across the front and down the left side
 plate(up,.3,-.75,1.75,-.55,.1,[.01,.55,-.02]);plate(up,.31,-.85,1.6,-.05,.62,[.01,.53,-.02]);plate(up,.12,-.7,.7,-.4,.7,[-.15,.56,.13]);
 const P=[.37,.66,-.01];plate(up,.17,.05,3.05,-1.15,-.25,P);plate(up,.19,-.05,3.15,-.5,.35,P);plate(up,.2,-.15,3.25,.15,1.25,P);ball(up,A.flesh,.13,.33,.68,0);
 ball(up,A.flesh,.125,-.33,.69,0);plate(up,.12,-2.7,-.4,-.1,1.2,[-.33,.69,0]);
 // small order lights on the unarmoured right flank
 for(let r=0;r<3;r++)for(let i=0;i<3;i++){const a=-1.15-i*.3;ball(up,glow[(i+r)%3],.014,Math.sin(a)*.335,.38+r*.1,-.02+Math.cos(a)*.24,1,1,1,5,3)}
 // exposed core between the shoulders
 lump(up,core,.12,0,.55,-.27,1,1.35,.75,(a,y)=>1+.05*Math.sin(a*5+y*6));
 for(const s of[-1,1]){tube(up,A.cable,.026,[s*.1,.82,-.14],[s*.15,.64,-.35],[s*.13,.42,-.33],[s*.07,.24,-.14]);tube(up,A.dark,.017,[s*.03,.82,-.16],[s*.05,.58,-.39],[s*.03,.34,-.3],[0,.2,-.13]);cyl(up,A.dark,.045,.06,.2,s*.2,.84,-.2,-.45,0,-s*.25);cyl(up,A.deep,.034,.034,.205,s*.2,.842,-.2,-.45,0,-s*.25)}
 const halo=new T.Sprite(new T.SpriteMaterial({map:haloTex,blending:T.AdditiveBlending,depthWrite:false,transparent:true}));halo.position.set(0,.55,-.42);halo.scale.setScalar(.6);up.add(halo);
 // head: two standing blades and a slit of light, no face
 head.position.set(0,.86,.03);for(const[x,z]of[[-.05,.04],[.05,.04],[-.04,-.05],[.04,-.05]])tube(head,A.cable,.024,[x*1.7,-.1,z],[x*1.3,-.02,z],[x*.8,.08,z]);
 ball(head,A.deep,.085,0,.05,0,1,.8,1.1);blade(head,-.066,.82,.1);blade(head,.066,1,-.1);box(head,glow[0],.022,.27,.05,0,.19,.045);box(head,A.deep,.05,.25,.1,0,.17,-.03);
 // coil gun: spiral pressure shell for a stock, carried in both hands
 for(let i=0;i<30;i++){const t=i/29,a=.5-t*Math.PI*3.2,R=.13*Math.pow(1-t,1.05)+.01,o=ball(gun,i%4?A.cer:A.pale,.062*(1-t*.72),0,.03+Math.cos(a)*R,-.2+Math.sin(a)*R,1.15,1,.72,6,4);o.rotation.x=-a}
 box(gun,A.dark,.07,.1,.42,0,.09,.06);box(gun,A.dark,.045,.13,.05,0,-.01,-.0,.25);cyl(gun,A.cer,.045,.062,.3,0,.1,.38,Q);cyl(gun,A.dark,.032,.036,.4,0,.1,.68,Q);for(let i=0;i<4;i++)cyl(gun,A.pale,.044-.002*i,.044-.002*i,.016,0,.1,.56+i*.085,Q);
 for(const s of[-1,1])box(gun,A.cer,.018,.075,.3,s*.05,.12,.72,0,s*.05);ball(gun,glow[2],.026,0,.1,.885);for(let i=0;i<3;i++)box(gun,glow[i],.02,.012,.05,0,.147,.0+i*.09);
 const bolt=new T.Mesh(new T.ConeGeometry(.04,.6,6),new T.MeshBasicMaterial({color:0xffb95c}));bolt.rotation.x=Q;gun.add(bolt);const flare=new T.Sprite(halo.material.clone());flare.position.set(0,.1,.95);gun.add(flare);
 const G=(p: T.Object3D)=>{const g=new T.Group();p.add(g);return g};
 const legs=[-1,1].map(s=>{const a=G(root),b=G(root),f=G(root);
  sleeve(a,A.flesh,[.115,.12,.1,.08],L1,.006);plate(a,.115,-1.1+s*.5,1.1+s*.5,-.95,.95,[0,.03,0]);box(a,A.cer,.15,.26,.06,s*.01,.0,.1);box(a,A.dark,.1,.03,.07,0,-.1,.102);ball(a,A.deep,.085,0,-L1/2,0);
  sleeve(b,A.flesh,[.08,.095,.075,.055],L2,.005);box(b,A.cer,.15,.36,.075,0,.02,.07,-.05);box(b,A.pale,.13,.13,.08,0,L2/2-.01,.085,-.15);box(b,A.dark,.1,.025,.08,0,-.05,.078);box(b,A.cer,.05,.3,.13,s*.085,-.02,.0);tube(b,A.cable,.018,[0,L2*.4,-.09],[0,0,-.13],[0,-L2*.42,-.06]);
  ball(f,A.deep,.07,0,0,0);box(f,A.cer,.15,.09,.2,0,-.035,.03);for(const q of[-1,1])box(f,A.dark,.068,.06,.17,q*.042,-.055,.17,.12,q*.12);box(f,A.dark,.07,.055,.1,0,-.058,-.1);
  [a,b,f].forEach(g=>bake(g));return{s,a,b,f}});
 const arms=[-1,1].map(s=>{const a=G(up),b=G(up),h=G(up);sleeve(a,A.flesh,[.09,.085,.07,.06],A1,.005);box(a,A.cer,.07,.24,.13,s*.05,-.02,0);ball(a,A.deep,.066,0,-A1/2,0);
  sleeve(b,A.flesh,[.065,.078,.062,.045],A2,.004);box(b,A.cer,.12,.27,.12,0,.03,-.025);box(b,A.dark,.125,.03,.125,0,.0,-.025);box(b,A.pale,.09,.05,.1,0,.17,-.03);
  box(h,A.dark,.08,.06,.09,0,-.01,0);for(let i=0;i<3;i++)box(h,A.dark,.036,.07,.028,-s*.035,.02,-.035+i*.035);[a,b,h].forEach(g=>bake(g));return{s,a,b,h}});
 // hanging cords make a ragged mantle down the back
 const tend=[-1.5,-.5,.5,1.5].map(s=>({s,seg:[0,1,2].map(i=>{const g=G(up);cyl(g,A.cable,.024-.005*i,.02-.005*i,.26,0,0,0,0,0,0,7);if(i==2)ball(g,A.dark,.022,0,-.13,0,1,1.6,1);bake(g);return g})}));
 bake(up);bake(gun);bake(head);return{root,up,head,gun,legs,arms,tend,glow,core,halo,bolt,flare,id,ph:id*1.37,state:'ready' as WaderState,y:1.13,rx:0,rz:0,yaw:-.35,
 // Set by the game before each pose: muzzle glow 0 to 1, seconds since the last bolt, down behind cover, local movement, distance walked.
 charge:0,since:9,crouch:false,moveX:0,moveZ:1,travel:0,/* hands on something overhead, 0 to 1 */grip:0}}
export type WaderModel=ReturnType<typeof wader>;

export function poseW(w: WaderModel,t: number,dt: number){const s=w.state,adv=s==='advance',fire=s==='fire',pin=s==='pinned',cut=s==='cut',dead=s==='dead',T0=t+w.ph;
 const k=1-Math.exp(-dt*7),ph=w.travel*2.4+w.ph,low=w.crouch&&!dead&&!pin,to=(q: 'y'|'rx'|'rz'|'yaw',v: number)=>w[q]+=(v-w[q])*k;
 to('y',dead?.24:pin?.74:low?.8:cut?1.1:adv?1.08:1.12);to('rx',dead?1.42:pin?.34:low?.3:adv?.24:cut?.2:.08);to('rz',dead?.12:cut?Math.sin(T0*1.1)*.09:0);to('yaw',dead?0:pin?-.85:cut?Math.sin(T0*.5)*.35:-.38);
 w.up.position.set(cut?Math.sin(T0*.8)*.05:0,w.y+(dead?0:adv?Math.abs(Math.sin(ph))*.04:Math.sin(T0*1.7)*.008),dead?-.2:0);w.up.rotation.set(w.rx+(pin?Math.sin(T0*31)*.006:0),w.yaw+(adv?Math.sin(ph)*.08:0),w.rz,'XYZ');
 w.head.rotation.set(dead?-.3:cut?.45:pin?.12:-w.rx*.7,dead?.5:-w.yaw+(s==='ready'?Math.sin(T0*.7)*.3:0),cut?Math.sin(T0*.9)*.25:0);
 const rate=pin?.9:1.05,since=w.since,ch=dead?0:w.charge*w.charge,kick=Math.max(0,1-since/.22),wild=Math.sin(Math.floor(T0/rate)*7.3);
 if(dead){w.gun.position.set(-.5,.55,.1);w.gun.rotation.set(-Q,0,.3)}
 else{w.gun.position.set(-.17,(fire?.44:pin?.5:cut?.24:.36),.22-kick*.05);w.gun.rotation.set((cut?.75:s==='ready'?.32:adv?.05:-w.rx)-(pin?.12+.1*wild:0)-kick*.06,-w.yaw+(pin?wild*.22:s==='ready'?.25:0),0)}w.gun.updateMatrix();
 for(const a of w.arms){const sh=V(a.s*.34,.68,0),tg=dead&&a.s>0?V(.6,1.15,.08):V(0,a.s<0?-.02:.05,a.s<0?0:.33).applyMatrix4(w.gun.matrix);if(w.grip>0)tg.lerp(V(a.s*.26,1.4,.12),w.grip);const[e,h]=ik(sh,tg,A1,A2,V(a.s*.9,dead?0:-1,-.2));span(a.a,sh,e);span(a.b,e,h);a.h.position.copy(h);a.h.quaternion.copy(w.gun.quaternion)}
 w.bolt.visible=false;w.flare.scale.setScalar(ch>0||kick>0?.15+ch*.75+kick*.9:0);
 // light language: orders roll through in sequence; losing the signal breaks the rhythm
 w.glow.forEach((m,i)=>{m.emissive.setHex(cut?0xc9d2d6:0xffa03a);m.emissiveIntensity=dead?0:cut?.1+.7*+(Math.sin(T0*(3+i*1.7)+i*4)>.6):pin?.4+1.3*+(Math.sin(T0*23+i*2)>0):.7+1.9*Math.pow(.5+.5*Math.sin(T0*(fire?8:4.2)-i*2.09),4)});
 w.core.emissiveIntensity=dead?0:cut?.25:1.1+.3*Math.sin(T0*3)+ch;w.halo.material.opacity=dead?0:cut?.1:.65;
 for(const l of w.legs){const hp=V(l.s*.15,w.up.position.y-.03,w.up.position.z);let f: T.Vector3,tilt=0;
  if(dead)f=V(l.s*(l.s>0?.42:.2),.13,l.s>0?-.98:-1.2),tilt=1.2;
  else if(pin)f=l.s>0?V(.2,.1,.36):V(-.2,.13,-.5),tilt=l.s>0?0:.8;
  else if(adv){const q=ph+(l.s>0?Math.PI:0);f=V(l.s*.17+w.moveX*Math.sin(q)*.36,.1+Math.max(0,Math.cos(q))*.2,w.moveZ*Math.sin(q)*.36);tilt=Math.max(0,-Math.sin(q))*.45}
  else f=V(l.s*(low?.28:.24),.1,l.s*(low?.3:.17));
  const[kn,an]=ik(hp,f,L1,L2,pin&&l.s<0?V(-.15,-.6,1):V(l.s*.3,dead?-.2:0,1));span(l.a,hp,kn);span(l.b,kn,an);l.f.position.copy(an);l.f.rotation.set(tilt,l.s*.2,0)}
 for(const d of w.tend){let a=V(d.s*.12,.74,-.24);d.seg.forEach((g,i)=>{const sw=Math.sin(T0*2.1-i*.8+d.s*2)*.03,b=a.clone().add(dead?V(d.s*.05,-.23,-.02):V(d.s*.015+sw,-.24,-.05+(i?.04:0)-(adv?.07:0)));span(g,a,b);a=b})}}
