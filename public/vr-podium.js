import * as THREE from './vendor/three/three.module.min.js';

const turn = Math.PI * 2;
const width = .88, depth = .48;
const dialX = -.195, radius = .184;

// Coordinates on the inclined desk use +Y towards its far edge and +Z out
// of its surface. Both the moving hardware and the picking plane use this frame.
export function createPodium(scene, places) {
  const root = new THREE.Group();
  root.name = 'Time podium';
  const face = new THREE.Group();
  face.rotation.x = -Math.PI * .29;
  root.add(face);
  scene.add(root);

  const wood = new THREE.MeshStandardMaterial({ color: 0x815d40, roughness: .95 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd9b66c, roughness: .56, metalness: .12, emissive: 0x322811 });
  function part(parent, geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  const post = part(root, new THREE.CylinderGeometry(.085,.12,1,10), wood, 0,.5,0);
  part(root, new THREE.CylinderGeometry(.18,.25,.09,10), wood, 0,.035,0);
  part(face, new THREE.BoxGeometry(width+.032,depth+.032,.055),wood,0,0,-.032);

  part(face, new THREE.BoxGeometry(.34,.20,.085),wood,0,0,-.094);

  const canvas = document.createElement('canvas');
  canvas.width = 1408;
  canvas.height = 768;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  part(face,new THREE.PlaneGeometry(width,depth),new THREE.MeshBasicMaterial({map:texture}),0,0,0);
  const pivot = new THREE.Group();
  pivot.position.set(dialX,0,.006);
  face.add(pivot);
  part(pivot,new THREE.BoxGeometry(.012,radius*.80,.008),brass,0,radius*.40,.006);
  const knob = part(pivot,new THREE.SphereGeometry(.019,16,10),brass,0,radius*.80,.014);
  knob.scale.z = .8;
  part(pivot,new THREE.SphereGeometry(.018,16,10),brass,0,0,.01);
  part(face,new THREE.TorusGeometry(radius,.004,8,72),brass,dialX,0,.005);

  const firstY = .124, step = .059;
  const plaques = places.map((place,i) => ({place, x:.224, y:firstY-i*step, w:.35, h:.049}));
  const scale = canvas.width/width;
  function words(t,x,y,size,color,font='system-ui') {
    ctx.font = '500 ' + size + 'px ' + font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t,(x+width/2)*scale,(depth/2-y)*scale, .34*scale);
  }
  const readout = document.createElement('canvas');
  readout.width = 192; readout.height = 48;
  const ink = readout.getContext('2d');
  const readoutTexture = new THREE.CanvasTexture(readout);
  readoutTexture.colorSpace = THREE.SRGBColorSpace;
  part(face, new THREE.PlaneGeometry(.115,.034),
    new THREE.MeshBasicMaterial({map:readoutTexture}),dialX,-.209,.001);
  let lastPlace, lastMinute;
  function update(hour, current) {
    pivot.rotation.z = -hour/24*turn;
    const minute = Math.floor(hour*60+1e-8)%1440;
    if (minute !== lastMinute) {
      lastMinute = minute;
      ink.fillStyle = '#342a21';
      ink.fillRect(0,0,192,48);
      ink.fillStyle = '#fff0cc';
      ink.font = '500 38px system-ui';
      ink.textAlign = 'center';
      ink.textBaseline = 'middle';
      const clock = String(Math.floor(minute/60)).padStart(2,'0') + ':' + String(minute%60).padStart(2,'0');
      ink.fillText(clock,96,24);
      readoutTexture.needsUpdate = true;
    }
    if (current === lastPlace) return;
    lastPlace = current;
    ctx.fillStyle = '#473527';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    const cx=(dialX+width/2)*scale, cy=canvas.height/2;
    ctx.fillStyle = '#1e302c';
    ctx.beginPath(); ctx.arc(cx,cy,radius*scale,0,turn);ctx.fill();
    for(let i=0;i<96;i++) {
      const a=i/96*turn, major=i%4===0;
      const start=(radius-(major ? .018 : .008))*scale, end=(radius-.004)*scale;
      ctx.strokeStyle=major?'#e1c789':'#869c87';
      ctx.lineWidth=major?3:1.5;
      ctx.beginPath();ctx.moveTo(cx+start*Math.sin(a),cy-start*Math.cos(a));
      ctx.lineTo(cx+end*Math.sin(a),cy-end*Math.cos(a));ctx.stroke();
      if(i%12===0) words(String(i/4).padStart(2,'0'),dialX+.14*Math.sin(a),.14*Math.cos(a),26,'#f6e3b4');
    }
    words('SOLAR TIME',dialX,.205,28,'#f3dfb4');
    words('CHOOSE A PLACE',.224,.198,32,'#f3dfb4');
    words('Controls  ›', .224, -.193, 34, '#ffdf9c');
    for(const p of plaques) {
      const active = p.place.name===current;
      ctx.fillStyle=active?'#d8c28f':'#293b34';
      ctx.fillRect((p.x-p.w/2+width/2)*scale,(depth/2-p.y-p.h/2)*scale,p.w*scale,p.h*scale);
      words((active?'✓  ':'')+p.place.name,p.x,p.y,37,active?'#192b24':'#f2e7cc');
    }
    texture.needsUpdate = true;
  }

  function position(head, forward) {
    const heading = new THREE.Vector3(forward.x,0,forward.z);
    if(heading.lengthSq()<.01) heading.set(0,0,-1);
    heading.normalize();
    root.position.copy(head).addScaledVector(heading,.86);
    root.position.y = 0;
    root.rotation.y = Math.atan2(-heading.x,-heading.z);
    face.position.y = THREE.MathUtils.clamp(head.y-.48,.53,1.04);
    // End below the low edge of the tilted top, with a crosspiece at the join.
    post.scale.y = face.position.y - .135;
    post.position.y = post.scale.y/2;
    root.updateMatrixWorld(true);
  }

  const localRay = new THREE.Ray(), inverse = new THREE.Matrix4(), point = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0,0,1),0);
  // A controller held against the dial can turn it by hand even when its
  // pointing direction misses the desk. Use the desk plane for distant rays.
  // Include half the gap around each painted name in its hit area.
  function placeAt(x, y, distance) {
    if (Math.abs(x-.224) < .175 && Math.abs(y+.193) < .029) return {kind:'controls',distance};
    const plaque = plaques.find(p => Math.abs(x-p.x) <= p.w/2+.005 && Math.abs(y-p.y) <= step/2);
    return plaque ? {kind:'place', place:plaque.place, distance} : null;
  }

  function touch(ray, dragging=false) {
    inverse.copy(face.matrixWorld).invert();
    point.copy(ray.origin).applyMatrix4(inverse);
    if (!dragging && Math.abs(point.z) <= .065) {
      const hit = placeAt(point.x, point.y, 0);
      if (hit) return hit;
    }
    const dx = point.x - dialX, dy = point.y;
    const r = Math.hypot(dx,dy);
    if (r < .025 || r > radius + (dragging ? .13 : .025) || Math.abs(point.z) > (dragging ? .16 : .065)) return null;
    return {kind:'dial', angle:Math.atan2(dx,dy), distance:0, near:true};
  }

  function pick(ray, dragging=false) {
    inverse.copy(face.matrixWorld).invert();
    localRay.copy(ray).applyMatrix4(inverse);
    if(localRay.direction.z>=-.001 || !localRay.intersectPlane(plane,point)) return null;
    const dx=point.x-dialX, dy=point.y;
    const distance=Math.hypot(dx,dy);
    if(distance>.018 && (dragging || distance<=radius+.012)) {
      return {kind:'dial', angle:Math.atan2(dx,dy), distance:point.distanceTo(localRay.origin)};
    }
    const place = placeAt(point.x, point.y, point.distanceTo(localRay.origin));
    if (place) return place;
    if(Math.abs(point.x)<width/2 && Math.abs(point.y)<depth/2) return {kind:'desk',distance:point.distanceTo(localRay.origin)};
    return null;
  }
  // Grab at any point on the rim without jumping the clock to that point.
  let offset = 0;
  function grab(hit) { offset = -pivot.rotation.z-hit.angle; }
  function hourAt(hit) { return THREE.MathUtils.euclideanModulo(hit.angle+offset,turn)*24/turn; }
  position(new THREE.Vector3(0,1.45,0),new THREE.Vector3(0,0,-1));
  return {update, position, pick, touch, grab, hourAt};
}
