import * as THREE from './vendor/three/three.module.min.js';

const rad = Math.PI / 180;
const fieldRadius = 1.2 * rad;
const azimuth = v => Math.atan2(v.x, -v.z);
const elevation = v => Math.asin(THREE.MathUtils.clamp(v.y, -1, 1));

export function createTelescope(scene, astronomy, canvas, caption) {
  const stand = new THREE.Group();
  stand.name = 'Clearing telescope';
  scene.add(stand);
  const tube = new THREE.Group();
  tube.rotation.order = 'YXZ';
  stand.add(tube);
  const brass = new THREE.MeshStandardMaterial({ color: 0xc49a59, metalness: .44, roughness: .42 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x34514a, roughness: .34 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x895f38, roughness: .85 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x303534, roughness: .72 });
  function cylinder(parent, material, radius, endRadius, length) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, endRadius, length, 20), material);
    parent.add(mesh);
    return mesh;
  }
  function barrel(material, radius, length, z) {
    const mesh = cylinder(tube, material, radius, radius, length);
    mesh.position.z = z;
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
  const body = barrel(enamel, .059, .46, -.045);
  body.name = 'Telescope barrel';
  barrel(brass, .068, .07, -.255);
  barrel(brass, .064, .026, .11);
  barrel(rim, .046, .095, .214);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false });
  const ocular = new THREE.Mesh(new THREE.CircleGeometry(.04, 48), glass);
  ocular.position.z = .263;
  tube.add(ocular);

  // This second viewing port faces the observer even when the tube points straight up.
  const viewer = new THREE.Group();
  stand.add(viewer);
  const collar = cylinder(viewer, brass, .13, .13, .032);
  collar.rotation.x = Math.PI / 2;
  const port = new THREE.Mesh(new THREE.CircleGeometry(.12, 64), glass);
  port.name = 'Telescope viewing port';
  port.position.z = .018;
  viewer.add(port);
  const plaque = document.createElement('canvas');
  plaque.width = 512;
  plaque.height = 112;
  const ink = plaque.getContext('2d');
  const plaqueMap = new THREE.CanvasTexture(plaque);
  plaqueMap.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.36, .079), new THREE.MeshBasicMaterial({map:plaqueMap}));
  plate.position.set(0, -.173, .02);
  viewer.add(plate);
  const arm = cylinder(stand, brass, .018, .018, .20);
  const legs = Array.from({length:3}, () => cylinder(stand, wood, .019, .032, 1));
  const mast = cylinder(stand, brass, .027, .036, .28);
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const east = new THREE.Vector3();
  const vertical = new THREE.Vector3();
  let yaw = 0, pitch = 35 * rad, tracking;
  function orient() {
    tube.rotation.set(pitch, -yaw, 0, 'YXZ');
    axis.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch));
  }
  function position(head, forward) {
    const ahead = new THREE.Vector3(forward.x, 0, forward.z).normalize();
    if (!ahead.lengthSq()) ahead.set(0,0,-1);
    stand.position.copy(head).addScaledVector(ahead,.68).addScaledVector(east.crossVectors(ahead,up),.77);
    stand.position.y = 0;
    const height = Math.max(.72, head.y - .22);
    tube.position.y = height;
    mast.position.y = height - .14;
    for (const [index, leg] of legs.entries()) {
      const angle = index * 2*Math.PI/3;
      const foot = new THREE.Vector3(.24*Math.sin(angle), 0, .24*Math.cos(angle));
      const delta = new THREE.Vector3(0,height-.26,0).sub(foot);
      leg.scale.y = delta.length();
      leg.position.copy(foot).addScaledVector(delta,.5);
      leg.quaternion.setFromUnitVectors(up,delta.normalize());
    }
    const towardHead = new THREE.Vector3().subVectors(head,stand.position).setY(0).normalize();
    viewer.position.copy(towardHead).multiplyScalar(.20);
    viewer.position.y = height-.25;
    arm.position.copy(towardHead).multiplyScalar(.10);
    arm.position.y = viewer.position.y;
    arm.quaternion.setFromUnitVectors(up,towardHead);
    viewer.rotation.set(.0, Math.atan2(towardHead.x,towardHead.z), 0, 'YXZ');
    viewer.rotateX(-.32);
    stand.updateMatrixWorld(true);
  }
  orient();
  position(new THREE.Vector3(0,1.45,0),new THREE.Vector3(0,0,-1));

  const raycaster = new THREE.Raycaster();
  const local = new THREE.Vector3();
  const pickables = [...tube.children, port, collar];
  function pick(ray) {
    tube.worldToLocal(local.copy(ray.origin));
    if (Math.hypot(local.x,local.y)<.085 && local.z>-.30 && local.z<.27) return {kind:'scope',distance:0};
    raycaster.ray.copy(ray);
    const hit = raycaster.intersectObjects(pickables,false)[0];
    return hit && {kind:'scope',distance:hit.distance};
  }
  function turn(dx,dy) {
    if (Math.abs(dx)+Math.abs(dy)<1e-6) return;
    tracking = undefined;
    yaw = THREE.MathUtils.euclideanModulo(yaw+dx, Math.PI*2);
    pitch = THREE.MathUtils.clamp(pitch+dy,0,Math.PI/2-.001);
    orient();
  }
  const last = new THREE.Vector3();
  function grab(direction) { last.copy(direction); }
  function drag(direction) {
    const dx = azimuth(direction)-azimuth(last);
    turn(Math.atan2(Math.sin(dx), Math.cos(dx)), elevation(direction)-elevation(last));
    last.copy(direction);
  }
  function aim(name) {
    const body = astronomy.field().bodies.find(item => item.name === name);
    if (!body?.visible) return false;
    tracking = body;
    return true;
  }

  const ctx = canvas.getContext('2d');
  const size = canvas.width, mid = size/2, scale = mid/Math.tan(fieldRadius);
  const pictures = new Map();
  function illustration(name, instant) {
    const stamp = Math.floor(instant.getTime()/600000);
    let picture = pictures.get(name);
    if (picture?.stamp === stamp) return picture.canvas;
    const image = picture?.canvas || document.createElement('canvas');
    image.width = image.height = 300;
    const light = Astronomy.Illumination(name,instant);
    window.drawTelescopeBody(image.getContext('2d'), name, light.phase_fraction,
      name === 'Moon' ? Astronomy.MoonPhase(instant)/360 : 0);
    pictures.set(name,{canvas:image,stamp});
    return image;
  }
  let lastKey, lastCaption, firstView = true;
  function update(settings) {
    const field = astronomy.field();
    if (!field.instant) return;
    if (firstView) {
      tracking = field.bodies.find(body => body.name === settings.target && body.visible)
        || field.bodies.find(body => body.visible);
      firstView = false;
    }
    if (tracking?.visible) {
      local.copy(tracking.position).normalize();
      yaw = azimuth(local);
      pitch = elevation(local);
      orient();
    } else tracking = undefined;
    const key = [field.key,Math.round(yaw*20000),Math.round(pitch*20000),settings.stars,tracking?.name].join('/');
    if (key===lastKey) return;
    lastKey = key;
    east.set(Math.cos(yaw),0,Math.sin(yaw));
    vertical.crossVectors(east,axis);
    ctx.fillStyle = field.sunAltitude > 0 ? '#729aba' : field.sunAltitude > -6 ? '#475770' : '#081223';
    ctx.fillRect(0,0,size,size);
    function project(p) {
      const depth = axis.dot(p);
      if (depth <= 0) return null;
      const x = east.dot(p)*scale/depth, y = -vertical.dot(p)*scale/depth;
      return x*x+y*y < (mid+50)**2 ? [mid+x,mid+y] : null;
    }
    if (pitch < fieldRadius) {
      ctx.fillStyle='#233325';
      ctx.fillRect(0,mid+scale*Math.tan(pitch),size,mid);
    }
    if (field.sunAltitude < -5 && settings.stars > 0) {
      ctx.fillStyle='#e5e8eb';
      for (const star of field.stars) {
        if (star.position.y<0) continue;
        const point=project(star.position);
        if (!point) continue;
        const radius=THREE.MathUtils.clamp(2.4-star.magnitude*.35,.75,3.4);
        ctx.globalAlpha=Math.min(1,settings.stars);
        ctx.beginPath(); ctx.arc(...point,radius,0,Math.PI*2); ctx.fill();
      }
      ctx.globalAlpha=1;
    }
    let centered;
    let nearest = mid*.6;
    for (const body of field.bodies) {
      if (!body.visible) continue;
      const point = project(body.position);
      if (!point) continue;
      // The field follows measured bearings. Discs use the projection's illustrative scale.
      const diameter = body.name==='Moon' ? 124 : 96;
      ctx.drawImage(illustration(body.name,field.instant),point[0]-diameter/2,point[1]-diameter/2,diameter,diameter);
      const offset=Math.hypot(point[0]-mid,point[1]-mid);
      if (offset<nearest) { centered=body.name; nearest=offset; }
    }
    ctx.strokeStyle='#d4c19b99';ctx.lineWidth=2;
    for(let i=0;i<4;i++) {
      ctx.save();ctx.translate(mid,mid);ctx.rotate(i*Math.PI/2);
      ctx.beginPath();ctx.moveTo(mid*.71,0);ctx.lineTo(mid*.94,0);ctx.stroke();ctx.restore();
    }
    map.needsUpdate = true;
    const direction = Math.round(THREE.MathUtils.euclideanModulo(yaw/rad,360))%360 + '° az · ' + Math.round(pitch/rad) + '° alt';
    const title = tracking ? 'Tracking '+tracking.name : centered || 'Telescope';
    const description = title+' · '+direction;
    if (description !== lastCaption) {
      lastCaption = description;
      caption.textContent = description;
      ink.fillStyle='#26342f';ink.fillRect(0,0,512,112);
      ink.textAlign='center';ink.fillStyle='#f8e6bd';ink.font='bold 45px system-ui';ink.fillText(title,256,49);
      ink.font='34px system-ui';ink.fillText(direction,256,96);
      plaqueMap.needsUpdate=true;
    }
  }
  return { position, pick, grab, drag, turn, aim, update };
}
