// Woodland detail shared by the desktop and immersive views.
import * as THREE from './vendor/three/three.module.min.js';

export const choices = {
  season: ['Calendar', 'Spring', 'Summer', 'Autumn', 'Winter'],
  weather: ['Clear', 'Cloudy', 'Rain'],
  wind: ['Calm', 'Gentle', 'Breezy'],
};

export function calendarSeason(date, latitude) {
  const month = Number(date.slice(5, 7)) % 12;
  return ['Winter', 'Spring', 'Summer', 'Autumn'][(Math.floor(month / 3) + (latitude < 0 ? 2 : 0)) % 4];
}

export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const ripple = Math.sin(x * .23) * Math.sin(z * .17) + .45 * Math.sin(x * .49 + z * .31);
  const ridge = 5.5 + 3 * Math.sin(x * .075) + 1.8 * Math.cos(z * .14);
  return -.08 + THREE.MathUtils.smoothstep(r, 1, 8) * ripple * .35
    + THREE.MathUtils.smoothstep(r, 22, 49) * ridge;
}

export function leafSpray(random) {
  const vertices = [], colors = [], hinges = [], uv = [], indices = [];
  // Paired blades along a single woody shoot. The texture's stem meets
  // the shoot at v=0. The raised midrib and dipped tip catch grazing light.
  for (let i = 0; i < 11; i++) {
    const station = (i + .25 + .5 * random()) / 11;
    const bearing = (i % 2 ? 1 : -1) * (.66 + random() * .72);
    const cos = Math.cos(bearing), sin = Math.sin(bearing);
    const length = (.27 + .14 * random()) * (1 - .28 * station);
    const roll = (random() - .5) * 1.1;
    const pitch = (random() - .5) * .62;
    const tint = .81 + random() * .19;
    const start = vertices.length / 3;
    for (let row = 0; row <= 2; row++) {
      const along = row / 2;
      for (let column = 0; column <= 2; column++) {
        const across = (column - 1) * length * .50;
        const height = length * (.12 * Math.sin(Math.PI * along) - .21 * along * along + pitch * along)
          - Math.abs(across) * .18 + across * roll;
        vertices.push(station + along * length * cos - across * sin,
          height, along * length * sin + across * cos);
        colors.push(tint, tint, tint);
        hinges.push(station, 0, 0, bearing);
        uv.push(column / 2, along);
      }
    }
    for (const j of [0, 1, 3, 4]) {
      const k = start + j;
      indices.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('leafHinge', new THREE.Float32BufferAttribute(hinges, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Overlapping tapered boughs give each tier an irregular lower edge.
function pineBoughs(random) {
  const vertices = [];
  for (let i = 0; i < 26; i++) {
    const level = i / 26;
    const angle = i * 2.4, sin = Math.sin(angle), cos = Math.cos(angle);
    const r = (.95 - level * .79) * (.8 + random() * .28);
    const y = -.18 + level * .62;
    const tip = [cos * r, y - .21, sin * r];
    const ridge = [cos * r * .62, y + .055, sin * r * .62];
    const root = [0, y + .14, 0];
    const w = .34 * r;
    const left = [ridge[0] - sin*w, y - .095, ridge[2] + cos*w];
    const right = [ridge[0] + sin*w, y - .095, ridge[2] - cos*w];
    for (const point of [root, left, ridge, left, tip, ridge, tip, right, ridge, right, root, ridge]) vertices.push(...point);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildPines(scene, random, count, close) {
  const pose = new THREE.Object3D();
  const pines = new THREE.InstancedMesh(pineBoughs(random), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), count * 3);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.38, 1, 1, 6),
    new THREE.MeshLambertMaterial({ color: 0x514435 }), count);
  for (let i = 0; i < trunks.count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = close ? 4.5 + random() * 18 : 18 + random() * 43;
    const x = radius * Math.sin(angle), z = radius * Math.cos(angle);
    const base = groundHeight(x, z);
    const h = close ? 11 + 8 * random() : 4 + 7 * random();
    const w = h * (.14 + .09 * random());
    pose.position.set(x, base + h * .35 - .08, z);
    pose.scale.set(w * .13, h * .70 + .3, w * .13);
    pose.updateMatrix();
    trunks.setMatrixAt(i, pose.matrix);
    for (let j = 0; j < 3; j++) {
      pose.position.set(x, base + h * (.32 + .24 * j), z);
      pose.scale.set(w * (1 - .23 * j), h * (.58 - .09 * j), w * (1 - .23 * j));
      pose.rotation.y = angle + j;
      pose.updateMatrix();
      pines.setMatrixAt(i * 3 + j, pose.matrix);
      pines.setColorAt(i * 3 + j, new THREE.Color([0x263e35, 0x345140, 0x3d5947][j]));
    }
  }
  trunks.castShadow = pines.castShadow = true;
  const stand = new THREE.Group();
  stand.add(trunks, pines);
  scene.add(stand);
  return stand;

}

export function buildLandscape(scene, random) {
  const terrain = new THREE.PlaneGeometry(145, 145, 95, 95);
  terrain.rotateX(-Math.PI / 2);
  const points = terrain.attributes.position;
  const colors = [];
  const moss = new THREE.Color(0x677147), earth = new THREE.Color(0x433d2d);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    points.setY(i, groundHeight(x, z));
    const mix = .46 + .22 * Math.sin(x * .45 + z * .6) + .18 * Math.sin(z * .37) + random() * .13;
    colors.push(...earth.clone().lerp(moss, mix).toArray());
  }
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const ground = new THREE.Mesh(terrain, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.userData.blocksSky = true;
  scene.add(ground);

  const pose = new THREE.Object3D();
  buildPines(scene, random, 140, false);
  const lodgepoles = buildPines(scene, random, 52, true);
  lodgepoles.visible = false;

  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), new THREE.MeshLambertMaterial(), 94);
  for (let i = 0; i < stones.count; i++) {
    const a = random() * Math.PI * 2, r = 2 + random() * 18;
    const x = r * Math.cos(a), z = r * Math.sin(a), size = .1 + random() ** 2 * .85;
    pose.position.set(x, groundHeight(x,z), z);
    pose.scale.set(size * 1.4, size * .66, size);
    pose.rotation.set(random(), a, random() * .4);
    pose.updateMatrix();
    stones.setMatrixAt(i, pose.matrix);
    stones.setColorAt(i, new THREE.Color().setHSL(.13, .09, .26 + random() * .17));
  }
  scene.add(stones);

  const blades = [];
  for (let i = 0; i < 1800; i++) {
    const angle = random() * Math.PI * 2, radius = .6 + random() * 18;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const y = groundHeight(x,z) - .025, h = .10 + random() ** 2 * .38;
    for (let j = 0; j < 6; j++) {
      const a = j * 2.4 + angle, dx = Math.cos(a), dz = Math.sin(a);
      blades.push(x - dz*.027, y, z + dx*.027, x + dz*.027, y, z - dx*.027,
        x + dx*h*.6, y + h*(.6+.4*random()), z + dz*h*.6);
    }
  }
  const grassGeometry = new THREE.BufferGeometry();
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  grassGeometry.computeVertexNormals();
  const grass = new THREE.Mesh(grassGeometry, new THREE.MeshLambertMaterial({ color: 0x77844b, side: THREE.DoubleSide }));
  scene.add(grass);
  ground.receiveShadow = stones.receiveShadow = grass.receiveShadow = true;
  stones.castShadow = true;
  return { ground, lodgepoles };
}

export function createWeather(scene, random) {
  // Tileable cloud texture, generated once. Layer it on a shell between the
  // canopy and celestial bodies so clouds naturally occult the night sky.
  const size = 256;
  const fields = [4, 8, 16, 32, 64].map(n => ({ n, grid: Float32Array.from({ length: n*n }, random) }));
  const pixels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0, weight = .52;
    for (const { n, grid } of fields) {
      const u = x*n/size, v = y*n/size, a = Math.floor(u), b = Math.floor(v);
      const t = THREE.MathUtils.smoothstep(u-a, 0, 1), s = THREE.MathUtils.smoothstep(v-b, 0, 1);
      const at = (i,j) => grid[(j%n)*n+(i%n)];
      sum += weight * THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(a,b),at(a+1,b),t),
        THREE.MathUtils.lerp(at(a,b+1),at(a+1,b+1),t),s);
      weight *= .5;
    }
    pixels[y*size+x] = Math.min(255, sum * 255);
  }
  const noise = new THREE.DataTexture(pixels,size,size,THREE.RedFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  const uniforms = { noiseMap: { value: noise }, drift: { value: 0 }, cover: { value: 0 }, daylight: { value: 1 } };
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(88, 36, 18), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 dir; void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 dir;
      uniform sampler2D noiseMap;
      uniform float drift, cover, daylight;
      void main(){
        vec3 d=normalize(dir);
        vec2 uv=d.xz/(.42+max(0.,d.y))*.55+vec2(drift,drift*.32);
        float n=texture2D(noiseMap,uv).r;
        float alpha=smoothstep(.78-cover*.64,.99-cover*.68,n);
        vec3 col=mix(vec3(.014,.022,.04),vec3(.55,.61,.64),daylight)*(.42+.82*n);
        gl_FragColor=vec4(col,alpha);
        #include <colorspace_fragment>
      }`,
  }));
  clouds.renderOrder = 1;
  scene.add(clouds);

  const drops = [];
  for (let i = 0; i < 760; i++) {
    const x = (random()-.5)*21, y = random()*12, z = (random()-.5)*21;
    drops.push(x,y,z,x,y+.12,z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(drops,3));
  const rainUniforms = { time: { value: 0 }, lean: { value: 0 }, light: { value: 1 } };
  const rain = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
    uniforms: rainUniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform float time, lean;
      void main(){ vec3 p=position;
        float base=position.y-float(gl_VertexID%2)*.12;
        p.y=mod(base-time*5.,12.)+float(gl_VertexID%2)*.12;
        p.x+=lean*(base-p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float light; void main(){ gl_FragColor=vec4(vec3(.1+.5*light),.38);
      #include <colorspace_fragment>
    }`,
  }));
  rain.renderOrder = 2;
  scene.add(rain);
  return function update(weather, breeze, light, dt, elapsed) {
    rain.visible = weather === 'Rain';
    clouds.visible = weather !== 'Clear';
    uniforms.drift.value += dt * breeze * .0018;
    uniforms.cover.value = weather === 'Rain' ? 1 : .66;
    uniforms.daylight.value = rainUniforms.light.value = light;
    rainUniforms.time.value = elapsed;
    rainUniforms.lean.value = breeze * .12;
  };
}

// A small flock crosses the clearing periodically. The flight and wingbeats
// use elapsed seconds so a held sunset still has moving wildlife.
export function createWildlife(scene, random) {
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,-.18, -.23,.07,.01, -.43,.045,.08,
    0,0,-.18, -.43,.045,.08, -.08,0,.10,
    0,0,-.18, .43,.045,.08, .23,.07,.01,
    0,0,-.18, .08,0,.10, .43,.045,.08,
    -.045,0,-.2, .045,0,-.2, 0,0,.22,
  ],3));
  const material = new THREE.MeshBasicMaterial({ color: 0x34352d, side: THREE.DoubleSide });
  const clock = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.flightTime = clock;
    shader.vertexShader = 'uniform float flightTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.y += abs(position.x) * sin(flightTime * 8.5 + float(gl_InstanceID) * 2.3) * .7;
    `);
  };
  const flock = new THREE.InstancedMesh(wings, material, 12);
  flock.frustumCulled = false;
  scene.add(flock);
  const pose = new THREE.Object3D();
  const offsets = Array.from({length:flock.count}, () => ({
    x: random()*5, y: random()*1.6, z: random()*3, phase: random()*6,
  }));

  const lights = [];
  for (let i = 0; i < 38; i++) {
    const a = random()*Math.PI*2, r = 3+random()*11;
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    lights.push(x,groundHeight(x,z)+.5+random()*1.6,z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lights,3));
  const fireflies = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms:{ time:clock }, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`uniform float time; varying float pulse;
      void main(){float id=float(gl_VertexID);
        vec3 p=position+vec3(sin(time*.44+id),sin(time*.64+id)*.45,cos(time*.37+id))*.4;
        pulse=pow(max(0.,sin(time*(1.2+fract(id*.37))+id*2.4)),4.);
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(44./max(.5,-view.z),2.,14.);}`,
    fragmentShader:`varying float pulse;void main(){
        float d=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(.78,.93,.30,pulse*pow(max(0.,1.-d),2.));
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(fireflies);
  return function update(elapsed, sunAltitude, season, place, raining) {
    clock.value = elapsed;
    const t = elapsed % 52;
    flock.visible = !raining && sunAltitude > -4 && t < 21;
    fireflies.visible = !raining && place.name === 'New Haven' && season === 'Summer' && sunAltitude < -2;
    if (!flock.visible) return;
    offsets.forEach(({x,y,z,phase},i) => {
      pose.position.set(-31 + t*3 + x, 10 + y + Math.sin(t*.46+phase)*.4,
        -9 + z + Math.sin(t*.25+phase)*.8);
      pose.rotation.set(0,-Math.PI/2,Math.cos(t*.46+phase)*.1);
      pose.updateMatrix();
      flock.setMatrixAt(i,pose.matrix);
    });
    flock.instanceMatrix.needsUpdate = true;
  };
}
