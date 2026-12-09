import * as THREE from 'three';
import { Perso } from './chars.js';
import { circleMask, rnd, nameTag } from './kit.js';
import { RING } from './plot.js';

/* La place centrale : statue dorée, manège de minis-Flockos, fans, ballons, médaillons, drapeaux et tête géante à l'horizon. */
export const PLAZA_R = 49;

function plazaTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), m = 512;
  g.fillStyle = '#e8e0cf'; g.fillRect(0, 0, 1024, 1024);
  const rings = [[500, '#e8e0cf'], [440, '#f3c1d6'], [400, '#e8e0cf'], [300, '#ffd98a'], [250, '#e8e0cf'], [170, '#f3c1d6'], [120, '#ffc83a']];
  for (const [r, col] of rings) { g.fillStyle = col; g.beginPath(); g.arc(m, m, r, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(120,100,80,.35)'; g.lineWidth = 3;
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; g.beginPath(); g.moveTo(m + Math.cos(a) * 130, m + Math.sin(a) * 130); g.lineTo(m + Math.cos(a) * 500, m + Math.sin(a) * 500); g.stroke(); }
  const t = new THREE.CanvasTexture(g.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildHub(scene, A, portrait, { shadow = true } = {}) {
  const hub = new THREE.Group(); scene.add(hub);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(PLAZA_R, 72), new THREE.MeshStandardMaterial({ map: plazaTexture(), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; floor.receiveShadow = true; hub.add(floor);

  // statue : le perso en or, géant, sur son piédestal. Il tourne la tête et le corps vers le joueur.
  const statue = new Perso(A, { gold: true, scale: 5.2, shadow }); statue.group.position.y = 1.4;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 1.4, 32), new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.8, roughness: 0.3 })); ped.position.y = 0.7; ped.castShadow = ped.receiveShadow = true;
  const sign = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.15, 8, 48), new THREE.MeshStandardMaterial({ color: 0xff7aa8, emissive: 0x551028 })); sign.rotation.x = Math.PI / 2; sign.position.y = 0.15;
  hub.add(ped, statue.group, sign);

  // La place centrale reste dégagée : plus de manège tournant autour de la statue.

  // Petit marché vivant : stands, caisses, bancs et lampadaires pour habiller la place.
  const market = new THREE.Group(); hub.add(market);
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5632, roughness: 0.82 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xffe6bb, roughness: 0.75 });
  const canopy = [0xff7aa8, 0x64c9ff, 0xffc83a].map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.66 }));
  const standAt = (x,z,i) => {
    const g = new THREE.Group(); g.position.set(x,0,z); market.add(g);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2,1.05,2.1),wood); counter.position.y=.54; g.add(counter);
    for (const [px,pz] of [[-1.8,-.8],[1.8,-.8],[-1.8,.8],[1.8,.8]]) { const post=new THREE.Mesh(new THREE.BoxGeometry(.14,2.8,.14),wood); post.position.set(px,1.45,pz); g.add(post); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.7,.22,2.7),canopy[i]); roof.position.y=2.9; roof.castShadow=true; g.add(roof);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(4.7,.5,.18),cream); awning.position.set(0,2.55,1.34); g.add(awning);
    for(let n=0;n<3;n++){const crate=new THREE.Mesh(new THREE.BoxGeometry(.55,.48,.55),n%2?cream:wood);crate.position.set(-1.25+n*1.15,1.28,.15);g.add(crate);}
    return g;
  };
  standAt(-28,-20,0); standAt(28,-20,1); standAt(0,34,2);
  for (let i=0;i<6;i++) {
    const a=i/6*Math.PI*2, x=Math.sin(a)*43, z=Math.cos(a)*43;
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.07,.12,4.6,8),wood); pole.position.set(x,2.3,z); market.add(pole);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.28,12,8),new THREE.MeshStandardMaterial({color:0xffe6a0,emissive:0xffb52e,emissiveIntensity:1.3})); lamp.position.set(x,4.7,z); market.add(lamp);
  }
  for (const x of [-18,18]) {
    const bench=new THREE.Group(); bench.position.set(x,0,0); market.add(bench);
    const seat=new THREE.Mesh(new THREE.BoxGeometry(4,.22,.85),wood); seat.position.y=.72; bench.add(seat);
    for(const z of [-.3,.3]){const leg=new THREE.Mesh(new THREE.BoxGeometry(3.5,.7,.12),wood);leg.position.set(0,.35,z);bench.add(leg);}
  }
  const npcDefs = [
    {id:'courier',name:'Milo · Logisticien',tint:0x5ca7dc,route:[[0,-39],[12,-36],[20,-28],[12,-36]],speed:2.1,scarf:0xffc83a},
    {id:'collector',name:'Nina · Collectionneuse',tint:0xd66ac1,route:[[38,0],[35,12],[28,22],[35,12]],speed:1.8,crown:0xffd75a},
    {id:'coach',name:'Rex · Coach',tint:0x66b879,route:[[0,39],[-12,36],[-20,28],[-12,36]],speed:2.35,horns:0xffe6bb},
    {id:'mechanic',name:'Bolt · Mécano',tint:0xd58b4f,route:[[-38,0],[-35,-12],[-28,-22],[-35,-12]],speed:1.9,scarf:0x64d9ff},
  ];
  const questNpcs = npcDefs.map((def,index)=>{
    const p=new Perso(A,{scale:1.02,tint:def.tint,shadow,crown:def.crown||0,horns:def.horns||0,scarf:def.scarf||0});
    const tag=nameTag(def.name,'#fff0c8'); tag.position.y=2.55; p.group.add(tag);
    const [x,z]=def.route[0]; p.group.position.set(x,0,z); hub.add(p.group);
    return { ...def, p, routeIndex:1, wait:0, ph:index*1.7 };
  });

  // fans : un cercle de persos qui acclament la statue
  const fans = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2, r = 27, p = new Perso(A, { scale: 1, shadow });
    p.group.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); p.group.rotation.y = a + Math.PI; hub.add(p.group); fans.push({ p, ph: rnd(0, 6) });
  }

  // médaillons et ballons à la tête du perso
  const mask = circleMask();
  const medMat = new THREE.SpriteMaterial({ map: portrait, alphaMap: mask, transparent: true, fog: false });
  const balloons = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(medMat); const sc = rnd(2.2, 3.6); s.scale.set(sc, sc, 1);
    const a = (i / 14) * Math.PI * 2, r = rnd(17, 40), h = rnd(8, 18); s.position.set(Math.sin(a) * r, h, Math.cos(a) * r); hub.add(s);
    balloons.push({ s, a, r, h, ph: rnd(0, 6), sp: rnd(0.03, 0.07) * (i % 2 ? 1 : -1) });
  }
  // sa tête géante à l'horizon, partout autour du monde
  const skyMat = new THREE.SpriteMaterial({ map: portrait, alphaMap: mask, transparent: true, fog: false });
  for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(skyMat); const a = (i / 12) * Math.PI * 2 + 0.26; s.position.set(Math.sin(a) * 170, 55, Math.cos(a) * 170); s.scale.setScalar(52); hub.add(s); }

  // mâts et drapeaux sur le pourtour de la place
  const nF = 24, poleGeo = new THREE.BoxGeometry(0.1, 5, 0.1), flagGeo = new THREE.PlaneGeometry(1.9, 1.9);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0xc9c2b4 }), nF);
  const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshBasicMaterial({ map: portrait, side: THREE.DoubleSide }), nF);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), ps = new THREE.Vector3();
  for (let i = 0; i < nF; i++) {
    const a = ((i >> 1) * 30 + 15 + (i & 1 ? 6 : -6)) * Math.PI / 180, r = PLAZA_R - 1.2, x = Math.sin(a) * r, z = Math.cos(a) * r;
    m4.compose(ps.set(x, 2.5, z), q.identity(), one); poles.setMatrixAt(i, m4);
    m4.compose(ps.set(x, 4.2, z), q.setFromEuler(e.set(0, a, 0)), one); flags.setMatrixAt(i, m4);
  }
  hub.add(poles, flags);

  // arbres autour du monde (instanciés, sans ombre)
  const nT = 70, trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 3, 7), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 }), nT);
  const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), new THREE.MeshStandardMaterial({ color: 0x3d9a3d, roughness: 0.9 }), nT);
  for (let i = 0; i < nT; i++) {
    const a = (i / nT) * Math.PI * 2 + rnd(-0.03, 0.03), r = RING + 28 + rnd(0, 40), x = Math.sin(a) * r, z = Math.cos(a) * r, s = rnd(1.3, 2.4), h = rnd(2.2, 3.6);
    m4.compose(ps.set(x, h / 2, z), q.identity(), one.set(1, h / 3, 1)); trunk.setMatrixAt(i, m4);
    m4.compose(ps.set(x, h + s * 0.5, z), q.identity(), one.set(s, s, s)); leaf.setMatrixAt(i, m4);
  }
  hub.add(trunk, leaf);

  return {
    hub, statue,
    nearestQuestNpc(px,pz) {
      let best=null, dist=4.8;
      for(const npc of questNpcs){const d=Math.hypot(px-npc.p.group.position.x,pz-npc.p.group.position.z);if(d<dist){dist=d;best={id:npc.id,name:npc.name,distance:d};}}
      return best;
    },
    update(dt, t, px, pz) {
      for(const npc of questNpcs){
        if(npc.wait>0) npc.wait-=dt;
        const target=npc.route[npc.routeIndex], dx=target[0]-npc.p.group.position.x, dz=target[1]-npc.p.group.position.z, d=Math.hypot(dx,dz);
        if(d<0.55){npc.routeIndex=(npc.routeIndex+1)%npc.route.length;npc.wait=0.45+Math.sin(t+npc.ph)*0.3;npc.p.group.rotation.y+=Math.PI/2;}
        else if(npc.wait<=0){npc.p.group.position.x+=dx/d*npc.speed*dt;npc.p.group.position.z+=dz/d*npc.speed*dt;npc.p.group.rotation.y=Math.atan2(dx,dz);}
        npc.p.update(dt,t,{move:npc.wait<=0&&d>=0.55?0.72:0,wiggle:0.14,squash:0.08});
      }
      for (const f of fans) f.p.update(dt, t, { move: 0, wiggle: 0.8 + Math.sin(t * 3 + f.ph) * 0.2, squash: Math.sin(t * 6 + f.ph) * 0.5 + 0.5 });
      // la statue suit le joueur du regard
      const want = Math.atan2(px, pz); let d = want - statue.group.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      statue.group.rotation.y += d * Math.min(1, dt * 1.5);
      statue.update(dt, t, { move: 0, wiggle: 0.3, squash: Math.sin(t * 2) * 0.3 + 0.3, look: 0 });
    },
  };
}
