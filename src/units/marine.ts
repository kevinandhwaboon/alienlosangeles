// Marine builder, moved from reference/marine-study.html. Faces +z.
import * as T from 'three';
import type { WeaponId } from '../data';
import type { Role, Work } from '../sim/types';
import { fragModel } from './frag';
import { M, Q, V, add, bake, ball, box, cyl, ik, rnd, sleeve, span } from './kit';

export type{Role};
export const ROLE_COLORS: Record<Role,number>={leader:0xff5a2b,corpsman:0x55c4b4,gunner:0xf0c33c,rifleman:0xf4f0e4,breacher:0x6f9bff};

/* ---------- weapons: origin is the grip, barrel runs along +z ---------- */
type Arm='carbine'|'rifle'|'shotgun'|'scoped'|'lmg';
/** What a Marine is seen holding: the real length of the weapon they carry. */
export const armFor=(id: WeaponId): Arm|null=>id==='sidearm'?null:id;
const SHAPES=new Map<string,T.BufferGeometry[]>();
/** Gives everything built under one name the same shapes, so they can be drawn together. */
function share(name: string,root: T.Object3D){const parts: T.Mesh[]=[],known=SHAPES.get(name);root.traverse(o=>{if(o instanceof T.Mesh)parts.push(o)});
 if(known)parts.forEach((o,i)=>{o.geometry=known[i]!});else SHAPES.set(name,parts.map(o=>o.geometry))}
function weapon(kind: Arm){const g=new T.Group(),mag=new T.Group(),port=new T.Group();let muzzle=.5,fore=.25;
 const rifle=(long: boolean)=>{const e=long?.66:.5;box(g,M.metal,.048,.075,.23,0,.055,.05);box(g,M.rubber,.036,.115,.048,0,-.025,-.02,.28);cyl(g,M.metal,.02,.02,.1,0,.062,-.09,Q);
  if(long)box(g,M.rubber,.044,.1,.22,0,.032,-.2,.08);else{box(g,M.rubber,.042,.1,.12,0,.035,-.2)}
  box(mag,M.metal,.034,.17,.062,0,0,0,-.18);mag.position.set(0,-.055,.1);const h=long?.29:.18;box(g,M.rubber,.06,.062,h,0,.06,.17+h/2);for(const s of[-1,1])box(g,M.metal,.012,.02,h*.92,s*.033,.06,.17+h/2);
  cyl(g,M.metal,.011,.011,e-.3,0,.062,.3+(e-.3)/2,Q);cyl(g,M.metal,.016,.016,.05,0,.062,e,Q);box(g,M.metal,.012,.07,.03,0,.1,.19+h);
  box(g,M.metal,.026,.03,.1,0,.107,.04);cyl(g,M.metal,.024,.018,.12,0,.14,.04,Q);cyl(g,M.lens,.021,.021,.005,0,.14,.102,Q);box(g,M.metal,.05,.07,.045,0,.07,.1);muzzle=e+.03;fore=long?.3:.25};
 if(kind==='lmg'){box(g,M.metal,.075,.1,.32,0,.055,.08);box(g,M.rubber,.036,.115,.048,0,-.03,-.03,.28);box(g,M.rubber,.05,.12,.2,0,.03,-.2);box(mag,M.olive,.12,.14,.15,0,0,0);mag.position.set(.03,-.07,.12);
  for(let i=0;i<5;i++)cyl(g,M.brass,.008,.008,.055,.05+i*.01,.07-i*.018,.12,Q);box(g,M.rubber,.065,.07,.2,0,.05,.33);cyl(g,M.metal,.015,.015,.4,0,.065,.6,Q);cyl(g,M.metal,.021,.021,.06,0,.065,.8,Q);cyl(g,M.metal,.011,.011,.22,0,.02,.54,Q);
  for(const s of[-1,1])cyl(g,M.metal,.007,.007,.24,s*.03,-.04,.6,.35,0,-s*.2);box(g,M.metal,.02,.025,.18,0,.135,.2);box(g,M.metal,.05,.045,.09,0,.13,.05);muzzle=.84;fore=.3}
 else if(kind==='scoped'){box(g,M.metal,.045,.06,.26,0,.055,.06);box(g,M.wood,.05,.065,.6,0,.02,.12);box(g,M.wood,.045,.11,.26,0,-.01,-.19,.22);box(mag,M.metal,.03,.11,.08,0,0,0);mag.position.set(0,-.045,.12);cyl(g,M.metal,.012,.012,.42,0,.055,.6,Q);cyl(g,M.metal,.018,.018,.08,0,.055,.84,Q);
  cyl(g,M.metal,.02,.02,.3,0,.135,.06,Q);cyl(g,M.metal,.031,.022,.09,0,.135,.24,Q);cyl(g,M.lens,.028,.028,.005,0,.135,.287,Q);cyl(g,M.metal,.026,.026,.06,0,.135,-.1,Q);box(g,M.metal,.02,.05,.12,0,.1,.06);muzzle=.89;fore=.3}
 else if(kind==='shotgun'){box(g,M.metal,.046,.07,.24,0,.055,.05);box(g,M.rubber,.036,.115,.048,0,-.025,-.02,.28);box(g,M.rubber,.045,.1,.24,0,.025,-.19,.1);
  cyl(g,M.metal,.017,.017,.52,0,.075,.42,Q);cyl(g,M.metal,.016,.016,.42,0,.035,.37,Q);cyl(g,M.rubber,.032,.032,.17,0,.035,.33,Q);box(g,M.metal,.012,.03,.02,0,.1,.66);box(g,M.metal,.02,.02,.12,0,.1,.05);
  for(let i=0;i<4;i++)cyl(g,M.olive,.013,.013,.06,.036,.05,-.02+i*.035);muzzle=.7;fore=.33}
 else{rifle(kind!=='carbine');}
 bake(g,true);bake(mag,true);port.position.set(-.04,.07,.06);g.add(mag,port);
 const flash=new T.Group();g.add(flash);flash.position.set(0,.06,muzzle);
 for(let i=0;i<4;i++){const f=new T.Mesh(new T.ConeGeometry(.045,.26,5),FLASH);f.rotation.x=Q;f.position.z=.13;if(i){f.scale.setScalar(.6);f.position.set(Math.cos(i*2.1)*.05,Math.sin(i*2.1)*.05,.06)}flash.add(f)}
 share(kind,g);
 return{kind,g,mag,port,flash,home:mag.position.clone(),muzzle,fore}}
const FLASH=new T.MeshBasicMaterial({color:0xffd27a});
/** Puts another weapon in a Marine's hands. True if it changed. */
export function equip(m: MarineModel,kind: Arm|null): boolean{if(!kind||m.w.kind===kind)return false;
 m.up.remove(m.w.g);let w=m.rack.get(kind);if(!w)m.rack.set(kind,w=weapon(kind));m.up.add(w.g);m.w=w;return true}

/* ---------- Marine ---------- */
const OWN: Record<Role,Arm>={leader:'carbine',corpsman:'carbine',gunner:'lmg',rifleman:'rifle',breacher:'shotgun'};
export const TH=.45,SH=.45,UA=.31,FA=.31;
export function marine(role: Role){const root=new T.Group(),body=new T.Group(),up=new T.Group(),head=new T.Group(),k=ROLE_COLORS[role],big=role==='gunner'?1.07:1,is=(...r: Role[])=>r.includes(role);
 root.add(body);body.add(up);up.position.y=.95;up.add(head);head.position.y=.6;
 // hips, belt, blouse skirt
 ball(body,M.camo,.2,0,.93,0,1,.72,.8);box(body,M.strap,.385,.045,.29,0,1.0,0);box(body,M.pouch,.09,.13,.07,-.2,.96,.03);cyl(body,M.olive,.05,.055,.15,.17,.93,-.12);
 // torso and standard-issue vest
 box(up,M.camo,.37,.5,.25,0,.29,0);box(up,M.camo,.4,.12,.28,0,.09,0);
 box(up,M.vest,.42*big,.38,.34,0,.33,0);box(up,M.vest,.36,.1,.3,0,.5,0);
 for(const y of[.2,.27,.34,.41])box(up,M.strap,.425*big,.016,.347,0,y,0);
 for(const s of[-1,1]){box(up,M.vest,.085,.045,.33,s*.125,.545,0);box(up,M.strap,.05,.025,.08,s*.125,.57,.08);box(up,M.vest,.07,.11,.2,s*.09,.575,-.02,0,0,s*.42);ball(up,M.camo,.092,s*.235*big,.45,0,1,1,1.05)}
 box(up,M.vest,.2,.1,.05,0,.575,-.115);
 // front pouches: a rack of doubles, first aid, grenades
 for(const x of[-.135,-.045,.045,.135]){box(up,M.pouch,.082,.15,.07,x,.19,.19);box(up,M.strap,.03,.07,.012,x,.24,.228);box(up,M.pouch,.084,.045,.076,x,.262,.19)}
 box(up,M.pouch,.12,.1,.055,-.1,.38,.18);box(up,M.pouch,.07,.1,.05,.12,.39,.18);if(!is('corpsman'))ball(up,M.olive,.032,.045,.39,.19,1,1.2,1);cyl(up,M.olive,.016,.016,.13,.175,.4,.185);
 for(const s of[-1,1])box(up,M.pouch,.06,.17,.15,s*.225*big,.23,.03);
 cyl(up,M.olive,.011,.011,.52,.0,.42,.19,0,0,.95); // sling
 // role load
 if(is('corpsman')){box(up,M.pouch,.4,.42,.2,0,.33,-.27);box(up,M.pale,.32,.17,.06,0,.25,-.385);box(up,M.pouch,.34,.1,.17,0,.55,-.26);cyl(up,M.pale,.05,.05,.38,0,.63,-.26,0,0,Q);box(up,M.pouch,.1,.24,.16,-.25,.02,-.02)}
 else if(is('gunner')){box(up,M.pouch,.34,.36,.17,0,.32,-.25);for(const s of[-1,1])box(up,M.olive,.12,.16,.14,s*.25,.1,.02);for(let i=0;i<14;i++){const t=i/13;cyl(up,M.brass,.009,.009,.065,.2-.38*t,.52-.36*t,.235,0,0,-.75)}}
 else if(is('rifleman')){box(up,M.pouch,.3,.32,.12,0,.32,-.22);cyl(up,M.olive,.05,.05,.86,0,.4,-.33,0,0,.95);for(const s of[-1,1])cyl(up,M.rubber,.062,.062,.07,s*-.35,.4+s*.247,-.33,0,0,.95);box(up,M.rubber,.12,.05,.04,.06,.4,-.385,0,0,-.62)}
 else if(is('breacher')){box(up,M.pouch,.34,.34,.14,0,.3,-.24);for(let i=0;i<3;i++){box(up,M.pale,.26,.07,.045,0,.19+i*.1,-.33);box(up,M.rubber,.05,.075,.05,.0,.19+i*.1,-.332)}for(let i=0;i<7;i++)cyl(up,M.olive,.017,.017,.075,.19-.06*i,.47-.055*i,.235,0,0,-.75);for(const s of[-1,1])box(up,M.vest,.1,.17,.2,s*.3,.42,0,0,0,s*.25)}
 else{box(up,M.pouch,.3,.32,.13,0,.31,-.23);box(up,M.olive,.2,.25,.09,.0,.42,-.33);cyl(up,M.rubber,.006,.01,.6,-.08,.83,-.33,-.12,0,.05,6);box(up,M.rubber,.035,.07,.035,-.15,.51,.15)}
 // head: bare face, chin strap, cloth-covered helmet that sits low over the ears
 cyl(head,M.skin,.062,.075,.13,0,.0,-.005);ball(head,M.skin,.1,0,.125,.0,.86,1.12,1);box(head,M.skin,.115,.08,.1,0,.052,.045);box(head,M.skin,.026,.045,.035,0,.108,.1,-.25);
 for(const s of[-1,1]){box(head,M.hair,.034,.01,.014,s*.036,.143,.094);box(head,M.rubber,.022,.011,.01,s*.036,.127,.094);ball(head,M.hair,.05,s*.055,.1,-.035,.7,1,1);box(head,M.olive,.012,.15,.018,s*.082,.09,.035,.3)}
 box(head,M.skin,.05,.012,.012,0,.062,.096);box(head,M.olive,.12,.016,.03,0,.018,.075);
 const prof=[[0,.166],[.06,.158],[.105,.132],[.136,.09],[.15,.04],[.154,0],[.166,-.028],[.16,-.036],[.145,-.02]].reverse().map(p=>new T.Vector2(p[0],p[1])),hel=add(head,new T.LatheGeometry(prof,18),M.camo,0,.166,-.012,-.04);hel.scale.set(.9,1,1.06);
 cyl(head,M.strap,.1515,.1525,.022,0,.182,-.012,-.04,0,0,26).scale.set(.905,1,1.065);box(head,M.metal,.042,.036,.016,0,.235,.128,-.45);
 if(is('gunner','rifleman','leader','breacher')){box(head,M.rubber,.17,.062,.045,0,.225,.133,-.42);box(head,M.lens,.148,.044,.02,0,.231,.152,-.42);cyl(head,M.rubber,.139,.147,.024,0,.225,-.012,-.1,0,0,26).scale.set(.91,1,1.07)}
 // limbs: loose trousers bloused into boots, sleeves worn down
 const grp=(p: T.Object3D)=>{const g=new T.Group();p.add(g);return g};
 const legs=[-1,1].map(s=>{const a=grp(body),b=grp(body),f=grp(body);
  sleeve(a,M.camo,[.108,.112,.105,.092],TH*1.02,.007);ball(a,M.camo,.1,0,TH/2,0);box(a,M.camo,.045,.16,.15,s*.092,-.03,0);box(a,M.camo,.05,.04,.155,s*.094,.06,0);
  sleeve(b,M.camo,[.09,.094,.09,.092,.098,.06],SH*.9,.008).position.y=.03;ball(b,M.camo,.088,0,SH/2,0);cyl(b,M.boot,.058,.055,.16,0,-SH/2+.05,0);
  {const low=is('corpsman')||(is('rifleman')&&s>0)?.1:0;box(b,M.pad,.15,.17,.06,0,SH/2-.03-low,.072);box(b,M.olive,.1,.1,.03,0,SH/2-.03-low,.108);for(const y of[.03,-.08])cyl(b,M.strap,.097,.097,.022,0,SH/2-low+y,0)}
  if(s<0&&is('leader','gunner')){box(a,M.pouch,.07,.19,.13,-.13,.0,.01);cyl(a,M.strap,.117,.115,.02,0,.05,0);cyl(a,M.strap,.112,.11,.02,0,-.04,0)}
  ball(f,M.boot,.06,0,.0,-.02,1,1.1,1.15);box(f,M.boot,.1,.085,.2,0,-.018,.05);ball(f,M.boot,.056,0,-.02,.135,1,.8,1.1);box(f,M.sole,.114,.026,.31,0,-.068,.05);for(let i=0;i<4;i++)box(f,M.sole,.05,.008,.01,0,.034-i*.006,.05+i*.024);
  [a,b,f].forEach(g=>bake(g));return{s,a,b,f}});
 const arms=[-1,1].map(s=>{const a=grp(up),b=grp(up),h=grp(up);sleeve(a,M.camo,[.084,.08,.074,.068],UA,.006);ball(a,M.camo,.084,0,UA/2,0);box(a,M.camo,.02,.1,.09,s*.076,.02,0);
  sleeve(b,M.camo,[.07,.071,.064,.056],FA*.94,.006).position.y=.01;ball(b,M.camo,.069,0,FA/2,0);cyl(b,M.camo,.056,.057,.035,0,-FA/2+.035,0);if(s>0)box(b,M.rubber,.05,.03,.05,0,-FA/2+.015,.02);
  box(h,M.glove,.075,.06,.09,0,-.005,0);for(let i=0;i<4;i++)box(h,M.glove,.03,.05,.02,-s*.032,.018,-.033+i*.022);box(h,M.glove,.024,.05,.026,s*.032,.022,.012);
  [a,b,h].forEach(g=>bake(g));return{s,a,b,h}});
 [body,up,head].forEach(g=>bake(g));
 const w=weapon(OWN[role]),rack=new Map([[w.kind,w]]);up.add(w.g);
 // The sidearm, drawn only while dragging someone.
 const pistol=new T.Group();box(pistol,M.metal,.045,.055,.24,0,.05,.09);box(pistol,M.rubber,.038,.13,.055,0,-.03,.0,.2);bake(pistol,true);pistol.visible=false;up.add(pistol);
 const frag=fragModel();frag.visible=false;frag.position.set(0,.02,.07);arms[0]!.h.add(frag);
 // Aid: a bandage roll and an auto-injector for the hands, and the bandage it leaves on whoever is down.
 const prop=(p: T.Object3D)=>{const g=new T.Group();p.add(g);g.visible=false;return g};
 const roll=prop(arms[0]!.h);cyl(roll,M.gauze,.07,.07,.11,0,-.01,.07,0,0,Q);bake(roll);
 const jab=prop(arms[0]!.h);cyl(jab,M.gauze,.032,.032,.15,0,-.07,.05);cyl(jab,M.olive,.037,.037,.05,0,.02,.05);cyl(jab,M.metal,.008,.008,.07,0,-.18,.05);bake(jab);
 const mag=prop(arms[0]!.h);box(mag,M.metal,.04,.2,.075,0,.03,.05,.12);box(mag,M.olive,.046,.03,.082,0,-.07,.04,.12);bake(mag);
 // Opening doors: a sledgehammer for the back and the hands, a strip of explosive, its trigger, and a block of C4.
 const sledge=(p: T.Object3D)=>{const g=prop(p);if(role==='breacher'){cyl(g,M.wood,.02,.024,.78,0,0,.36,Q);box(g,M.metal,.11,.24,.11,0,0,.74);box(g,M.brass,.115,.03,.115,0,.07,.74);bake(g,true)}return g};
 const hammer=sledge(root),slung=sledge(up);slung.position.set(-.16,-.06,-.42);slung.rotation.set(-1.25,.28,0);slung.visible=role==='breacher';
 const strip=prop(arms[0]!.h);box(strip,M.pale,.1,.26,.035,0,.02,.07);box(strip,M.brass,.104,.03,.04,0,.02,.07);bake(strip);
 const clacker=prop(arms[1]!.h);box(clacker,M.olive,.06,.11,.05,0,.03,.05);box(clacker,M.metal,.02,.09,.03,0,.05,.09,.3);bake(clacker);
 const c4=prop(arms[0]!.h);box(c4,M.pale,.22,.1,.14,0,-.03,.09);box(c4,M.olive,.224,.04,.144,0,-.03,.09);box(c4,M.rubber,.07,.05,.07,.04,.03,.09);bake(c4);
 const wrap=prop(legs[1]!.a);for(const[i,y]of[-.02,.035,.09].entries())cyl(wrap,M.gauze,.126,.124,.05,0,y,0,0,0,i%2?.12:-.08,14);bake(wrap);
 const ring=new T.Mesh(new T.RingGeometry(.5,.55,40),new T.MeshBasicMaterial({color:k,transparent:true}));ring.rotation.x=-Q;ring.position.y=.015;root.add(ring);
 share(role,root);
 return{role,root,body,up,head,legs,arms,w,rack,pistol,frag,roll,jab,wrap,mag,hammer,slung,strip,clacker,c4,ring,big,ph:rnd()*6}}
export type MarineModel=ReturnType<typeof marine>;
/** Small things that come and go in a Marine's hands. They cast no shadow. */
export const handProps=(m: MarineModel): T.Object3D[]=>[m.w.flash,m.ring,m.frag,m.roll,m.jab,m.wrap,m.mag,m.hammer,m.strip,m.clacker,m.c4];


/** What the simulation tells the pose. Distances in metres, times in seconds. */
export interface MarineAnim{
 down: boolean;
 /** 0 flat on their back to 1 on their feet again, after a revive. */
 rise: number;
 /** Weapon shouldered rather than at low ready. */
 aiming: boolean;
 /** 0 at the shoulder, 1 up at the eye, looking down the sights. */
 sight: number;
 sprinting: boolean;
 /** 0 to 1: weapon pointed up or down because a wall is in the way. */
 tuckUp: number;tuckDown: number;
 /** 0 to 1: bent over a crate, `bagDone` of the way through putting one item away. */
 bag: number;bagDone: number;bagCount: number;bagGrenade: boolean;
 /** 0 to 1: kneeling over a casualty `aidReach` metres ahead, `aidDone` of the way through treating them. */
 aid: number;aidDone: number;aidReach: number;
 /** How much of the bandage on this Marine is on, 0 to 1. */
 bandaged: number;
 /** 0 to 1: back pressed to a wall, looking `glance` radians to the left. */
 back: number;glance: number;
 /** 0 standing, 1 down behind cover. */
 crouch: number;
 /** 0 on their feet, 1 sitting on a bench with the weapon upright between the knees. */
 sit: number;
 /** Local movement direction (x to the unit's left, z forward), length 0 to 1. */
 moveX: number;moveZ: number;
 /** Distance walked, so the stride matches the ground. */
 travel: number;
 sinceShot: number;shotGap: number;shots: number;
 /** 0 to 1 while reloading, otherwise 0. */
 reload: number;
 /** A throw: 0 to 1 pouch, 2 pin, 3 fully coiled, 4 release, 5 done. Null when not throwing. */
 throwing: number|null;
 /** One hand on a casualty behind, the sidearm in the other. */
 dragging: boolean;
 /** 0 to 1, blinded by a flashbang. */
 stunned: number;
 /** 0 to 1: both hands on a door or a charge, `workDone` of the way through it. */
 work: number;workKind: Work['kind'];workDone: number;
}

// The throw, keyed by phase: 1 out of the pouch, 2 pin out, 3 coiled, 4 release, 5 done. Hands are relative to the chest.
const THROW: [number,T.Vector3][]=[[0,V(-.12,.32,.3)],[.45,V(-.27,.02,.17)],[.65,V(-.27,.04,.18)],[1,V(-.07,.37,.36)],[1.55,V(-.08,.38,.36)],[2,V(-.2,.42,.28)],[2.5,V(-.52,.5,-.1)],[3,V(-.5,.62,-.42)],[3.45,V(-.5,.92,-.2)],[4,V(-.24,.98,.36)],[4.3,V(.1,.5,.54)],[4.6,V(.2,.16,.36)],[5,V(-.12,.32,.27)]];
// The other hand steadies the weapon, pulls the pin, then points at the target and whips back.
const FREE: [number,T.Vector3][]=[[0,V(.05,.34,.5)],[.6,V(.2,.12,.32)],[1,V(.06,.36,.4)],[1.35,V(-.01,.39,.39)],[1.7,V(.34,.4,.3)],[2,V(.38,.34,.24)],[2.6,V(.28,.62,.5)],[3,V(.26,.68,.56)],[3.5,V(.36,.5,.4)],[4,V(.36,.12,-.02)],[4.5,V(.32,.1,.02)],[5,V(.05,.34,.5)]];
const TWIST: [number,number][]=[[0,0],[.5,-.2],[1,0],[2,-.1],[3,-1.15],[3.4,-.7],[4,.45],[4.4,.95],[5,0]];
const LEAN: [number,number][]=[[0,0],[.5,.12],[1.4,.1],[2,.02],[3,-.3],[3.5,-.12],[4,.24],[4.4,.52],[5,0]];
const TILT: [number,number][]=[[0,0],[2,0],[3,-.2],[4,.18],[4.4,.1],[5,0]];
const LOOK: [number,number][]=[[0,0],[.4,.35],[1.5,.4],[2,0]];
const DRIVE: [number,number][]=[[0,0],[2,0],[3,-.13],[4,.16],[4.4,.22],[5,0]];
const SINK: [number,number][]=[[0,0],[2,0],[3,.1],[4,.02],[4.4,.09],[5,0]];
const STEP_: [number,number][]=[[0,0],[2,0],[3,.16],[4,.3],[4.6,.26],[5,0]];
// A reload, in the weapon's own space: the empty falls, the hand goes to the belt, and a full one comes up into the well.
const DROPPED=.18,BELT=V(.13,-.36,-.1);
/** True while the weapon has no magazine in it. */
export const magazineOut=(r: number)=>r>=DROPPED&&r<.7;
// Doors. Everything is in metres from where they stand: x to the left, y up, z toward the door.
const KICK: [number,T.Vector3][]=[[0,V(-.18,.145,-.14)],[.3,V(-.12,.74,.3)],[.5,V(-.05,1,.86)],[.6,V(-.05,.98,.84)],[.78,V(-.13,.55,.34)],[1,V(-.18,.145,-.14)]];
const SOLE: [number,number][]=[[0,0],[.3,-.5],[.5,-1.35],[.6,-1.35],[.8,-.3],[1,0]];
const KICK_LEAN: [number,number][]=[[0,0],[.28,.16],[.5,-.42],[.62,-.38],[1,0]];
/** The hammer: where its grip is, and which way its head lies. */
const SWING: [number,T.Vector3][]=[[0,V(-.2,.92,.24)],[.2,V(-.3,1.1,.1)],[.38,V(-.36,1.36,-.06)],[.56,V(-.13,1.06,.26)],[.66,V(-.13,1.02,.24)],[1,V(-.2,.92,.24)]];
const HEAD: [number,T.Vector3][]=[[0,V(.5,.8,.35)],[.2,V(-.1,1,-.1)],[.38,V(-.35,.55,-.78)],[.47,V(-.4,.5,.5)],[.56,V(.12,.06,1)],[.66,V(.16,-.05,.95)],[1,V(.5,.8,.35)]];
const WIND: [number,number][]=[[0,0],[.38,-.95],[.56,.5],[.68,.42],[1,0]];
const AHEAD=V(0,0,1);
/** How far along before the block leaves the hand. */
export const C4_SET=.42;
const AID=new T.Matrix4(),LEVEL=new T.Quaternion();
const smooth=(v: number)=>v*v*(3-2*v);
function keyed<K>(keys: [number,K][],t: number): [K,K,number]{let i=0;while(i<keys.length-2&&t>keys[i+1]![0])i++;const a=keys[i]!,b=keys[i+1]!;return[a[1],b[1],smooth(Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0]))))]}
const curve=(keys: [number,number][],t: number)=>{const[a,b,k]=keyed(keys,t);return a+(b-a)*k};
// Treating a casualty. First the bandage goes round and round, then an injector comes out of the pouch, loses its cap and goes into the thigh.
// Hands are in metres from where the knees are: x to the left, y up, z toward the casualty.
const SHOT=.6;
const JAB: [number,T.Vector3][]=[[0,V(-.04,.44,.74)],[.2,V(-.27,.62,.2)],[.32,V(-.27,.6,.2)],[.46,V(-.06,.86,.5)],[.56,V(-.1,.95,.5)],[.66,V(-.06,.5,.74)],[.88,V(-.06,.49,.74)],[1,V(-.14,.66,.5)]];
const HOLD: [number,T.Vector3][]=[[0,V(.16,.4,.74)],[.3,V(.16,.4,.74)],[.44,V(.02,.9,.5)],[.52,V(.26,.84,.42)],[.64,V(.2,.42,.74)],[1,V(.2,.42,.74)]];
// Getting up: sit up off one hand, get a foot under, one knee on the ground, then stand off the other knee.
const UPRIGHT: [number,number][]=[[0,-Q],[.3,0],[1,0]];
const FOLD: [number,number][]=[[0,.1],[.3,-.22],[.46,.42],[.64,.5],[.82,.3],[1,.1]];
const HIP_Y: [number,number][]=[[0,.2],[.3,.2],[.52,.5],[.64,.54],[.86,.82],[1,.86]];
const HIP_Z: [number,number][]=[[0,-.07],[.3,-.05],[.52,.02],[1,0]];
const FEET: [number,T.Vector3][][]=[[[0,V(-.19,.32,.55)],[.3,V(-.17,.145,.42)],[.42,V(-.2,.24,.1)],[.54,V(-.15,.17,-.36)],[.7,V(-.15,.17,-.34)],[.88,V(-.17,.145,-.16)],[1,V(-.18,.145,-.14)]],
 [[0,V(.19,.2,.73)],[.3,V(.19,.145,.6)],[.44,V(.19,.15,.34)],[1,V(.18,.145,.16)]]];
// The left hand, from the ground to the knee. The right one keeps the weapon.
const PUSH: [number,T.Vector3][]=[[0,V(.3,.3,-.3)],[.16,V(.44,.07,-.3)],[.36,V(.4,.07,-.16)],[.5,V(.19,.56,.28)],[.74,V(.19,.62,.24)],[1,V(.19,.8,.2)]];
const FLAT=new T.Quaternion().setFromEuler(new T.Euler(-Q,0,.25)),ROOT=new T.Matrix4(),UNBODY=new T.Matrix4();
const path=(keys: [number,T.Vector3][],t: number)=>{const[p,q,k]=keyed(keys,t);return p.clone().lerp(q,k)};
export function pose(m: MarineModel,t: number,a: MarineAnim){
 const{down}=a,speed=down?0:Math.min(1,Math.hypot(a.moveX,a.moveZ)),th=down?null:a.throwing,haul=!down&&a.dragging,carry=haul?1:th===null?0:Math.min(1,th/.4,(5-th)/.5),low=!a.aiming,run=a.sprinting;
 const job=down||th!==null||haul||a.rise<1?0:smooth(Math.min(1,a.work)),kind=a.workKind,wk=a.workDone,busy=kind==='kick'?0:job;
 const ph=a.travel*(run?2.7:3.1)+m.ph,br=Math.sin(t*1.8+m.ph)*.006,kick=Math.max(0,1-a.sinceShot/Math.min(a.shotGap,.18)),re=Math.sin(Math.PI*a.reload);
 m.body.rotation.set(down?-Q:0,0,0);m.body.position.set(0,down?.2:-.06+br+speed*(Math.abs(Math.sin(ph))*(run?.075:.035)),down?.85:0);
 // Running, the chest turns against the legs and the weight rolls from foot to foot.
 const sway=run?speed*Math.sin(ph):0,pump=run?speed*Math.cos(ph*2):0;m.body.position.x=sway*.06;
 const sit=down?0:a.sit,dip=down?0:a.crouch*.56+sit*.47;m.body.position.y-=dip;
 const yaw=down?0:-.32;m.up.rotation.set(down?.1:run?.24:.07+speed*.07+dip*.55,yaw+(run?-sway*.44:speed*Math.sin(ph)*.05),-sway*.16);m.up.rotation.x+=pump*.07;if(sit>0){m.up.rotation.x+=(.1-m.up.rotation.x)*sit;m.up.rotation.y*=1-sit;m.head.rotation.y*=1-sit}m.head.rotation.set(down?.1:(run?-.16-pump*.03:-.05)+re*.2,down?.5:-yaw+sway*.36,sway*.11);
 if(a.stunned>0&&!down){const k=a.stunned;m.up.rotation.x+=.28*k;m.up.rotation.z+=Math.sin(t*3.1+m.ph)*.13*k;m.head.rotation.x+=.4*k;m.head.rotation.y+=Math.sin(t*4.3)*.3*k}
 if(job>0){const ux=m.up.rotation,hx=m.head.rotation;
  if(kind==='kick'){const l=curve(KICK_LEAN,wk);ux.x+=l*job;hx.x-=l*.6*job;m.body.position.z-=.05*Math.max(0,-l)*job*4}
  else if(kind==='hammer'){const w=curve(WIND,wk);ux.x+=(.08+Math.max(0,w)*.4-ux.x)*job;ux.y+=(w-ux.y)*job;hx.y+=(-w*.8-hx.y)*job;m.body.position.z+=w*.1*job}
  else if(kind==='plant'){ux.x+=(.1+.05*Math.sin(wk*19)-ux.x)*job;ux.y+=(.1*Math.sin(wk*19)-ux.y)*job;hx.x+=(.12-hx.x)*job;hx.y*=1-job}
  else if(kind==='trigger'){const d=smooth(Math.min(1,Math.max(0,(wk-.55)/.3)));ux.x+=(.14+.3*d-ux.x)*job;ux.y*=1-job;hx.x+=(.1+.45*d-hx.x)*job;hx.y+=(.5*d-hx.y)*job;m.body.position.y-=.16*d*job}
  else{ux.x+=(.55+.03*Math.sin(wk*30)-ux.x)*job;ux.y*=1-job;hx.x+=(.15-hx.x)*job;hx.y*=1-job}}
 m.hammer.visible=kind==='hammer'&&job>.5;m.slung.visible=m.role==='breacher'&&!m.hammer.visible;m.strip.visible=kind==='plant'&&job>.5&&wk<.9;m.clacker.visible=kind==='trigger'&&job>.5;m.c4.visible=kind==='c4'&&job>.5&&wk<C4_SET;
 // Down the sights: the head drops onto the stock and the shoulders close up behind it.
 const sg=down||low||run||haul||sit>0?0:smooth(a.sight)*(1-carry)*(1-re)*(1-job);m.head.position.set(-.035*sg,.6-.025*sg,.035*sg);if(sg>0){m.up.rotation.x+=.07*sg;m.head.rotation.x+=(.08-m.up.rotation.x-m.head.rotation.x)*sg;m.head.rotation.z+=.2*sg}
 if(a.back>0&&!down&&th===null){const b=smooth(a.back);m.up.rotation.x+=(-.07+dip*.35-m.up.rotation.x)*b;m.up.rotation.y*=1-b;m.head.rotation.x+=(.02-dip*.2-m.head.rotation.x)*b;m.head.rotation.y+=(a.glance-m.head.rotation.y)*b;m.body.position.z+=.06*b}
 const aid=down||th!==null||haul?0:smooth(Math.min(1,a.aid)),shot=(a.aidDone-SHOT)/(1-SHOT),spin=t*6.5;
 m.roll.visible=aid>.6&&shot<.08;m.jab.visible=aid>.6&&shot>.24;m.wrap.visible=a.bandaged>.06;
 if(aid>0){m.up.rotation.x+=(.58+(shot>0?.05*Math.sin(shot*9):.04*Math.sin(spin))-m.up.rotation.x)*aid;m.up.rotation.y+=(shot>0?0:.07*Math.sin(spin+.6))*aid-m.up.rotation.y*aid;m.head.rotation.x+=(.12-m.head.rotation.x)*aid;m.head.rotation.y*=1-aid;m.body.position.z+=Math.max(0,a.aidReach-.78)*aid}
 const bag=down||th!==null||haul||aid>.05?0:smooth(Math.min(1,a.bag)),bk=a.bagDone,stoop=bag*(1-smooth(Math.min(1,Math.max(0,(bk-.3)/.3)))+smooth(Math.min(1,Math.max(0,(bk-.85)/.15))));
 m.mag.visible=bag>.5&&!a.bagGrenade&&bk>.24&&bk<.8;
 if(bag>0){m.up.rotation.x+=(.3+.5*stoop-m.up.rotation.x)*bag;m.up.rotation.y*=1-bag;m.head.rotation.x+=(.2-m.head.rotation.x)*bag;m.head.rotation.y*=1-bag;m.body.position.y-=(.14+.16*stoop)*bag}
 m.frag.visible=(th!==null&&th>.5&&th<4)||(bag>.5&&a.bagGrenade&&bk>.24&&bk<.8);
 if(th!==null){const tw=curve(TWIST,th),ln=curve(LEAN,th);m.up.rotation.x+=ln;m.up.rotation.y+=tw;m.up.rotation.z+=curve(TILT,th);m.body.rotation.y=tw*.35;m.head.rotation.y-=tw*1.25;m.head.rotation.x+=th<2?curve(LOOK,th):-ln*.6;m.body.position.z+=curve(DRIVE,th);m.body.position.y-=curve(SINK,th)}
 m.pistol.visible=haul;if(haul){m.up.rotation.x+=.3;m.body.position.y-=.16;m.pistol.position.set(-.1,.42+br,.56-kick*.05);m.pistol.rotation.set(-.32-kick*.12,-yaw,0)}
 m.w.flash.visible=!down&&!haul&&a.sinceShot<.045;m.w.flash.rotation.z=a.shots*1.7;
 if(down){m.w.g.position.set(-.55,.1,-.14);m.w.g.rotation.set(-Q,0,.25)}
 else{m.w.g.position.set(-.12,(low?.27:.4)+br-re*.06,.27-kick*.03);m.w.g.rotation.set((low?.42:-.02)-kick*.035-re*.35,-yaw+(low?.3:0)+re*.35,re*.5);
  if(sg>0){m.w.g.position.lerp(V(-.085,.55+a.crouch*.06+br,.33-kick*.03),sg);m.w.g.rotation.x+=(-m.up.rotation.x-kick*.035-m.w.g.rotation.x)*sg}
  // The weapon is carried across the chest and rides the stride a beat behind the shoulders.
  if(run){const lag=speed*Math.sin(ph-.7),hop=speed*Math.cos(ph*2-.9);m.w.g.position.x+=lag*.08;m.w.g.position.y+=.03+hop*.06;m.w.g.position.z+=lag*.03;m.w.g.rotation.x+=hop*.16;m.w.g.rotation.y+=lag*.2;m.w.g.rotation.z+=.12+lag*.28}}
 if(aid>0||bag>0){const b=Math.max(aid,bag);m.w.g.position.lerp(V(-.3,.12,-.1),b);m.w.g.rotation.x+=(1.2-m.w.g.rotation.x)*b;m.w.g.rotation.y+=(.3-m.w.g.rotation.y)*b;m.up.updateMatrix();AID.copy(m.up.matrix).invert()}
 if(!down&&!haul&&sit<=0&&aid<.05&&bag<.05&&job<.05){const u1=smooth(Math.min(1,a.tuckUp))*(1-carry),d1=smooth(Math.min(1,a.tuckDown))*(1-carry);
  // Upright against the wall, or the lean would carry the weapon into it.
  m.up.rotation.x*=1-Math.max(u1,d1)*.85;
  if(u1>0){m.w.g.position.lerp(V(-.11,.36+br-re*.06,.13),u1);m.w.g.rotation.x+=(-1.36-m.up.rotation.x+re*.3-m.w.g.rotation.x)*u1;m.w.g.rotation.y+=(.12-m.w.g.rotation.y)*u1;m.w.g.rotation.z+=(-.1-m.w.g.rotation.z)*u1}
  if(d1>0){m.w.g.position.lerp(V(-.13,.46+br,.1),d1);m.w.g.rotation.x+=(1.5-m.up.rotation.x-m.w.g.rotation.x)*d1;m.w.g.rotation.y+=(.15-m.w.g.rotation.y)*d1}}
 // The weapon hangs on its sling across the body, leaving both hands free.
 if(carry>0||busy>0){const c=Math.max(smooth(carry),busy);m.w.g.position.lerp(V(.1,.14,.24),c);m.w.g.rotation.x+=(.75-m.w.g.rotation.x)*c;m.w.g.rotation.y+=(.75-m.w.g.rotation.y)*c}
 if(sit>0){m.w.g.position.lerp(V(-.03,.02,.36),sit);m.w.g.rotation.x+=(-1.42-m.w.g.rotation.x)*sit;m.w.g.rotation.y*=1-sit}
 // Magazine: gone once it drops, then back in the left hand on its way up. A shotgun takes its shells one by one instead.
 const r0=a.reload,tube=m.w.kind==='shotgun',fresh=smooth(Math.min(1,Math.max(0,(r0-.42)/.26)));m.w.mag.visible=r0<DROPPED||r0>.42;m.w.mag.position.copy(m.w.home);if(r0>.42&&fresh<1)m.w.mag.position.lerpVectors(BELT,m.w.home,fresh);
 const rise=down?1:a.rise,rising=rise<1,stood=rising?smooth(Math.min(1,Math.max(0,(rise-.72)/.28))):1;
 if(rising){const th0=curve(UPRIGHT,rise),hy=curve(HIP_Y,rise),hz=curve(HIP_Z,rise),mix=(from: number,to: number)=>from+(to-from)*stood;
  m.body.rotation.x=th0;m.body.position.set(0,mix(hy-.92*Math.cos(th0),m.body.position.y),mix(hz-.92*Math.sin(th0),m.body.position.z));
  m.up.rotation.x=mix(curve(FOLD,rise),m.up.rotation.x);m.up.rotation.y*=stood;m.head.rotation.x=mix(.1-.25*Math.min(1,rise*3),m.head.rotation.x);m.head.rotation.y=mix(.5*Math.max(0,1-rise*3),m.head.rotation.y);
  // The weapon comes off the ground with them.
  const g=smooth(Math.min(1,Math.max(0,(rise-.12)/.5)));m.w.g.position.lerp(V(-.55,.1,-.14),1-g);m.w.g.quaternion.slerp(FLAT,1-g);
  m.body.updateMatrix();m.up.updateMatrix();UNBODY.copy(m.body.matrix).invert();ROOT.multiplyMatrices(m.body.matrix,m.up.matrix).invert()}
 m.w.g.updateMatrix();
 if(job>0){m.body.updateMatrix();m.up.updateMatrix();UNBODY.copy(m.body.matrix).invert();ROOT.multiplyMatrices(m.body.matrix,m.up.matrix).invert()}
 if(m.hammer.visible){m.hammer.position.copy(path(SWING,wk));m.hammer.quaternion.setFromUnitVectors(AHEAD,path(HEAD,wk).normalize())}
 for(const r of m.arms){const sh=V(r.s*.25*m.big,.45,0);let tg: T.Vector3;
  if(down)tg=V(r.s*(r.s>0?.17:.62),r.s>0?.25:.12,r.s>0?.24:-.08);else tg=V(0,r.s<0?-.02:-.005-re*.12,r.s<0?-.01:m.w.fore-re*.12);if(!down){if(r.s>0&&r0>0){const well=m.w.home.clone().add(V(.01,-.07,0)),rest=V(0,-.005,m.w.fore);if(tube){const c=.5-.5*Math.cos(r0*Math.PI*2*5);tg.copy(BELT).lerp(V(0,-.01,.16),c);if(r0<.1)tg.lerpVectors(rest,tg,r0/.1);if(r0>.9)tg.lerp(rest,(r0-.9)/.1)}else{const[p,q,k]=keyed([[0,rest],[.14,well],[.2,well],[.38,BELT],[.42,BELT],[.68,well],[.75,well],[.9,rest],[1,rest]],r0);tg=p.clone().lerp(q,k)}}tg.applyMatrix4(m.w.g.matrix)}
  const toss=th!==null;if(toss){const[p,q,k]=keyed(r.s<0?THROW:FREE,th);tg.lerp(p.clone().lerp(q,k),smooth(carry))}
  if(aid>0){const[p,q,k]=shot>0?keyed(r.s<0?JAB:HOLD,shot):[V(0,0,0),V(0,0,0),0],to=shot>0?p.clone().lerp(q,k):r.s<0?V(-.02+.17*Math.cos(spin),.52+.11*Math.sin(spin),.72+.07*Math.sin(spin)):V(.17,.44+.015*Math.sin(spin),.7);
   to.y-=m.body.position.y;tg.lerp(to.applyMatrix4(AID),aid)}
  if(bag>0){const crate=V(r.s*.07,.5,.72);crate.y-=m.body.position.y;crate.applyMatrix4(AID);
   // Each magazine goes into the next pouch along the rack, each grenade into one higher up.
   const slot=a.bagGrenade?V(a.bagCount%2?.14:-.1,.41,.2):V(-.135+.09*(a.bagCount%4),.27,.19),hand=r.s<0?keyed([[0,slot],[.25,crate],[.55,slot.clone().add(V(0,.17,.05))],[.78,slot],[1,slot]],bk):keyed([[0,V(.1,.3,.34)],[.25,V(.16,.16,.34)],[.5,slot.clone().add(V(.08,.03,.04))],[.85,slot.clone().add(V(.06,.02,.02))],[1,V(.1,.3,.34)]],bk);
   tg.lerp(hand[0].clone().lerp(hand[1],hand[2]),bag)}
  if(busy>0){const right=r.s<0;let to: T.Vector3;
   if(kind==='hammer')to=path(SWING,wk).addScaledVector(path(HEAD,wk).normalize(),right?.06:.3);
   else if(kind==='plant'){const c=(wk*3)%1,end=smooth(Math.min(1,Math.max(0,(wk-.85)/.1)));to=right?V(-.03,1.62-.8*smooth(c),.46):V(.1,1.6-.25*Math.floor(wk*3),.45);to.lerp(V(r.s*.12,1.2,.46),end)}
   else if(kind==='trigger'){const sq=wk>.92?1:0;to=right?V(-.035,1.17-.02*sq,.36):V(.045,1.13,.33);to.y-=.16*smooth(Math.min(1,Math.max(0,(wk-.55)/.3)))}
   else to=right?path([[0,V(-.24,.72,.16)],[.16,V(-.24,.66,.16)],[.3,V(-.06,.62,.62)],[C4_SET,V(-.03,.52,.72)],[.55,V(-.08,.58,.68)],[1,V(-.08,.56,.7)]],wk):path([[0,V(.18,.6,.4)],[.3,V(.1,.56,.66)],[C4_SET,V(.09,.52,.72)],[1,V(.09,.55,.7)]],wk);
   if(kind==='c4'&&wk>C4_SET){to.x+=.05*Math.sin(wk*44+r.s);to.y+=.04*Math.cos(wk*37+r.s)}
   tg.lerp(to.applyMatrix4(ROOT),busy)}
  if(rising){if(r.s>0){const hand=path(PUSH,rise).applyMatrix4(ROOT),lift=smooth(Math.min(1,rise/.14));tg.lerp(V(.17,.25,.24).lerp(hand,lift),1-stood)}else tg.lerp(V(-.62,.12,-.08),1-smooth(Math.min(1,rise/.22)))}
  if(haul)tg=r.s<0?V(-.1,.4+br,.54-kick*.05):V(.3,-.22,-.34);
  const[e,h]=ik(sh,tg,UA,FA,toss&&r.s<0?V(-.9,th!>2.3?.15:-.6,-.5):V(r.s*.75,-1,-.25));span(r.a,sh,e);span(r.b,e,h);r.h.position.copy(h);r.h.quaternion.copy(m.w.g.quaternion).slerp(LEVEL,Math.max(aid,bag,busy))}
 for(const l of m.legs){const hp=V(l.s*.1,.92,0);let ft: T.Vector3,tilt=0;
  if(down)ft=V(l.s*.19,l.s>0?.12:.3,l.s>0?.0:.12);
  else{const q=ph+(l.s>0?Math.PI:0),stride=(run?.4:.3)*Math.sin(q),stand=1-speed;
   ft=V(l.s*(.1+.08*stand)+a.moveX*stride,.145-br+dip+speed*Math.max(0,Math.cos(q))*(run?.28:.15),l.s*(.14+dip*.5)*stand+a.moveZ*stride);tilt=speed*Math.max(0,-Math.sin(q))*(run?.8:.5)*Math.max(0,a.moveZ);
   if(sit>0)ft.lerp(V(l.s*.15,.145-br+dip,.42),sit);
   // Weight on the back foot in the coil, then a step through with the front one.
   if(th!==null){const st=curve(STEP_,th)*(1-speed);ft.z+=l.s*st;ft.x+=l.s*st*.15}}
  if(rising)ft.lerp(path(FEET[l.s<0?0:1]!,rise).applyMatrix4(UNBODY),1-stood);
  if(kind==='kick'&&job>0&&l.s<0){ft.lerp(path(KICK,wk).applyMatrix4(UNBODY),job);tilt+=curve(SOLE,wk)*job}
  const[kn,an]=ik(hp,ft,TH,SH,V(l.s*.2,0,1));span(l.a,hp,kn);span(l.b,kn,an);l.f.position.copy(an);l.f.rotation.set(tilt,l.s*.18,0)}}
