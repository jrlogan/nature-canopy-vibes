import * as THREE from './vendor/three/three.module.min.js';

const bodies = ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const palette = [0xe9deca, 0xfff3dc, 0xf4a274, 0xffd59e, 0xc0ad91];
const rad = Math.PI / 180;
const hourMs = 3600000;

export function skyClock(place, date, hour) {
  return new Date(Date.parse(date + 'T00:00:00Z') + (hour - place.lon / 15) * hourMs);
}

export function localSolarClock(place, instant) {
  const local = new Date(instant.getTime() + place.lon / 15 * hourMs);
  return {
    date: local.toISOString().slice(0, 10),
    hour: (local.getUTCHours() * hourMs + local.getUTCMinutes() * 60000
      + local.getUTCSeconds() * 1000 + local.getUTCMilliseconds()) / hourMs,
  };
}

export function solarPresets(place, date) {
  const observer = new Astronomy.Observer(place.lat, place.lon, 0);
  const start = skyClock(place, date, 0);
  function event(direction) {
    const result = Astronomy.SearchRiseSet('Sun', observer, direction, start, 1);
    if (!result) return null;
    const hour = (result.date - start) / hourMs;
    return hour >= 0 && hour < 24 ? hour : null;
  }
  return { Dawn: event(1), Noon: 12, Dusk: event(-1), Midnight: 0 };
}

function horizontal(body, at, observer, direction) {
  const eq = Astronomy.Equator(body, at, observer, true, true);
  const { altitude, azimuth } = Astronomy.Horizon(at, observer, eq.ra, eq.dec, 'normal');
  const alt = altitude * rad;
  const az = azimuth * rad;
  direction.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
  return { altitude, distance: eq.dist };
}

export function createAstronomy(scene, sky) {
  const seen = new Set();
  const catalog = StarField.rawCatalog().filter(([ra, dec, , , , , name]) => {
    const key = name || `${ra.toFixed(1)},${dec.toFixed(1)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const originals = catalog.map(([ra, dec]) => {
    const latitude = dec * rad;
    const longitude = ra * rad;
    return [Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)];
  });
  const positions = new THREE.BufferAttribute(new Float32Array(catalog.length * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('strength', new THREE.Float32BufferAttribute(catalog.map(row =>
    THREE.MathUtils.clamp(0.95 - row[2] * 0.115, 0.32, 1)), 1));
  const color = new THREE.Color();
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(catalog.flatMap(([, , , r, g, b]) => {
    color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    return color.toArray();
  }), 3));
  const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { night: sky.night, gain: { value: 1 } },
    vertexShader: `
      attribute float strength;
      attribute vec3 tint;
      varying float opacity;
      varying vec3 starTint;
      void main() {
        opacity = strength * smoothstep(0.0, 7.0, position.y);
        starTint = tint;
        gl_PointSize = 1.2 + 4.6 * strength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float night, gain;
      varying float opacity;
      varying vec3 starTint;
      void main() {
        float disc = 1.0 - smoothstep(0.12, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(starTint, disc * opacity * night * gain);
        #include <colorspace_fragment>
      }
    `,
  }));
  stars.frustumCulled = false;
  scene.add(stars);

  const moonLight = new THREE.Vector3();
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16), new THREE.ShaderMaterial({
    uniforms: { sunDirection: { value: moonLight } },
    vertexShader: `
      varying vec3 surface;
      void main() {
        surface = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sunDirection;
      varying vec3 surface;
      void main() {
        vec3 n = normalize(surface);
        float lit = smoothstep(-0.04, 0.12, dot(n, sunDirection));
        float mare = 0.82 + 0.18 * sin(n.x * 12.0 + n.y * 4.0) * cos(n.y * 8.0 - n.z * 5.0);
        gl_FragColor = vec4(vec3(0.72, 0.75, 0.8) * mare * (0.065 + 0.935 * lit), 1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  const planetGeometry = new THREE.SphereGeometry(1, 10, 8);
  const objects = [moon, ...bodies.slice(1).map((name, i) => {
    const mesh = new THREE.Mesh(planetGeometry, new THREE.MeshBasicMaterial({ color: palette[i] }));
    mesh.scale.setScalar(name === 'Venus' || name === 'Jupiter' ? 0.16 : 0.11);
    return mesh;
  })];
  scene.add(...objects);

  const names = new Map(catalog.map((row, index) => [row[6], index]));
  const pairs = Object.values(StarField.constellationLines()).flat().map(pair => pair.map(name => names.get(name)))
    .filter(pair => pair.every(i => i !== undefined));
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', positions);
  const indices = new THREE.BufferAttribute(new Uint16Array(pairs.length * 2), 1).setUsage(THREE.DynamicDrawUsage);
  lines.setIndex(indices);
  const figures = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({
    color: 0xb6d9e9, transparent: true, depthWrite: false, fog: false,
  }));
  figures.frustumCulled = false;
  const compass = new THREE.Group();
  ['N', 'E', 'S', 'W'].forEach((name, i) => {
    const face = document.createElement('canvas');
    face.width = face.height = 96;
    const ink = face.getContext('2d');
    ink.beginPath();
    ink.arc(48, 48, 43, 0, 2 * Math.PI);
    ink.fillStyle = '#192721';
    ink.fill();
    ink.strokeStyle = '#e8d9ad';
    ink.lineWidth = 3;
    ink.stroke();
    ink.font = 'bold 58px system-ui';
    ink.textAlign = 'center';
    ink.fillStyle = '#f3e1aa';
    ink.fillText(name, 48, 69);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(face), fog: false, depthTest: false, depthWrite: false }));
    badge.name = 'Compass ' + name;
    badge.renderOrder = 90;
    badge.scale.setScalar(1.7);
    badge.position.set(20 * Math.sin(i * Math.PI/2), 5, -20 * Math.cos(i * Math.PI/2));
    compass.add(badge);
  });
  scene.add(figures, compass);

  const targets = bodies.map((name, index) => ({ name, position: objects[index].position, visible: false }));
  const scopeBodies = targets.slice();
  const scopeStars = catalog.map((row, index) => ({ position: new THREE.Vector3(), magnitude: row[2], index }));
  let observationTime;
  const namedStars = [];
  catalog.forEach((row, index) => {
    if (row[6] && row[2] <= 2.5) {
      const target = { name: row[6], index, position: new THREE.Vector3(), visible: false };
      namedStars.push(target);
      targets.push(target);
    }
  });

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
  label.center.set(.5, 0);
  label.scale.set(15, 15 * canvas.height / canvas.width, 1);
  label.visible = false;
  scene.add(label);
  let selected;
  let caption = '';
  function trackLabel() {
    label.visible = Boolean(selected?.visible);
    if (!label.visible) return;
    const p = selected.position;
    const az = (Math.atan2(p.x, -p.z) / rad + 360) % 360;
    const compass = ['N','NE','E','SE','S','SW','W','NW'][Math.round(az / 45) % 8];
    const text = selected.name + ' · ' + compass;
    label.position.copy(p);
    label.position.y += 1.3;
    if (text === caption) return;
    caption = text;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '500 44px system-ui';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const w = Math.min(508, ctx.measureText(text).width + 44);
    ctx.fillStyle = 'rgba(9, 23, 19, 0.9)';
    ctx.fillRect((512-w)/2, 8, w, 80);
    ctx.fillStyle = '#f5efd6';
    ctx.fillText(text, 256, 48, w - 22);
    texture.needsUpdate = true;
  }

  const sight = new THREE.Vector3();
  const obstruction = new THREE.Raycaster();
  function identify(ray) {
    selected = undefined;
    let closest = Math.cos(2.4 * rad);
    for (const target of targets) {
      if (!target.visible) continue;
      sight.copy(target.position).sub(ray.origin).normalize();
      const alignment = ray.direction.dot(sight);
      if (alignment > closest) {
        closest = alignment;
        selected = target;
      }
    }
    if (selected) {
      const blockers = [];
      scene.traverseVisible(object => {
        if (object.isMesh && (object.castShadow || object.userData.blocksSky)) blockers.push(object);
      });
      sight.copy(selected.position).sub(ray.origin);
      obstruction.far = sight.length();
      obstruction.set(ray.origin, sight.normalize());
      const hits = obstruction.intersectObjects(blockers, false);
      if (hits.some(hit => hit.object.userData.blocksSkyAt?.(hit) ?? true)) selected = undefined;
    }
    trackLabel();
    return selected?.name;
  }

  let key;
  let sunAltitude = 0;
  const direction = new THREE.Vector3();

  function update(place, instant, settings = {}) {
    stars.material.uniforms.gain.value = settings.stars ?? 1;
    compass.visible = settings.compass === 'On';
    figures.visible = settings.figures === 'On' && sunAltitude < -5;
    figures.material.opacity = sky.night.value * .48;
    const nextKey = place.name + ':' + Math.floor(instant.getTime() / 20000);
    if (key === nextKey) return sunAltitude;
    key = nextKey;
    observationTime = instant;
    const observer = new Astronomy.Observer(place.lat, place.lon, 0);
    const sun = horizontal('Sun', instant, observer, sky.sun.value);
    sunAltitude = sun.altitude;
    const at = Astronomy.MakeTime(instant);
    const rot = Astronomy.Rotation_EQJ_HOR(at, observer);
    originals.forEach(([x, y, z], i) => {
      // Astronomy Engine horizon axes are north, west, and up.
      const star = Astronomy.RotateVector(rot, new Astronomy.Vector(x, y, z, at));
      positions.setXYZ(i, -star.y * 105, star.z * 105, -star.x * 105);
    });
    for (const star of scopeStars) star.position.fromBufferAttribute(positions, star.index);
    positions.needsUpdate = true;
    figures.visible = settings.figures === 'On' && sunAltitude < -5;
    let count = 0;
    for (const [a,b] of pairs) {
      if (positions.getY(a) <= 0 || positions.getY(b) <= 0) continue;
      indices.setX(count++, a);
      indices.setX(count++, b);
    }
    indices.needsUpdate = true;
    lines.setDrawRange(0, count);
    for (const target of namedStars) {
      target.position.fromBufferAttribute(positions, target.index);
      target.visible = sunAltitude < -5 && target.position.y > 0;
    }
    objects.forEach((object, i) => {
      const body = horizontal(bodies[i], at, observer, direction);
      object.visible = body.altitude > 0 && (i === 0 || sunAltitude < -5);
      targets[i].visible = object.visible;
      object.position.copy(direction).multiplyScalar(97);
      if (i === 0) {
        moonLight.copy(sky.sun.value).multiplyScalar(sun.distance)
          .addScaledVector(direction, -body.distance).normalize();
      }
    });
    trackLabel();
    return sunAltitude;
  }

  function guide(name) {
    const target = targets[bodies.indexOf(name)];
    const p = target.position;
    const altitude = Math.round(Math.asin(p.y / (p.length() || 1)) / rad);
    const azimuth = Math.round(Math.atan2(p.x, -p.z) / rad + 360) % 360;
    const heading = ['N','NE','E','SE','S','SW','W','NW'][Math.round(azimuth / 45) % 8];
    return { caption: Math.abs(altitude) + '° ' + (p.y < 0 ? 'below' : 'above') + ' horizon · ' + heading + ' ' + azimuth + '°',
      visible: target.visible };
  }
  function mark(name) {
    selected = targets[bodies.indexOf(name)];
    trackLabel();
  }
  function field() { return { key, instant: observationTime, bodies: scopeBodies, stars: scopeStars, sunAltitude }; }
  return { update, identify, guide, mark, field };
}
