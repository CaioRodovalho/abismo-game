import * as T from '/three.module.js';
const scene=new T.Scene(),r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setSize(192,192);r.setClearColor(0,0);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.24;
const cam=new T.OrthographicCamera(-1.64,1.64,1.64,-1.64,.1,20);
cam.position.set(0,4.18,7.6);cam.lookAt(0,1.35,0);
document.body.append(r.domElement);
scene.add(new T.HemisphereLight(0xffeedf,0x595772,2.35));
for(const [color,int,xyz] of [[0xffddb9,3.8,[-3,6,4]],[0x97b4ff,1.3,[4,3,2]],[0xffb256,3.2,[2,5,-3]]]){const l=new T.DirectionalLight(color,int);l.position.set(...xyz);scene.add(l)}
const m=(color,roughness=.66,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
const skin=m(0xf3ae7e,.75),inner=m(0xd57662),blush=m(0xd87766,.82),hair=m(0x392628),hL=m(0x543230),
dark=m(0x202333,.45,.06),navy=m(0x364053,.48,.07),metal=m(0xca813e,.37,.48),gold=m(0xffc778,.37,.38),
cream=m(0xe8bd8c,.85),thread=m(0xffd19b),leather=m(0x573538),lL=m(0x7f4c39),sole=m(0x2b2731),steel=m(0x73859a,.36,.57),shiny=m(0xb9d4d7,.29,.36),moss=m(0x42645a),red=m(0xb04d38),scarlet=m(0xc96643),ink=m(0x181624,.36),iris=m(0x514052,.31),white=m(0xfff4de,.49),crystal=m(0x3ec6bc,.29,.2);
const glow=new T.MeshStandardMaterial({color:0xffce79,emissive:0xfd9a34,emissiveIntensity:1.4,roughness:.33}),pin=new T.MeshBasicMaterial({color:0xffeebb});
const form=new T.SphereGeometry(1,24,16);
function mesh(p,g,m,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o}
function egg(p,m,x,y,z,a,b,c){const o=mesh(p,form,m,x,y,z);o.scale.set(a,b,c);return o}
function grp(p,x=0,y=0,z=0){const g=new T.Group();g.position.set(x,y,z);p.add(g);return g}
function box(p,m,x,y,z,a,b,c){return mesh(p,new T.BoxGeometry(a,b,c),m,x,y,z)}
function tube(p,m,ps,rad){const q=ps.map(a=>new T.Vector3(...a));return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(q),16,rad,6,false),m)}
function ring(p,m,x,y,z,a,b){return mesh(p,new T.TorusGeometry(a,b,10,32),m,x,y,z)}
const W=grp(scene),rig=grp(W),torso=grp(rig,0,.96,0);
egg(torso,cream,0,.19,0,.43,.37,.28);egg(torso,leather,0,-.05,.002,.46,.14,.296);egg(torso,lL,0,-.05,.276,.445,.081,.045);
box(torso,metal,0,-.055,.326,.20,.146,.045).rotation.z=-.07;box(torso,sole,0,-.055,.355,.102,.065,.011);
for(const x of [-.245,.245]){tube(torso,lL,[[x,.437,.137],[x*1.02,.33,.238],[x*.8,.13,.267],[x*.67,-.01,.281]],.045);egg(torso,gold,x*.79,.15,.314,.046,.046,.018)}
egg(torso,moss,0,.095,.247,.193,.123,.051);tube(torso,thread,[[-.14,.13,.291],[0,.102,.313],[.14,.13,.29]],.01);
const scarf=grp(torso,0,.397,.04);egg(scarf,red,0,0,0,.306,.121,.261);egg(scarf,scarlet,.145,.015,.206,.137,.083,.065);
const tail=grp(scarf,.18,-.01,.206);egg(tail,red,.053,-.118,.026,.10,.19,.038).rotation.z=.32;
const pack=grp(torso,0,.235,-.23);egg(pack,leather,0,.035,-.09,.366,.382,.237);egg(pack,lL,0,.194,-.215,.306,.195,.13);egg(pack,metal,0,.12,-.334,.071,.071,.022);
const crystalObj=mesh(pack,new T.IcosahedronGeometry(1,0),crystal,-.30,.337,-.19);crystalObj.scale.set(.14,.235,.126);crystalObj.rotation.z=.29;
const mini=mesh(pack,new T.IcosahedronGeometry(1,0),crystal,-.21,.412,-.15);mini.scale.set(.08,.115,.065);mini.rotation.z=-.21;
const head=grp(torso,0,.795,.016);egg(head,hair,0,.03,-.075,.697,.64,.617);egg(head,skin,0,-.061,.121,.64,.535,.49);
for(const d of [-1,1]){egg(head,skin,d*.631,-.12,.127,.129,.151,.09);egg(head,inner,d*.694,-.12,.184,.061,.088,.031);egg(head,hair,d*.492,.158,.410,.178,.263,.083).rotation.z=d*.34;egg(head,hL,d*.578,.08,.337,.085,.23,.104).rotation.z=-d*.20}
for(const [x,y,z,a] of [[-.30,.285,.509,-.58],[-.106,.315,.551,-.69],[.096,.331,.536,-.77],[.282,.34,.484,-.68]]){egg(head,hair,x,y,z,.139,.233,.089).rotation.z=a;egg(head,hL,x-.023,y+.035,z+.053,.064,.15,.029).rotation.z=a}
const eyes=[];
for(const d of [-1,1]){const e=grp(head,d*.221,-.057,.547);e.rotation.y=d*.237;e.rotation.z=d*.05;
egg(e,hair,0,0,0,.119,.156,.036);egg(e,white,0,-.007,.019,.103,.133,.032);egg(e,iris,.013,-.004,.049,.077,.106,.031);egg(e,ink,.016,.005,.068,.055,.084,.022);egg(e,pin,-.015,.048,.086,.032,.032,.012);egg(e,pin,.05,-.037,.079,.013,.014,.007);eyes.push(e);
egg(head,blush,d*.412,-.209,.486,.097,.052,.024).rotation.y=d*.38;tube(head,hair,[[d*.144,.12,.56],[d*.218,.148,.548],[d*.284,.125,.522]],.027)}
egg(head,skin,.003,-.155,.611,.057,.054,.053);tube(head,hair,[[-.096,-.247,.572],[-.048,-.276,.58],[0,-.283,.58],[.053,-.271,.578],[.081,-.242,.572]],.018);
const hat=grp(head,0,.359,-.021);
egg(hat,dark,0,.17,0,.714,.554,.594);egg(hat,navy,0,.284,-.098,.564,.43,.473);egg(hat,metal,0,-.046,.071,.786,.112,.615);egg(hat,dark,0,-.056,.178,.777,.062,.583);egg(hat,gold,0,-.004,.303,.751,.061,.464);egg(hat,metal,0,.415,-.34,.146,.217,.264);egg(hat,dark,0,.417,-.329,.10,.22,.227);
for(const d of [-1,1]){egg(hat,metal,d*.63,.127,.186,.058,.066,.048);egg(hat,gold,d*.65,.14,.206,.031,.036,.027)}
const light=grp(hat,0,.235,.552);light.rotation.x=-.11;
egg(light,dark,0,0,-.028,.239,.223,.13);ring(light,metal,0,0,.053,.163,.065);ring(light,gold,0,0,.092,.159,.019);egg(light,glow,0,0,.066,.145,.143,.077);egg(light,pin,-.047,.045,.136,.043,.029,.013);
tube(light,metal,[[-.103,.091,.134],[-.067,.106,.146],[.08,.106,.141],[.115,.075,.132]],.012);
const arms=[];
for(const d of [-1,1]){const a=grp(torso,d*.37,.29,.005);egg(a,cream,0,-.173,0,.15,.224,.152);egg(a,lL,0,-.311,.013,.126,.1,.123);egg(a,leather,0,-.412,.034,.127,.143,.109);egg(a,lL,-d*.068,-.365,.079,.057,.078,.055);arms.push(a)}
const pick=grp(arms[1],.003,-.416,.08);pick.rotation.z=-.58;
mesh(pick,new T.CylinderGeometry(.040,.049,.72,9),lL,0,.12,0);mesh(pick,new T.CylinderGeometry(.052,.05,.16,9),leather,0,-.149,0);
const h=new T.Shape();h.moveTo(-.36,.24);h.quadraticCurveTo(-.34,.513,-.046,.59);h.quadraticCurveTo(.197,.642,.318,.451);h.quadraticCurveTo(.357,.382,.322,.342);h.quadraticCurveTo(.225,.48,.083,.451);h.quadraticCurveTo(-.155,.49,-.36,.24);
mesh(pick,new T.ExtrudeGeometry(h,{depth:.036,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.026,bevelThickness:.03,curveSegments:9}),steel,0,0,-.027);
tube(pick,shiny,[[-.32,.31,.014],[-.24,.462,.017],[-.02,.571,.020],[.154,.562,.015],[.26,.502,.009]],.014);egg(pick,metal,0,.51,.039,.089,.086,.043);
const legs=[];
for(const d of [-1,1]){
const a=grp(rig,d*.223,.844,0);egg(a,navy,0,-.216,.01,.17,.269,.167);
const c=grp(a,0,-.345,0);egg(c,leather,0,-.122,.031,.177,.203,.174);egg(c,lL,0,-.087,.044,.173,.095,.194);
const b=grp(c,0,-.319,.048);egg(b,sole,0,-.055,.074,.201,.083,.277);egg(b,lL,0,.003,.097,.193,.113,.262);egg(b,leather,0,.037,.024,.156,.123,.192);tube(b,metal,[[-.098,.076,.178],[0,.089,.196],[.098,.076,.178]],.02);legs.push([a,c,b]);
}
window.actor = (yaw, phase, walk, dig, blink, pose = '') => {
  const c = Math.cos(phase), s = Math.sin(phase);
  const loosen = Math.abs(dig);
  const impact = Math.max(0, -dig);
  W.rotation.y = yaw;
  rig.rotation.x = walk * .045 + impact * .15;
  rig.rotation.z = -walk * .05 * c;
  rig.position.y = -.034;
  torso.rotation.y = .14 * s * walk - dig * .17;
  torso.rotation.z = .047 * c * walk - .075 * dig;
  torso.position.y = .96 + (pose === 'breathe' ? .021 : 0) - impact * .057;
  head.rotation.y = -.10 * Math.sin(yaw) + walk * .085 * Math.sin(phase - .38) - dig * .14;
  head.rotation.z = walk * .071 * Math.sin(phase - .6) + .10 * dig;
  head.rotation.x = walk * .048 * c + impact * .16 - Math.max(0, dig) * .13;
  head.position.y = .795 + (pose === 'breathe' ? .008 : 0);
  pack.rotation.x = walk * .21 * Math.sin(phase - .63) - dig * .12;
  pack.rotation.z = walk * .14 * Math.cos(phase - .85) + impact * .075;
  tail.rotation.y = walk * .34 * Math.cos(phase - .55) + .22 * dig;
  pick.rotation.z = -.58 + .57 * dig;
  pick.rotation.x = impact * .36;
  for (let i = 0; i < 2; i++) {
    const swing = (i ? -1 : 1) * s;
    const [leg, calf, boot] = legs[i];
    leg.rotation.x = .64 * swing * walk + (i ? -.04 : .06) * loosen;
    leg.rotation.z = (i ? 1 : -1) * (.02 + .048 * loosen);
    calf.rotation.x = -.62 * Math.max(0, -swing) * walk - .14 * impact;
    boot.rotation.x = (.30 * Math.max(0, -swing) - .13 * swing) * walk + impact * .055;
    arms[i].rotation.z = (i ? 1 : -1) * (.23 + .068 * c * walk + .08 * impact);
    arms[i].rotation.x = -.51 * swing * walk + (i ? -.22 - dig * 1.64 : .034 + .32 * dig);
  }
  if (pose === 'cheer') {
    arms[0].rotation.z = -1.65;
    arms[0].rotation.x = -.75;
    head.rotation.z = .085;
  } else if (pose === 'hurt') {
    head.rotation.x = .22;
    head.rotation.z = -.23;
    arms[1].rotation.z = .65;
  }
  for (const eye of eyes) eye.scale.y = 1 - .92 * blink;
  // Apoio no chão: usa a sola que está mais baixa em cada pose como referência.
  scene.updateMatrixWorld(true);
  const center = new T.Vector3(0, -.055, .074);
  let bottom = Infinity;
  for (const [,,boot] of legs) {
    const p = center.clone().applyMatrix4(boot.matrixWorld);
    const e = boot.matrixWorld.elements;
    bottom = Math.min(bottom, p.y - Math.hypot(e[1] * .201, e[5] * .083, e[9] * .277));
  }
  rig.position.y += .025 - bottom;
  r.render(scene, cam);
  return r.domElement.toDataURL('image/png').split(',')[1];
};
window.actor(.10, 0, 0, 0, 0);
