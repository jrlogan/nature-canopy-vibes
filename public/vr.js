import * as THREE from './vendor/three/three.module.min.js';
import { createTelescope } from './vr-telescope.js';
import { createPodium } from './vr-podium.js?clearing=3';
import { createTimePanel, formatSolarTime } from './vr-time-panel.js?clearing=5';
import { createAstronomy, localSolarClock, skyClock, solarPresets } from './vr-astronomy.js?clearing=5';
import { setupControls } from './vr-controls.js?clearing=4';
import { createClearingAudio } from './vr-audio.js?clearing=3';

import { buildLandscape, calendarSeason, createWeather, createWildlife, groundHeight, leafSpray } from './vr-woodland.js?clearing=4';

const status = document.querySelector('#status');
const cycle = document.querySelector('#cycle');
const panel = document.querySelector('main');
const timeSlider = document.querySelector('#solar-time');
const readout = document.querySelector('#time-readout');
const placePicker = document.querySelector('#place');
const dateInput = document.querySelector('#sky-date');
const liveButton = document.querySelector('#live');
const soundButton = document.querySelector('#sound');
const places = [
  { name: 'New Haven', lat: 41.3083, lon: -72.9279 },
  { name: 'Yellowstone', lat: 44.60, lon: -110.55 },
  { name: 'Tromsø', lat: 69.65, lon: 18.96 },
  { name: 'Queenstown', lat: -45.03, lon: 168.66 },
];

try {
  startClearing();
} catch (error) {
  status.textContent = 'The clearing could not start. Reload the page and check that WebGL 2 is available.';
  window.clearingVR.failed();
  console.error(error);
}

function startClearing() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFramebufferScaleFactor(1);
  renderer.xr.setFoveation(.4);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Forest clearing. Use arrow keys to look around.');
  document.body.prepend(canvas);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xa4bba6, 0.039);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 160);
  const hemisphere = new THREE.HemisphereLight(0xd5ecff, 0x65533a);
  const sunlight = new THREE.DirectionalLight(0xffdfae);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunlight.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 95 });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.normalBias = 0.025;
  scene.add(hemisphere, sunlight);
  let shadowTime = -Infinity;

  const sky = createSky(scene);
  const astronomy = createAstronomy(scene, sky);
  const params = new URLSearchParams(location.search);
  const { settings, set: changeSetting, step: stepSetting } = setupControls(params);
  const audio = createClearingAudio(renderer.xr, settings);
  const forest = buildClearing(scene);
  const weather = createWeather(scene, randomSequence(8843));
  const wildlife = createWildlife(scene, randomSequence(419));
  const dayTop = new THREE.Color(0x5194c1);
  const dayHorizon = new THREE.Color(0xc3dae0);
  const nightTop = new THREE.Color(0x040818);
  const nightHorizon = new THREE.Color(0x15253e);
  const dusk = new THREE.Color(0xf79661);

  let yaw = -0.35;
  let pitch = 0.52;
  let place = places[0];
  const lat = Number(params.get('lat')), lon = Number(params.get('lon'));
  if (params.get('lat')?.trim() && params.get('lon')?.trim() && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    place = places.find(item => Math.abs(item.lat - lat) < .00001 && Math.abs(item.lon - lon) < .00001);
    if (!place) {
      const name = (params.get('place') || 'Projection location').slice(0, 50);
      place = { lat, lon, name: places.some(item => item.name === name) ? name + ' (projection)' : name };
      places.push(place);
    }
  }
  let destination = place;
  let fade = 0;
  const veil = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 12), new THREE.MeshBasicMaterial({
    color: 0x182825, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
  }));
  veil.name = 'Location transition';
  veil.renderOrder = 100;
  veil.visible = false;
  scene.add(veil);
  const snapshot = new Date(params.get('instant') || '');
  const validSnapshot = snapshot.getUTCFullYear() >= 1700 && snapshot.getUTCFullYear() <= 2200;
  let { date, hour: solarTime } = localSolarClock(place, validSnapshot ? snapshot : new Date());
  let previousTime;
  let elapsed = 0;
  let mode = validSnapshot ? 'hold' : 'live';
  let presets = solarPresets(place, date);
  let audioBusy = false;
  let audioError = false;
  const presetButtons = [...document.querySelectorAll('[data-preset]')];

  function updateControls() {
    dateInput.value = date;
    for (const button of placePicker.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === destination.name));
    }
    for (const button of presetButtons) button.disabled = presets[button.dataset.preset] === null;
    liveButton.setAttribute('aria-pressed', String(mode === 'live'));
    cycle.textContent = mode === 'hold' ? 'Resume cycle' : mode === 'live' ? 'Start cycle' : 'Hold sky';
  }

  function setDate(nextDate) {
    if (date !== nextDate) {
      date = nextDate;
      presets = solarPresets(place, date);
      updateControls();
    }
  }

  function setTime(hour) {
    if (hour === null || (mode === 'hold' && solarTime === hour)) return;
    solarTime = hour;
    if (mode === 'hold') return;
    mode = 'hold';
    updateControls();
  }

  function selectPreset(name) { setTime(presets[name]); }

  function setPlace(nextPlace) {
    if (destination === nextPlace) return;
    destination = nextPlace;
    podium.update(solarTime, destination.name);
    updateControls();
  }

  function goLive() {
    mode = 'live';
    updateControls();
  }

  function toggleCycle() {
    if (mode === 'cycle') setTime(solarTime);
    else {
      mode = 'cycle';
      updateControls();
    }
  }

  async function toggleSound() {
    if (audioBusy) return;
    audioBusy = true;
    audioError = false;
    try {
      await audio.toggle();
      soundButton.textContent = audio.enabled ? 'Sound on' : 'Sound off';
    } catch (error) {
      audioError = true;
      soundButton.textContent = 'Retry sound';
      console.warn('Unable to start clearing audio', error);
    } finally {
      soundButton.setAttribute('aria-pressed', String(audio.enabled));
      audioBusy = false;
    }
  }

  const bearing = document.querySelector('#bearing');
  const markButton = document.querySelector('#mark-body');
  const visitButton = document.querySelector('#visit-sky');
  let returnClock;
  function visitSky() {
    const previous = returnClock;
    const instant = previous?.instant ?? new Date('1969-07-20T20:17:40Z');
    returnClock = previous ? undefined : { mode, instant: skyClock(place, date, solarTime) };
    const local = localSolarClock(destination, instant);
    mode = previous?.mode ?? 'hold';
    solarTime = local.hour;
    setDate(local.date);
    updateControls();
    visitButton.textContent = returnClock ? 'Restore previous time' : 'Apollo 11 touchdown sky';
  }
  const markBody = () => astronomy.mark(settings.target);
  markButton.addEventListener('click', markBody);
  visitButton.addEventListener('click', visitSky);
  const podium = createPodium(scene, places);
  const lens = document.querySelector('#scope-view');
  const scope = createTelescope(scene, astronomy, lens, document.querySelector('#scope-caption'));
  const aimButton = document.querySelector('#aim-scope');
  const aimScope = () => scope.aim(settings.target);
  aimButton.addEventListener('click', aimScope);
  let lensPointer;
  lens.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    lens.setPointerCapture(event.pointerId);
    lensPointer = { x:event.clientX, y:event.clientY };
  });
  lens.addEventListener('lostpointercapture', () => { lensPointer = undefined; });
  lens.addEventListener('pointermove', event => {
    if (!lensPointer || !lens.hasPointerCapture(event.pointerId)) return;
    scope.turn((event.clientX-lensPointer.x)*.002, (lensPointer.y-event.clientY)*.002);
    lensPointer = { x:event.clientX, y:event.clientY };
  });
  lens.addEventListener('keydown', event => {
    const delta = {ArrowLeft:[-.004,0], ArrowRight:[.004,0], ArrowUp:[0,.004], ArrowDown:[0,-.004]}[event.key];
    if (delta) { event.preventDefault(); scope.turn(...delta); }
  });
  const timePanel = createTimePanel(scene, renderer.xr, {
    setTime, selectPreset, toggleCycle, goLive, toggleSound, identify: astronomy.identify,
    stepSetting, visitSky, markBody, scope, aimScope,
    skyState: () => ({ latitude: place.lat, tool: settings.skyTool, weather: settings.weather }),
    setWeather: value => { if (settings.weather !== value) changeSetting('weather', value); },
    advanceTime(delta) {
      if (Math.abs(delta) < 1e-7) return;
      setTime(rollClock(delta));
    },
    places, selectPlace: setPlace, podium,
    shiftDate: direction => {
      const shifted = new Date(Date.parse(date + 'T00:00:00Z') + direction * 86400000).toISOString().slice(0, 10);
      if (shifted < dateInput.min || shifted > dateInput.max) return;
      mode = 'hold';
      setDate(shifted);
    },
  });

  function rollClock(delta) {
    const hour = solarTime + delta;
    if (hour >= 0 && hour < 24) return hour;
    const shifted = new Date(Date.parse(date + 'T00:00:00Z') + Math.floor(hour / 24) * 86400000).toISOString().slice(0, 10);
    if (shifted < dateInput.min || shifted > dateInput.max) return hour < 0 ? 0 : 24 - 1/3600;
    setDate(shifted);
    return THREE.MathUtils.euclideanModulo(hour, 24);
  }

  function draw(time) {
    const dt = previousTime === undefined ? 0 : THREE.MathUtils.clamp((time - previousTime) / 1000, 0, 0.1);
    previousTime = time;
    elapsed += dt;
    if (destination !== place || fade > 0) {
      fade = THREE.MathUtils.clamp(fade + dt * (place === destination ? -1.8 : 2.8), 0, 1);
      veil.visible = fade > 0;
      veil.material.opacity = THREE.MathUtils.smoothstep(fade, 0, 1);
      veil.position.copy(renderer.xr.isPresenting ? renderer.xr.getCamera().position : camera.position);
      if (fade === 1 && place !== destination) {
        place = destination;
        presets = solarPresets(place, date);
        updateControls();
      }
    }
    if (mode === 'live') {
      const local = localSolarClock(place, new Date());
      setDate(local.date);
      solarTime = local.hour;
    } else if (mode === 'cycle') {
      solarTime = rollClock(dt * 24 / (60 * parseInt(settings.pace, 10)));
    }

    podium.update(solarTime, destination.name);
    const minute = Math.floor(solarTime * 60 + 1e-8) % 1440;
    if (!panel.hidden && timeSlider.valueAsNumber !== minute) timeSlider.valueAsNumber = minute;
    if (!panel.hidden && readout.value !== formatSolarTime(minute)) readout.value = formatSolarTime(minute);
    const sunAltitude = astronomy.update(place, skyClock(place, date, solarTime), settings);
    const guide = astronomy.guide(settings.target);
    if (bearing.textContent !== guide.caption) bearing.textContent = guide.caption;
    markButton.disabled = aimButton.disabled = !guide.visible;
    if (renderer.xr.isPresenting) timePanel.update({
      hour: solarTime, mode, place: destination.name, date, presets, settings, sound: audio.enabled, audioError,
      guide, visitLabel: visitButton.textContent,
    });
    scope.update(settings);
    const light = THREE.MathUtils.smoothstep(sunAltitude, -10, 12);
    const glow = (1 - THREE.MathUtils.smoothstep(Math.abs(sunAltitude + 1), 0, 19)) * 0.75;

    sky.top.value.copy(nightTop).lerp(dayTop, light);
    sky.horizon.value.copy(nightHorizon).lerp(dayHorizon, light);
    sky.dusk.value.copy(dusk);
    sky.glow.value = glow;
    sky.night.value = 1 - THREE.MathUtils.smoothstep(sunAltitude, -14, -4);
    scene.fog.color.copy(sky.horizon.value).lerp(dusk, glow * 0.2);
    hemisphere.intensity = 0.22 + light * 1.4;
    sunlight.position.copy(sky.sun.value).multiplyScalar(50);
    sunlight.intensity = THREE.MathUtils.smoothstep(sunAltitude, -2, 17) * 2;
    const breeze = { Calm: 0, Gentle: .7, Breezy: 2 }[settings.wind];
    const season = settings.season === 'Calendar' ? calendarSeason(date, place.lat) : settings.season;
    const conifers = place.name === 'Yellowstone';
    forest.update(season, breeze, elapsed, conifers, settings.foliage);
    const wetness = weather(settings.weather, breeze, light, dt, elapsed, settings.cloud);
    const rain = settings.weather === 'Rain' || settings.weather === 'Storm';
    wildlife(elapsed, sunAltitude, season, place, rain);
    const cloudy = settings.weather === 'Cloudy';
    sunlight.intensity *= (1 - .78 * wetness) * (cloudy ? .70 : 1);
    if (conifers) hemisphere.intensity *= .78;
    if (sunlight.intensity > 0 && elapsed - shadowTime >= 1 / 12) {
      renderer.shadowMap.needsUpdate = true;
      shadowTime = elapsed;
    }
    scene.fog.density = .016 + wetness * .032 + (cloudy ? .009 : 0);
    scene.fog.color.multiplyScalar(1 - .38 * wetness);
    sky.horizon.value.multiplyScalar(1 - .44 * wetness);
    sky.top.value.lerp(scene.fog.color, wetness * .8);

    if (!renderer.xr.isPresenting) {
      camera.position.set(0, 1.45, 0);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    audio.update(camera, sunAltitude, breeze, settings.weather, season, place.lat);
    renderer.render(scene, camera);
  }

  function resize() {
    if (renderer.xr.isPresenting) return;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }

  let drag;
  function look(dx, dy) {
    yaw -= dx;
    pitch = THREE.MathUtils.clamp(pitch + dy, -1.48, 1.55);
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    const ray = rayForPointer(event);
    const deskHit = podium.pick(ray), scopeHit = scope.pick(ray);
    const desk = scopeHit && scopeHit.distance < (deskHit?.distance ?? Infinity) ? scopeHit : deskHit;
    if (desk?.kind === 'scope') scope.grab(ray.direction);
    drag = { x: event.clientX, y: event.clientY, distance: 0, desk };
    if (desk?.kind === 'controls') {
      panel.classList.remove('podium-view');
      viewPodium.textContent = 'Look at podium';
      document.querySelector('#scene-controls details').open = true;
    }
    if (desk?.kind === 'place') setPlace(desk.place);
    if (desk?.kind === 'dial') {
      podium.grab(desk);
      setTime(podium.hourAt(desk));
    }
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    // Grab the scene and pull it down to look farther up.
    if (drag.desk?.kind === 'scope') scope.drag(rayForPointer(event).direction);
    else if (drag.desk?.kind === 'dial') {
      const hit = podium.pick(rayForPointer(event), true);
      if (hit?.kind === 'dial') setTime(podium.hourAt(hit));
    } else if (!drag.desk) look((event.clientX - drag.x) * 0.005, (event.clientY - drag.y) * 0.005);
    drag.distance += Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  const cursor = new THREE.Vector2();
  const pointerRay = new THREE.Raycaster();
  function rayForPointer(event) {
    const bounds = canvas.getBoundingClientRect();
    cursor.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    pointerRay.setFromCamera(cursor, camera);
    return pointerRay.ray;
  }
  canvas.addEventListener('pointerup', event => {
    if (!drag || drag.distance > 5 || !canvas.hasPointerCapture(event.pointerId)) return;
    const ray = rayForPointer(event);
    const hit = podium.pick(ray);
    if (!drag.desk && !hit) astronomy.identify(ray);
  });
  const viewPodium = document.querySelector('#view-podium');
  viewPodium.addEventListener('click', () => {
    const closeUp = panel.classList.toggle('podium-view');
    viewPodium.textContent = closeUp ? 'Show controls' : 'Look at podium';
    if (closeUp) {
      yaw = 0;
      pitch = -.53;
      canvas.focus({preventScroll:true});
    }
  });
  canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
  canvas.addEventListener('keydown', event => {
    const arrows = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] };
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    look(...direction);
  });

  cycle.disabled = false;
  cycle.addEventListener('click', toggleCycle);
  liveButton.disabled = false;
  liveButton.addEventListener('click', goLive);
  soundButton.disabled = false;
  soundButton.addEventListener('click', toggleSound);
  timeSlider.disabled = false;
  timeSlider.addEventListener('input', () => setTime(timeSlider.valueAsNumber / 60));
  for (const location of places) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = button.textContent = location.name;
    button.setAttribute('aria-label', location.name);
    button.addEventListener('click', () => setPlace(location));
    placePicker.append(button);
  }
  dateInput.addEventListener('change', () => {
    if (!dateInput.validity.valid) {
      dateInput.value = date;
      return;
    }
    mode = 'hold';
    setDate(dateInput.value);
    updateControls();
  });
  for (const button of presetButtons) {
    button.addEventListener('click', () => selectPreset(button.dataset.preset));
  }
  updateControls();
  renderer.xr.addEventListener('sessionstart', () => { panel.hidden = true; });
  renderer.xr.addEventListener('sessionend', () => {
    panel.hidden = false;
    const head = new THREE.Vector3(0,1.45,0), forward = new THREE.Vector3(0,0,-1);
    podium.position(head, forward);
    scope.position(head, forward);
    resize();
  });

  window.addEventListener('resize', resize);
  resize();
  renderer.setAnimationLoop(draw);
  status.textContent = '';

  window.clearingVR.ready(renderer);
}

function createSky(scene) {
  const uniforms = {
    sun: { value: new THREE.Vector3() },
    top: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    dusk: { value: new THREE.Color() },
    glow: { value: 0 },
    night: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(120, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 sun;
        uniform vec3 top;
        uniform vec3 horizon;
        uniform vec3 dusk;
        uniform float glow;
        varying vec3 direction;
        void main() {
          vec3 dir = normalize(direction);
          float height = max(dir.y, 0.0);
          float facing = max(dot(sun, dir), 0.0);
          vec3 color = mix(horizon, top, pow(height, 0.65));
          color = mix(color, dusk, glow * pow(facing, 3.0) * exp(-height * 3.5));
          color += vec3(1.0, 0.71, 0.37) * (0.14 * pow(facing, 95.0) + smoothstep(0.99988, 0.99993, facing)) * smoothstep(-0.1, 0.01, sun.y);
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky);

  return uniforms;
}

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function buildClearing(scene) {
  const random = randomSequence(1148);
  const wood = new THREE.MeshLambertMaterial({ color: 0xffffff });
  // Retain a small alpha mask for controller picks through the cutout cards.
  const maskSize = 256;
  let bladePixels;
  const bladeMap = new THREE.TextureLoader().load(new URL('./textures/broadleaf.webp', import.meta.url).href, texture => {
    const mask = document.createElement('canvas');
    mask.width = mask.height = maskSize;
    const context = mask.getContext('2d');
    context.drawImage(texture.image, 0, 0, maskSize, maskSize);
    bladePixels = context.getImageData(0, 0, maskSize, maskSize).data;
  });
  // The atlas is grayscale pigment density, tinted in linear space for each season.
  bladeMap.anisotropy = 8;
  bladeMap.minFilter = THREE.LinearMipmapLinearFilter;
  const leaves = new THREE.MeshLambertMaterial({
    map: bladeMap, alphaTest: .38, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true,
  });
  const wind = { value: 0 };
  const amplitude = { value: 0 };
  // Bend neighbouring branches and their foliage in the same direction after
  // applying the instance transforms. Distances here are scene metres.
  const projectCanopy = THREE.ShaderChunk.project_vertex.replace(
    'mvPosition = modelViewMatrix * mvPosition;',
    `float phase = dot(mvPosition.xz, vec2(0.12, 0.07));
     float gust = smoothstep(-0.45, 0.85, sin(windTime * 0.23 - phase));
     float bend = smoothstep(0.5, 9.5, mvPosition.y - rootHeight);
     float sway = 0.008 * sin(windTime * 0.39 - phase) + 0.036 * gust;
     mvPosition.xz += vec2(1.0, 0.36) * (bend * breeze * sway);
     mvPosition = modelViewMatrix * mvPosition;`,
  );
  leaves.defines = { LEAF_TIPS: 1 };
  for (const material of [wood, leaves]) {
    material.onBeforeCompile = shader => {
      shader.uniforms.windTime = wind;
      shader.uniforms.breeze = amplitude;
      shader.vertexShader = `uniform float breeze, windTime;
        attribute float rootHeight;
        #ifdef LEAF_TIPS
          attribute vec4 leafHinge;
          attribute vec2 leafTile;
        #endif
      ` + shader.vertexShader.replace('#include <project_vertex>', projectCanopy);
      if (material === leaves) {
        if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
          // Carry the filtered atlas coverage into MSAA as blades approach pixel size.
          shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
            #ifdef ALPHA_TO_COVERAGE
              float farLeaf = smoothstep(6.0, 24.0, length(vViewPosition));
              float feather = max(.025, fwidth(diffuseColor.a));
              float coverage = smoothstep(alphaTest-feather*.5, alphaTest+feather*.5, diffuseColor.a);
              diffuseColor.a = mix(coverage, diffuseColor.a, farLeaf);
              if (diffuseColor.a < .015) discard;
            #else
              #include <alphatest_fragment>
            #endif
          `);
        }
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          #if NUM_DIR_LIGHTS > 0
            vec3 sunDir = directionalLights[0].direction;
            float throughBlade = max(0.0, -dot(normal, sunDir));
            float facingSun = smoothstep(-0.15, 0.92, dot(-normalize(vViewPosition), sunDir));
            outgoingLight += diffuseColor.rgb * vec3(1.0, 0.74, 0.36)
              * directionalLights[0].color * throughBlade * (0.18 + 0.65 * facingSun);
          #endif
          #include <opaque_fragment>
        `);

        shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          #ifdef USE_MAP
            vMapUv = (vMapUv + leafTile) * 0.5;
          #endif
        `);
        // Use the same hinge rotation for the surface normal and its blade,
        // and for the cutout rendered into the shadow map.
        const hinge = `
          float bearing = leafHinge.w;
          float patchPhase = dot(instanceMatrix[3].xz, vec2(0.19, 0.14));
          float leafWave = sin(windTime * 1.12 - patchPhase + bearing * 0.81);
          float gustEnvelope = 0.72 + 0.28 * sin(windTime * 0.31 - patchPhase);
          float angle = min(breeze * 0.46, 0.58) * gustEnvelope * leafWave;
          vec3 axis = vec3(-sin(bearing + 0.35), 0.0, cos(bearing + 0.35));
        `;
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'void main() {' + hinge)
          .replace('#include <beginnormal_vertex>', `
            #include <beginnormal_vertex>
            objectNormal = rotateBlade(objectNormal, axis, angle);
          `)
          .replace('#include <begin_vertex>', `
            #include <begin_vertex>
            transformed = leafHinge.xyz + rotateBlade(transformed - leafHinge.xyz, axis, angle);
          `);
        shader.vertexShader = `vec3 rotateBlade(vec3 v, vec3 axis, float angle) {
          return v * cos(angle) + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - cos(angle));
        }
` + shader.vertexShader;
      }
    };
  }
  const { ground, lodgepoles, setDensity } = buildLandscape(scene, randomSequence(4532));

  const branches = [];
  const crowns = [];
  const branchRoots = [], crownRoots = [], tiles = [];
  const bark = [0x574437, 0x46392e, 0x66513f, 0x493d31].map(value => new THREE.Color(value));
  const foliage = [0x47663d, 0x69894a, 0x345739, 0x829850, 0x4d754d].map(value => new THREE.Color(value));
  const pick = palette => palette[Math.floor(random() * palette.length)];
  const vector = (x, y, z) => new THREE.Vector3(x, y, z);

  for (let i = 0; i < 33; i++) {
    const firstBranch = branches.length, firstCrown = crowns.length;
    const angle = random() * Math.PI * 2;
    const radius = i < 12 ? 5.2 + random() * 4 : 13 + random() * 24;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = 6.5 + random() * 5;
    const thickness = 0.16 + random() * 0.20;
    const base = vector(x, groundHeight(x,z) - .28, z);
    const fork = vector(x * 0.93, height * 0.58, z * 0.93);
    const top = vector(x * 0.86, height, z * 0.86);
    const color = pick(bark);
    branches.push([base, fork, thickness, color], [fork, top, thickness * 0.53, color]);
    for (let j = 0; j < 5; j++) {
      const reach = angle + Math.PI + (random() - 0.5) * 2.8;
      const start = fork.clone().lerp(top, 0.08 + j * 0.17);
      const length = 1.5 + random() * (i < 12 ? 3.6 : 2.5);
      const joint = start.clone().add(vector(Math.cos(reach) * length * 0.55, 0.4, Math.sin(reach) * length * 0.55));
      const tip = start.clone().add(vector(Math.cos(reach) * length, 1 + random(), Math.sin(reach) * length));
      branches.push([start, joint, thickness * 0.39, color], [joint, tip, thickness * 0.207, color]);

      for (let k = 0; k < 10; k++) {
        const base = joint.clone().lerp(tip, random());
        const turn = reach + (k % 2 ? 1 : -1) * (.45 + random() * .9);
        const lift = -.18 + random() * .55;
        const spread = .83 + random() * .34;
        const size = (.65 + random() * .65) * spread;
        const axis = vector(Math.cos(turn), lift, Math.sin(turn)).normalize();
        const end = base.clone().addScaledVector(axis, size);
        branches.push([base, end, .012 * size, color]);
        // Set the up vector of the shoot consistently across all azimuths.
        const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -turn, Math.atan(lift), 'YXZ'));
        crowns.push([base, size, pick(foliage), rotation]);
        const species = i % 4;
        tiles.push(species % 2, 1 - Math.floor(species / 2));
      }
    }
    for (let j = firstBranch; j < branches.length; j++) branchRoots.push(base.y);
    for (let j = firstCrown; j < crowns.length; j++) crownRoots.push(base.y);
  }

  const branchesMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.53, 1, 1, 8, 1, true), wood, branches.length);
  const pose = new THREE.Object3D();
  const up = vector(0, 1, 0);
  branches.forEach(([start, end, thickness, color], index) => {
    const delta = end.clone().sub(start);
    pose.position.copy(start).lerp(end, 0.5);
    pose.scale.set(thickness, delta.length() + 0.04, thickness);
    pose.quaternion.setFromUnitVectors(up, delta.normalize());
    pose.updateMatrix();
    branchesMesh.setMatrixAt(index, pose.matrix);
    branchesMesh.setColorAt(index, color);
  });

  const crownMesh = new THREE.InstancedMesh(leafSpray(random), leaves, crowns.length);
  crowns.forEach(([position, size, color, rotation], index) => {
    pose.position.copy(position);
    pose.quaternion.copy(rotation);
    pose.rotateX(.55 * Math.sin(index * 2.4));
    pose.scale.setScalar(size);
    pose.updateMatrix();
    crownMesh.setMatrixAt(index, pose.matrix);
    crownMesh.setColorAt(index, color);
  });
  branchesMesh.geometry.setAttribute('rootHeight', new THREE.InstancedBufferAttribute(new Float32Array(branchRoots), 1));
  crownMesh.geometry.setAttribute('leafTile', new THREE.InstancedBufferAttribute(new Float32Array(tiles), 2));
  crownMesh.geometry.setAttribute('rootHeight', new THREE.InstancedBufferAttribute(new Float32Array(crownRoots), 1));
  for (const mesh of [branchesMesh, crownMesh]) {
    mesh.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mesh.material.map, alphaTest: mesh.material.alphaTest });
    depth.defines = { ...mesh.material.defines };
    depth.onBeforeCompile = mesh.material.onBeforeCompile;
    mesh.customDepthMaterial = depth;
  }
  crownMesh.receiveShadow = true;
  crownMesh.userData.blocksSkyAt = hit => {
    if (!bladePixels) return false;
    const u = (tiles[2 * hit.instanceId] + hit.uv.x) * .5;
    const v = (tiles[2 * hit.instanceId + 1] + hit.uv.y) * .5;
    const x = Math.min(maskSize - 1, Math.floor(maskSize * u));
    const y = Math.min(maskSize - 1, Math.floor(maskSize * (1 - v)));
    return bladePixels[4 * (y * maskSize + x) + 3] >= leaves.alphaTest * 255;
  };
  scene.add(branchesMesh, crownMesh);
  const palettes = {
    Spring: [0xaccb71, 0x8ab553, 0xb1c968, 0x77994a, 0xa0bd67],
    Summer: [0x47663d, 0x69894a, 0x345739, 0x829850, 0x4d754d],
    Autumn: [0xc67128, 0xbb4430, 0xe5a53a, 0xb59a42, 0x93472b],
  };
  let currentSeason;
  return {
    update(season, breeze, elapsed, conifers, density) {
      setDensity(density);
      crownMesh.geometry.setDrawRange(0, Math.round(11 * density) * 24);
      lodgepoles.visible = conifers;
      branchesMesh.visible = !conifers;
      crownMesh.visible = !conifers && season !== 'Winter';
      const dt = elapsed - wind.value;
      wind.value = elapsed;
      amplitude.value = THREE.MathUtils.damp(amplitude.value, breeze, 1.2, dt);
      if (Math.abs(amplitude.value - breeze) < 0.001) amplitude.value = breeze;
      if (season === currentSeason) return;
      currentSeason = season;
      ground.material.color.set(season === 'Winter' ? 0xb9b4aa : season === 'Autumn' ? 0xd3b385 : 0xffffff);
      if (season === 'Winter') return;
      const palette = palettes[season].map(hex => new THREE.Color(hex));
      crowns.forEach(([, , color], index) => crownMesh.setColorAt(index, palette[foliage.indexOf(color)]));
      crownMesh.instanceColor.needsUpdate = true;
    },
  };
}
