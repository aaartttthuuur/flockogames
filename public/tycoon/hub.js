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

  const pathMat=new THREE.MeshStandardMaterial({color:0xf0dfbd,roughness:.92}),stone=new THREE.MeshStandardMaterial({color:0xb9aa91,roughness:.9}),darkWood=new THREE.MeshStandardMaterial({color:0x684329,roughness:.86}),waterMat=new THREE.MeshStandardMaterial({color:0x55c9e8,roughness:.22,transparent:true,opacity:.82,emissive:0x0b526a,emissiveIntensity:.18}),greenMat=new THREE.MeshStandardMaterial({color:0x438c46,roughness:1}),flowerMats=[0xff78b7,0xffd34e,0x8d83ff,0xffffff].map(color=>new THREE.MeshStandardMaterial({color,roughness:.72}));
  const paths=new THREE.Group();hub.add(paths);
  const pathBetween=(a,b,width=3.1)=>{const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),mesh=new THREE.Mesh(new THREE.BoxGeometry(width,.055,len),pathMat);mesh.position.set((a[0]+b[0])/2,.065,(a[1]+b[1])/2);mesh.rotation.y=Math.atan2(dx,dz);mesh.receiveShadow=true;paths.add(mesh);};
  [[[-36,-22],[-24,-14]],[[-24,-14],[-12,-7]],[[-12,-7],[0,0]],[[0,0],[12,7]],[[12,7],[25,14]],[[25,14],[35,22]],[[-28,13],[-15,7]],[[-15,7],[0,0]],[[0,0],[15,-8]],[[15,-8],[29,-17]],[[0,0],[0,30]],[[0,0],[0,-30]]].forEach(([a,b])=>pathBetween(a,b));
  const fountain=new THREE.Group();fountain.position.set(17,0,4);hub.add(fountain);
  const basin=new THREE.Mesh(new THREE.CylinderGeometry(3.2,3.55,.48,40),stone);basin.position.y=.24;fountain.add(basin);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(3.15,.19,10,48),cream);rim.rotation.x=Math.PI/2;rim.position.y=.5;fountain.add(rim);
  const water=new THREE.Mesh(new THREE.CircleGeometry(2.85,40),waterMat);water.rotation.x=-Math.PI/2;water.position.y=.5;fountain.add(water);
  const jets=[];for(let i=0;i<5;i++){const jet=new THREE.Mesh(new THREE.CylinderGeometry(.055,.085,1,8),waterMat),a=i/5*Math.PI*2;jet.position.set(Math.cos(a)*.85,.95,Math.sin(a)*.85);fountain.add(jet);jets.push(jet);}
  const centerJet=new THREE.Mesh(new THREE.CylinderGeometry(.11,.17,1.65,10),waterMat);centerJet.position.y=1.05;fountain.add(centerJet);
  const stage=new THREE.Group();stage.position.set(-19,0,10);hub.add(stage);
  const deck=new THREE.Mesh(new THREE.BoxGeometry(10,.55,5.5),darkWood);deck.position.y=.28;stage.add(deck);
  const rug=new THREE.Mesh(new THREE.BoxGeometry(8.8,.08,4.4),canopy[0]);rug.position.set(0,.58,0);stage.add(rug);
  for(const x of [-4.3,4.3]){const speaker=new THREE.Mesh(new THREE.BoxGeometry(.9,1.9,.8),wood);speaker.position.set(x,1.25,-1.7);stage.add(speaker);}
  const arch=new THREE.Mesh(new THREE.TorusGeometry(3.5,.16,8,32,Math.PI),canopy[1]);arch.position.set(0,3.1,-2.5);arch.rotation.z=Math.PI;stage.add(arch);
  const garden=new THREE.Group();garden.position.set(-22,0,-9);hub.add(garden);
  for(let i=0;i<5;i++){const a=i/5*Math.PI*2,x=Math.cos(a)*4.1,z=Math.sin(a)*3.1,bed=new THREE.Mesh(new THREE.CylinderGeometry(1.7,1.85,.28,20),darkWood);bed.position.set(x,.14,z);garden.add(bed);const soil=new THREE.Mesh(new THREE.CircleGeometry(1.58,20),greenMat);soil.rotation.x=-Math.PI/2;soil.position.set(x,.29,z);garden.add(soil);for(let n=0;n<7;n++){const fa=n/7*Math.PI*2,fx=x+Math.cos(fa)*rnd(.25,1.2),fz=z+Math.sin(fa)*rnd(.25,1.2),stem=new THREE.Mesh(new THREE.CylinderGeometry(.025,.035,.5,5),greenMat),bloom=new THREE.Mesh(new THREE.SphereGeometry(.16,8,6),flowerMats[(i+n)%flowerMats.length]);stem.position.set(fx,.55,fz);bloom.position.set(fx,.84,fz);garden.add(stem,bloom);}}
  const board=new THREE.Group();board.position.set(11,0,27);board.rotation.y=-.16;hub.add(board);
  const boardPost=new THREE.Mesh(new THREE.BoxGeometry(.22,3.6,.22),wood);boardPost.position.y=1.8;board.add(boardPost);
  const boardFrame=new THREE.Mesh(new THREE.BoxGeometry(5.8,2.7,.28),darkWood);boardFrame.position.set(0,3.3,0);board.add(boardFrame);
  const boardCanvas=document.createElement('canvas');boardCanvas.width=512;boardCanvas.height=220;const bg=boardCanvas.getContext('2d');bg.fillStyle='#ffe9b7';bg.fillRect(0,0,512,220);bg.fillStyle='#59351e';bg.font='bold 42px sans-serif';bg.textAlign='center';bg.fillText('ACTUALITÉS',256,67);bg.font='bold 25px sans-serif';bg.fillText('Défis · Marché · Rencontres',256,121);bg.font='22px sans-serif';bg.fillText('Bienvenue à Flocko City !',256,170);const boardTex=new THREE.CanvasTexture(boardCanvas);boardTex.colorSpace=THREE.SRGBColorSpace;const boardText=new THREE.Mesh(new THREE.PlaneGeometry(5.15,2.1),new THREE.MeshBasicMaterial({map:boardTex}));boardText.position.set(0,3.3,.24);board.add(boardText);
  const pergola=new THREE.Group();pergola.position.set(-4,0,32);hub.add(pergola);for(const x of [-3.6,3.6])for(const z of [-2.4,2.4]){const post=new THREE.Mesh(new THREE.BoxGeometry(.18,3.2,.18),wood);post.position.set(x,1.6,z);pergola.add(post);}const roof=new THREE.Mesh(new THREE.BoxGeometry(7.5,.22,5.2),darkWood);roof.position.y=3.2;pergola.add(roof);for(let i=0;i<7;i++){const bulb=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),new THREE.MeshStandardMaterial({color:0xffe6a0,emissive:0xffb52e,emissiveIntensity:1.1}));bulb.position.set(-2.8+i*.93,2.75,0);pergola.add(bulb);}
  const cart=new THREE.Group();cart.position.set(25,0,-18);hub.add(cart);const cartBody=new THREE.Mesh(new THREE.BoxGeometry(3.3,1.35,1.8),canopy[1]);cartBody.position.y=.85;cart.add(cartBody);const cartRoof=new THREE.Mesh(new THREE.BoxGeometry(3.7,.18,2.2),canopy[2]);cartRoof.position.y=1.75;cart.add(cartRoof);for(const x of [-1.1,1.1]){const wheel=new THREE.Mesh(new THREE.TorusGeometry(.32,.1,8,16),darkWood);wheel.rotation.y=Math.PI/2;wheel.position.set(x,.35,.92);cart.add(wheel);}
  for(const [x,z] of [[-33,-4],[31,2],[-8,-34],[8,36],[35,-24]]){const pot=new THREE.Mesh(new THREE.CylinderGeometry(.65,.8,.55,12),wood);pot.position.set(x,.28,z);hub.add(pot);const shrub=new THREE.Mesh(new THREE.SphereGeometry(.9,9,7),greenMat);shrub.position.set(x,1.15,z);hub.add(shrub);}
  function makeSpeechBubble(){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=176;const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const material=new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false}),sprite=new THREE.Sprite(material);sprite.scale.set(4.35,1.5,1);sprite.position.y=4.15;sprite.visible=false;let life=0,lastText='';const draw=text=>{if(text===lastText)return;lastText=text;ctx.clearRect(0,0,512,176);ctx.fillStyle='rgba(35,25,20,.93)';ctx.beginPath();ctx.roundRect(12,8,488,142,24);ctx.fill();ctx.fillStyle='#ffd76b';ctx.beginPath();ctx.moveTo(238,148);ctx.lineTo(270,148);ctx.lineTo(255,172);ctx.closePath();ctx.fill();ctx.fillStyle='#fff7e8';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 30px sans-serif';const words=String(text||'').split(/\s+/),lines=[];let line='';for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>438&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);const shown=lines.slice(0,2),start=86-(shown.length-1)*25;shown.forEach((v,i)=>ctx.fillText(v,256,start+i*51));texture.needsUpdate=true;};return{sprite,say(text,seconds=3.8){draw(text);life=seconds;sprite.visible=true;},update(dt){if(life>0){life-=dt;if(life<=0)sprite.visible=false;}},hide(){life=0;sprite.visible=false;}};}
  const npcDefs=[
    {id:'courier',name:'Milo',role:'Logisticien',tint:0x5ca7dc,route:[[-32,-22],[-22,-26],[-12,-22],[-4,-14],[8,-13],[18,-18],[29,-12],[25,-2],[18,7],[8,14],[0,20],[-11,22],[-22,16],[-28,7],[-24,-4]],speed:2.35,scarf:0xffc83a,quest:true,greeting:'Salut ! Les colis vont vite aujourd’hui. Tu viens donner un coup de main ?',smallTalk:['Je connais chaque raccourci de cette place. Enfin… presque !','Le chariot de boissons est mon arrêt préféré pendant les tournées.','Les commandes affluent quand les joueurs améliorent leurs usines.'],gossip:['Nina connaît les capsules mieux que personne. Demande-lui ses secrets !','Bolt répare tout… même les machines qui n’ont pas encore cassé.','Rex organise des défis pour garder tout le monde en forme.']},
    {id:'collector',name:'Nina',role:'Collectionneuse',tint:0xd66ac1,route:[[28,3],[24,14],[16,23],[6,26],[-5,24],[-14,20],[-22,11],[-20,1],[-12,-8],[-1,-12],[10,-7],[20,-2]],speed:2.05,crown:0xffd75a,quest:true,greeting:'Coucou ! Tu as vu les nouvelles couleurs des Flockos ? Je cherche toujours la prochaine rareté.',smallTalk:['Chaque capsule raconte une petite histoire. Regarde bien les détails !','Je note toutes les variantes dans mon carnet, même les plus communes.','Une collection, ça se construit avec patience… et un peu de chance.'],gossip:['Milo prétend connaître la place par cœur. Il se perd encore près de la fontaine.','Louna joue de la musique quand le marché ferme. Elle est vraiment douée.','Paco donne des noms à toutes les fleurs du jardin.']},
    {id:'coach',name:'Rex',role:'Coach',tint:0x66b879,route:[[0,35],[-10,33],[-20,25],[-25,12],[-22,1],[-15,-10],[-5,-18],[7,-20],[19,-15],[27,-7],[30,5],[22,17],[12,28]],speed:2.55,horns:0xffe6bb,quest:true,greeting:'Hé champion ! Prêt à bouger ? La prochaine victoire se prépare maintenant.',smallTalk:['Le secret ? Observer le terrain avant de foncer.','Une équipe qui communique gagne souvent contre une équipe plus rapide.','La zone centrale change de côté ? Garde toujours une sortie de secours.'],gossip:['Milo court tellement qu’il oublie parfois de regarder devant lui.','Nina a un œil incroyable pour repérer les objets rares.','Bolt transforme les vieux morceaux de métal en inventions utiles.']},
    {id:'mechanic',name:'Bolt',role:'Mécano',tint:0xd58b4f,route:[[-35,3],[-32,-8],[-24,-18],[-13,-22],[-1,-24],[13,-20],[24,-13],[29,-3],[25,10],[16,18],[4,23],[-8,21],[-18,13],[-26,4]],speed:2.1,scarf:0x64d9ff,quest:true,greeting:'Oh, salut ! Fais attention où tu marches, j’ai laissé quelques outils près de l’atelier.',smallTalk:['Une machine bien entretenue ne tombe jamais en panne… normalement.','J’aimerais construire un ascenseur jusqu’aux nuages.','La fontaine perd une goutte de temps en temps. Je devrais regarder ça.'],gossip:['Paco connaît toutes les plantes de la ville. Même celles qui n’existent pas.','Rex veut transformer la place en terrain d’entraînement.','Milo m’a demandé une machine pour livrer deux fois plus vite.']},
    {id:'musician',name:'Louna',role:'Musicienne',tint:0xe37bb4,route:[[-18,13],[-14,8],[-10,3],[-14,-3],[-20,-5],[-25,-2],[-24,5]],speed:1.55,scarf:0xffd75a,greeting:'Salut ! Je prépare une petite mélodie pour la place. Tu veux entendre une anecdote ?',smallTalk:['La scène est parfaite au coucher du soleil. Il manque juste un public !','Je compose avec les bruits de la fontaine et les pas des visiteurs.','Un jour, j’aimerais organiser un vrai concert sur la place.'],gossip:['Nina m’a demandé une musique spéciale pour ouvrir ses capsules.','Rex tape du pied dès qu’il entend un rythme.','Milo connaît toutes mes chansons parce qu’il passe ici dix fois par jour.']},
    {id:'gardener',name:'Paco',role:'Jardinier',tint:0x80b86a,route:[[-25,-5],[-22,-10],[-18,-14],[-14,-9],[-18,-4],[-23,-1]],speed:1.35,scarf:0x9de56b,greeting:'Bonjour ! Les fleurs poussent mieux quand on prend le temps de les regarder.',smallTalk:['J’arrose les parterres chaque matin. La ville mérite un peu de couleur.','Ne marche pas sur les jeunes pousses, elles sont encore fragiles !','Je voudrais planter des arbres fruitiers près de la pergola.'],gossip:['Bolt a promis de fabriquer un arrosoir automatique. Je l’attends toujours.','Louna joue parfois pour les fleurs. Je crois qu’elles aiment ça.','Rex vient courir autour des parterres mais il ne les piétine jamais.']},
    {id:'reporter',name:'Zia',role:'Reporter',tint:0xf0a34f,route:[[14,29],[22,25],[28,18],[25,12],[18,13],[12,19],[8,25]],speed:1.8,crown:0x78d6ed,greeting:'Bonjour ! Zia, du journal de la place. Une réaction pour notre édition du jour ?',smallTalk:['Les habitants ont toujours une histoire à raconter. Il suffit de poser une question.','Je prépare un article sur les nouveaux défis Flocko.','La ville change vite. Je note tout pour garder une trace.'],gossip:['On raconte que la fontaine porte bonheur aux collectionneurs…','Le marché est devenu le lieu de rendez-vous préféré de Milo et Nina.','La scène de Louna attire de plus en plus de visiteurs.']}
  ];
  const questNpcs=npcDefs.map((def,index)=>{const p=new Perso(A,{scale:1.02,tint:def.tint,shadow,crown:def.crown||0,horns:def.horns||0,scarf:def.scarf||0}),tag=nameTag(def.name+' · '+def.role,'#fff0c8');tag.position.y=2.55;p.group.add(tag);const bubble=makeSpeechBubble();p.group.add(bubble.sprite);if(def.id==='courier'||def.id==='mechanic'){const bag=new THREE.Mesh(new THREE.BoxGeometry(.58,.52,.48),def.id==='courier'?canopy[2]:darkWood);bag.position.set(.5,.95,.22);p.group.add(bag);}if(def.id==='musician'){const guitar=new THREE.Group();guitar.position.set(.48,.8,.3);const body=new THREE.Mesh(new THREE.SphereGeometry(.35,12,10),canopy[0]);body.scale.set(.78,1.18,.32);guitar.add(body);const neck=new THREE.Mesh(new THREE.BoxGeometry(.12,.9,.12),wood);neck.position.y=.48;guitar.add(neck);p.group.add(guitar);}if(def.id==='gardener'){const can=new THREE.Mesh(new THREE.CylinderGeometry(.18,.22,.34,10),canopy[1]);can.rotation.z=Math.PI/2;can.position.set(.5,.85,.28);p.group.add(can);}if(def.id==='reporter'){const cam=new THREE.Mesh(new THREE.BoxGeometry(.4,.3,.22),darkWood);cam.position.set(.48,1.25,.34);p.group.add(cam);}const [x,z]=def.route[0];p.group.position.set(x,0,z);hub.add(p.group);return{...def,p,bubble,routeIndex:1,wait:0,ph:index*1.7,react:0,talking:false};});
  const socialLines=[['Tu as vu le nouveau kiosque ?','Oui ! Zia a même écrit un article dessus.'],['La fontaine fait un drôle de bruit…','C’est Bolt qui promet de la réparer depuis hier !'],['Tu viens au concert de Louna ?','Bien sûr. Après mon tour au marché !'],['Les défis attirent du monde aujourd’hui.','Alors il faut préparer la place pour les champions.'],['Le jardin est superbe cette semaine.','Paco va être content d’entendre ça.'],['Tu as déjà ouvert une capsule rare ?','Pas encore, mais Nina m’a donné des conseils.'],['On devrait organiser une fête ici.','Zia pourrait annoncer ça dans son journal !']];
  let socialChat=null,nextSocialAt=8;const npcById=id=>questNpcs.find(n=>n.id===id);
  const startSocialChat=t=>{const pairs=[];for(let i=0;i<questNpcs.length;i++)for(let j=i+1;j<questNpcs.length;j++){const a=questNpcs[i],b=questNpcs[j],d=Math.hypot(a.p.group.position.x-b.p.group.position.x,a.p.group.position.z-b.p.group.position.z);pairs.push({a,b,d});}if(!pairs.length){nextSocialAt=t+8;return;}pairs.sort((a,b)=>a.d-b.d);const pair=pairs[0],dx=pair.b.p.group.position.x-pair.a.p.group.position.x,dz=pair.b.p.group.position.z-pair.a.p.group.position.z,d=Math.max(.1,Math.hypot(dx,dz)),mx=(pair.a.p.group.position.x+pair.b.p.group.position.x)/2,mz=(pair.a.p.group.position.z+pair.b.p.group.position.z)/2;socialChat={a:pair.a,b:pair.b,ax:mx-dz/d*1.15,az:mz+dx/d*1.15,bx:mx+dz/d*1.15,bz:mz-dx/d*1.15,phase:'walk',elapsed:0,lines:socialLines[Math.floor(Math.random()*socialLines.length)],shown:0};nextSocialAt=t+25;};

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
    nearestQuestNpc(px,pz){let best=null,dist=5.1;for(const npc of questNpcs){const d=Math.hypot(px-npc.p.group.position.x,pz-npc.p.group.position.z);if(d<dist){dist=d;best={id:npc.id,name:npc.name+' · '+npc.role,shortName:npc.name,role:npc.role,distance:d,quest:!!npc.quest};}}return best;},
    getNpc(id){const npc=npcById(id);return npc?{id:npc.id,name:npc.name,role:npc.role,greeting:npc.greeting,smallTalk:npc.smallTalk,gossip:npc.gossip,quest:!!npc.quest}:null;},
    say(id,text,seconds=4){const npc=npcById(id);if(!npc)return false;npc.bubble.say(text,seconds);npc.react=1.8;return true;},
    setTalking(id,on){const npc=npcById(id);if(npc)npc.talking=!!on;},
    update(dt,t,px,pz){
      if(t>=nextSocialAt&&!socialChat)startSocialChat(t);
      if(socialChat&&socialChat.phase==='walk'){const a=socialChat.a,b=socialChat.b,da=Math.hypot(a.p.group.position.x-socialChat.ax,a.p.group.position.z-socialChat.az),db=Math.hypot(b.p.group.position.x-socialChat.bx,b.p.group.position.z-socialChat.bz);if(da<.7&&db<.7){socialChat.phase='talk';socialChat.elapsed=0;a.bubble.say(socialChat.lines[0],3.4);}}
      if(socialChat&&socialChat.phase==='talk'){socialChat.elapsed+=dt;if(socialChat.elapsed>1.8&&socialChat.shown<1){socialChat.b.bubble.say(socialChat.lines[1],3.4);socialChat.shown=1;}if(socialChat.elapsed>4.1&&socialChat.shown<2){socialChat.a.bubble.say('On se retrouve près du marché !',3.4);socialChat.shown=2;}if(socialChat.elapsed>7.2){socialChat.a.react=1.2;socialChat.b.react=1.2;socialChat=null;nextSocialAt=t+rnd(13,20);}}
      for(const npc of questNpcs){let target=npc.route[npc.routeIndex],speed=npc.speed,move=0;const chatMate=socialChat&&(socialChat.a===npc||socialChat.b===npc);if(chatMate&&socialChat.phase==='walk'){target=socialChat.a===npc?[socialChat.ax,socialChat.az]:[socialChat.bx,socialChat.bz];speed*=1.25;}if(npc.wait>0)npc.wait-=dt;const dx=target[0]-npc.p.group.position.x,dz=target[1]-npc.p.group.position.z,d=Math.hypot(dx,dz);if(npc.talking){npc.p.group.rotation.y=Math.atan2(px-npc.p.group.position.x,pz-npc.p.group.position.z);move=0;}else if(chatMate&&socialChat.phase==='talk'){const other=socialChat.a===npc?socialChat.b:socialChat.a;npc.p.group.rotation.y=Math.atan2(other.p.group.position.x-npc.p.group.position.x,other.p.group.position.z-npc.p.group.position.z);move=0;}else if(d<.65){if(!(chatMate&&socialChat.phase==='walk')){npc.routeIndex=(npc.routeIndex+1)%npc.route.length;npc.wait=rnd(.8,2);}}else if(npc.wait<=0){npc.p.group.position.x+=dx/d*speed*dt;npc.p.group.position.z+=dz/d*speed*dt;npc.p.group.rotation.y=Math.atan2(dx,dz);move=.72;}if(npc.react>0)npc.react=Math.max(0,npc.react-dt);npc.bubble.update(dt);npc.p.update(dt,t,{move,wiggle:npc.react>0?1.25:.14,squash:npc.react>0?.34:.08});}
      water.rotation.z+=dt*.13;centerJet.scale.y=.78+Math.sin(t*3)*.2;jets.forEach((jet,i)=>{jet.scale.y=.72+Math.sin(t*3.4+i*1.3)*.22;});
      for(const f of fans)f.p.update(dt,t,{move:0,wiggle:.8+Math.sin(t*3+f.ph)*.2,squash:Math.sin(t*6+f.ph)*.5+.5});
      const want=Math.atan2(px,pz);let d=want-statue.group.rotation.y;while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;statue.group.rotation.y+=d*Math.min(1,dt*1.5);statue.update(dt,t,{move:0,wiggle:.3,squash:Math.sin(t*2)*.3+.3,look:0});
    },
  };
}
