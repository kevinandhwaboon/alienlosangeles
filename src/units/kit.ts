// Shared modelling helpers, moved from reference/. Segment counts are lower than in the
// studies because units are about 100 pixels tall on screen.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V=(x: number,y: number,z: number)=>new T.Vector3(x,y,z);

/* ---------- materials ---------- */
// Cosmetic variation only. The simulation has its own seeded generator.
let seed=7;export const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
// Original desert digital pattern: stepped noise layers, tiling, no emblem anywhere in it.
function digital(cols: string[]){const n=128,c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d')!;
 const field=(a: number,b: number)=>{const L=Array.from({length:a*b},rnd),s=(v: number)=>v*v*(3-2*v);return(x: number,y: number)=>{const u=x/n*a,v=y/n*b,i=u|0,j=v|0,f=s(u-i),k=s(v-j),q=(p: number,r: number)=>L[(p%a)+(r%b)*a];return(q(i,j)*(1-f)+q(i+1,j)*f)*(1-k)+(q(i,j+1)*(1-f)+q(i+1,j+1)*f)*k}};
 const f=[field(9,15),field(12,19),field(16,24)],th=[.56,.64,.73];g.fillStyle=cols[0];g.fillRect(0,0,n,n);
 for(let y=0;y<n;y+=2)for(let x=0;x<n;x+=2)f.forEach((h,i)=>{if(h(x,y)+(rnd()-.5)*.2>th[i]){g.fillStyle=cols[i+1];g.fillRect(x,y,2,2)}});
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.magFilter=T.NearestFilter;t.anisotropy=8;return t}
export const mat=(color: number,o: T.MeshStandardMaterialParameters={})=>new T.MeshStandardMaterial({color,roughness:.88,...o});
const DIGI=digital(['#c3b396','#a48d6b','#7d654a','#ddd1b8']);
export const M={camo:mat(0xffffff,{map:DIGI}),vest:mat(0x7a6b4d),pouch:mat(0x887a5b),strap:mat(0x5d523c),olive:mat(0x535a3a),
 skin:mat(0xa8754f),hair:mat(0x33261c),boot:mat(0x9a8158),sole:mat(0x574a38),glove:mat(0x5b5540),rubber:mat(0x25261f),metal:mat(0x303331),
 pad:mat(0x7b6d50),lens:mat(0x2a3034,{roughness:.2,metalness:.15}),pale:mat(0xcfc6ac),gauze:mat(0xf3efe4),brass:mat(0xb58f42),wood:mat(0x6a4a2e)};
export const CLOTH=new T.MeshStandardMaterial({map:DIGI,vertexColors:true,roughness:.95}),SOLID=new T.MeshStandardMaterial({vertexColors:true,roughness:.85}),GUN=new T.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.25});

/* ---------- mesh helpers ---------- */
export function add(p: T.Object3D,geo: T.BufferGeometry,m: T.Material,x=0,y=0,z=0,rx=0,ry=0,rz=0){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.castShadow=o.receiveShadow=true;p.add(o);return o}
type N=number;
export const box=(p: T.Object3D,m: T.Material,w: N,h: N,d: N,x: N,y: N,z: N,rx?: N,ry?: N,rz?: N)=>add(p,new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d)*.24),m,x,y,z,rx,ry,rz);
export const cyl=(p: T.Object3D,m: T.Material,r1: N,r2: N,h: N,x: N,y: N,z: N,rx=0,ry=0,rz=0,n=10)=>add(p,new T.CylinderGeometry(r1,r2,h,n),m,x,y,z,rx,ry,rz);
export const ball=(p: T.Object3D,m: T.Material,r: N,x: N,y: N,z: N,sx=1,sy=1,sz=1,n=r<.07?8:12,k=r<.07?5:8)=>{const o=add(p,new T.SphereGeometry(r,n,k),m,x,y,z);o.scale.set(sx,sy,sz);return o};
export const Q=Math.PI/2;
// loose cloth tube: radii from top to bottom, with soft folds
export function sleeve(p: T.Object3D,m: T.Material,radii: number[],len: number,fold=.006){const g=new T.CylinderGeometry(1,1,len,10,7),a=g.attributes.position,s=rnd()*9;
 for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),l=Math.hypot(x,z);if(l<.01)continue;const t=.5-y/len,an=Math.atan2(z,x),u=t*(radii.length-1),k=Math.min(u|0,radii.length-2);
  const r=radii[k]+(radii[k+1]-radii[k])*(u-k)+fold*Math.sin(t*22+Math.sin(an*2+s)*2+s);a.setX(i,x/l*r);a.setZ(i,z/l*r)}
 g.computeVertexNormals();return add(p,g,m)}
// merge a group's own meshes to one or two draws, and lay the camo at one real-world scale
export function bake(p: T.Object3D,gun=false){const sets=new Map<T.Material,T.BufferGeometry[]>();for(const o of[...p.children])if(o instanceof T.Mesh){p.remove(o);o.updateMatrix();const g=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(o.matrix),n=g.attributes.position.count,pos=g.attributes.position,no=g.attributes.normal,uv=new Float32Array(n*2),co=new Float32Array(n*3),c=o.material.color,pre=g.attributes.color;
  for(let i=0;i<n;i+=3){let nx=0,ny=0,nz=0;for(let j=0;j<3;j++){nx+=no.getX(i+j);ny+=no.getY(i+j);nz+=no.getZ(i+j)}nx=Math.abs(nx);ny=Math.abs(ny);nz=Math.abs(nz);
   for(let j=0;j<3;j++){const q=i+j,X=pos.getX(q),Y=pos.getY(q),Z=pos.getZ(q);uv[q*2]=(nx>nz&&nx>ny?Z+.17:X)/.4;uv[q*2+1]=(ny>nx&&ny>nz?Z:Y)/.4;co.set(pre?[pre.getX(q),pre.getY(q),pre.getZ(q)]:[c.r,c.g,c.b],q*3)}}
  g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setAttribute('color',new T.BufferAttribute(co,3));const k=o.material.userData.set||(o.material.map?CLOTH:gun?GUN:SOLID);if(!sets.has(k))sets.set(k,[]);sets.get(k)!.push(g)}
 for(const[k,l]of sets)add(p,mergeGeometries(l),k)}


/* ---------- limb posing ---------- */
const Y=V(0,1,0),d=V(0,0,0),pr=V(0,0,0);
export function span(m: T.Object3D,a: T.Vector3,b: T.Vector3){m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(Y,d.copy(a).sub(b).normalize())}
export function ik(a: T.Vector3,t: T.Vector3,l1: number,l2: number,pole: T.Vector3): [T.Vector3,T.Vector3]{const v=t.clone().sub(a),L=Math.min(v.length(),l1+l2-.002);v.normalize();const x=(l1*l1-l2*l2+L*L)/(2*L),h=Math.sqrt(Math.max(0,l1*l1-x*x));
 pr.copy(pole).addScaledVector(v,-pole.dot(v)).normalize();return[a.clone().addScaledVector(v,x).addScaledVector(pr,h),a.clone().addScaledVector(v,L)]}
