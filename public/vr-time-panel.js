import * as THREE from './vendor/three/three.module.min.js';

import { controls, sections, displayValue } from './vr-controls.js?clearing=4';

const width = 768;
const height = 740;

export function formatSolarTime(minute) {
  const hours = String(Math.floor(minute / 60)).padStart(2, '0');
  return hours + ':' + String(minute % 60).padStart(2, '0');
}

export function createTimePanel(scene, xr, { setTime, selectPreset, toggleCycle, goLive, toggleSound, places, selectPlace, podium, shiftDate, stepSetting, visitSky, markBody, scope, aimScope, skyState, advanceTime, setWeather, identify }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panelWidth = 0.94;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(panelWidth, panelWidth * height / width),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  panel.name = 'Clearing controls';
  panel.renderOrder = 110;
  panel.visible = false;
  scene.add(panel);

  const presetButtons = ['Dawn', 'Noon', 'Dusk', 'Midnight'].map((label, index) => ({
    label, x: 36 + index * 178, y: 420, w: 162, h: 65, action: () => selectPreset(label),
  }));
  const placeButtons = places.map((place,i) => ({
    place, label: place.name, x: 36 + i%2*357, y: 108 + Math.floor(i/2)*80,
    w:339, h:66, action: () => selectPlace(place),
  }));
  const previousDay = { x: 36, y: 375, w: 145, h: 39, label: '−1 day', action: () => shiftDate(-1) };
  const nextDay = { x: 587, y: 375, w: 145, h: 39, label: '+1 day', action: () => shiftDate(1) };
  const cycleButton = { x: 36, y: 507, w: 696, h: 66, action: toggleCycle };
  const liveButton = { x: 36, y: 590, w: 339, h: 63, label: 'Live now', action: goLive };
  const soundButton = { x: 393, y: 590, w: 339, h: 63, action: toggleSound };
  let page = 'Time';
  const tabs = ['Time', ...Object.keys(sections)].map((name, i) => ({
    label: name, x: 24 + i * 145, y: 25, w: 140, h: 58, action() { page = name; },
  }));
  const rows = {};
  for (const [name, keys] of Object.entries(sections)) {
    rows[name] = keys.flatMap((key, i) => [-1, 1].map(direction => ({
      key, direction, label: direction < 0 ? '−' : '+',
      x: direction < 0 ? 42 : 630, y: 115 + i * 100, w: 96, h: 70,
      action: () => stepSetting(key, direction),
    })));
  }
  const skyButtons = [...presetButtons, ...placeButtons, previousDay, nextDay, cycleButton, liveButton, soundButton];
  const soundSwitch = { ...cycleButton, y: 530, action: toggleSound };
  rows.Sound.push(soundSwitch);
  const markButton = { ...liveButton, y: 285, label: 'Mark in the sky', action: markBody };
  const visitButton = { ...cycleButton, y: 470, action: visitSky };
  const aimButton = { ...soundButton, y:285, label:'Aim telescope', action() { if (aimScope()) togglePanel(); } };
  rows.Explore.push(markButton, aimButton, visitButton);
  const close = { x: 538, y: 664, w: 192, h: 55, label: 'Close', action: togglePanel };
  function buttons() { return [...tabs, close, ...(page === 'Time' ? skyButtons : rows[page])]; }

  function buttonAt(hit) {
    return buttons().find(({ x, y, w, h, disabled }) =>
      !disabled && hit.x >= x && hit.x <= x + w && hit.y >= y && hit.y <= y + h);
  }

  const ray = new THREE.Raycaster();
  const rotation = new THREE.Matrix4();
  const head = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let dragOwner;
  let nearGrab = false;
  let scopeGrab;
  const gripVector = new THREE.Vector3();
  function steerScope(sight) {
    const frame = xr.getFrame(), space = xr.getReferenceSpace();
    const viewer = frame?.getViewerPose(space);
    if (!viewer) return;
    if (scopeGrab.hand) {
      const tip = frame.getJointPose(scopeGrab.hand.get('index-finger-tip'),space);
      if (!tip) return;
      gripVector.copy(tip.transform.position);
    } else sight.at(scopeGrab.distance,gripVector);
    gripVector.sub(viewer.transform.position).normalize();
    if (scopeGrab.started) scope.drag(gripVector);
    else { scope.grab(gripVector); scopeGrab.started = true; }
  }
  let showOnNextFrame = false;
  let placePodium = false;
  let lastRender = '';

  function controllerRay(controller) {
    controller.updateWorldMatrix(true, false);
    rotation.extractRotation(controller.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(rotation);
    return ray.ray;
  }

  function aim(controller) {
    controllerRay(controller);
    const hit = ray.intersectObject(panel, false)[0];
    if (!hit) return null;
    return { x: hit.uv.x * width, y: (1 - hit.uv.y) * height, distance: hit.distance };
  }

  const orientation = new THREE.Quaternion();
  function locate({ position, orientation: direction }) {
    head.copy(position);
    forward.set(0, 0, -1).applyQuaternion(orientation.copy(direction));
    forward.y = 0;
    if (forward.lengthSq() < 0.01) forward.set(0, 0, -1);
    if (placePodium) {
      podium.position(head, forward);
      scope.position(head, forward);
      placePodium = false;
    }
    if (!showOnNextFrame) return;
    showOnNextFrame = false;
    panel.position.copy(head).addScaledVector(forward.normalize(), 1.25);
    panel.position.y = Math.max(0.56, head.y - 0.10);
    panel.rotation.y = Math.atan2(-forward.x, -forward.z);
    panel.updateMatrixWorld(true);
    panel.visible = true;
  }

  const lineGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(), new THREE.Vector3(0, 0, -1),
  ]);
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xd4ebaf, transparent: true, opacity: 0.65 });
  const skyDrags = new Map();
  // A two-tone reticle stays legible on pale selected tabs and dark buttons.
  const pointerFace = document.createElement('canvas');
  pointerFace.width = pointerFace.height = 96;
  const ink = pointerFace.getContext('2d');
  ink.beginPath();
  ink.arc(48, 48, 31, 0, Math.PI * 2);
  ink.strokeStyle = '#10201c';
  ink.lineWidth = 16;
  ink.stroke();
  ink.strokeStyle = '#fff8d8';
  ink.lineWidth = 7;
  ink.stroke();
  ink.beginPath();
  ink.arc(48, 48, 6, 0, Math.PI * 2);
  ink.fillStyle = '#fff8d8';
  ink.fill();
  ink.lineWidth = 2;
  ink.strokeStyle = '#10201c';
  ink.stroke();
  const pointerGeometry = new THREE.PlaneGeometry(.038,.038);
  const pointerMaterial = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(pointerFace),
    transparent:true, depthTest:false, depthWrite:false, fog:false, toneMapped:false});

  const handDirection = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const projected = new THREE.Vector3();
  function moveSky(drag, direction) {
    if (!drag) return;
    // Leave small pointing tremors as taps, so stars can still be identified.
    if (!drag.moved && drag.start.angleTo(direction) < .045) return;
    drag.moved = true;
    if (drag.tool === 'Weather') {
      const levels = controls.weather.values;
      const delta = Math.asin(THREE.MathUtils.clamp(direction.y, -1, 1)) - drag.elevation;
      const index = THREE.MathUtils.clamp(drag.weather + Math.round(delta / .16), 0, levels.length - 1);
      setWeather(levels[index]);
    } else {
      projected.copy(direction).projectOnPlane(drag.pole);
      if (projected.lengthSq() > .035 && drag.previous.lengthSq() > .035) {
        const angle = Math.atan2(drag.pole.dot(cross.crossVectors(drag.previous, projected)), drag.previous.dot(projected));
        advanceTime(-angle * 12 / Math.PI);
      }
      drag.previous.copy(projected);
    }
  }
  function togglePanel() {
    showOnNextFrame = !panel.visible && !showOnNextFrame;
    panel.visible = false;
    dragOwner = undefined;
    skyDrags.clear();
  }
  function instrumentHit(ray) {
    const desk = podium.touch(ray) || podium.pick(ray);
    const barrel = scope.pick(ray);
    return barrel && barrel.distance < (desk?.distance ?? Infinity) ? barrel : desk;
  }

  const controllers = Array.from({ length: 2 }, (_, index) => {
    const controller = xr.getController(index);
    const line = new THREE.Line(lineGeometry, lineMaterial);
    line.visible = false;
    controller.add(line);
    scene.add(controller);

    const cursor = new THREE.Mesh(pointerGeometry, pointerMaterial);
    cursor.name = 'Panel cursor';
    cursor.renderOrder = panel.renderOrder + 1;
    cursor.visible = false;
    panel.add(cursor);
    const pointer = { controller, line, cursor, hover: undefined };
    let input;
    controller.addEventListener('connected', event => { input = event.data; });
    let pressedButton;
    let pressedDesk;
    let skyTap;
    function target() {
      const menu = panel.visible && aim(controller);
      if (menu) return {menu};
      return {desk: instrumentHit(controllerRay(controller))};
    }
    controller.addEventListener('squeezestart', () => {
      pressedButton = pressedDesk = undefined;
      togglePanel();
    });
    controller.addEventListener('selectstart', () => {
      pressedButton = pressedDesk = undefined;
      skyTap = false;
      if (dragOwner || skyDrags.has(controller)) return;
      const {menu,desk} = target();
      if (menu) {
        pressedButton = buttonAt(menu);
        if (pressedButton?.place) selectPlace(pressedButton.place);
      }
      if (!desk) {
        const direction = controllerRay(controller).direction;
        if (!panel.visible && !menu && direction.y > .08) {
          const { latitude, tool: setting, weather } = skyState();
          const left = input?.handedness === 'left';
          const tool = setting === 'Split hands' ? (left ? 'Weather' : 'Time')
            : setting === 'Swap hands' ? (left ? 'Time' : 'Weather') : setting;
          if ([...skyDrags.values()].some(drag => drag.tool === tool)) return;
          const lat = THREE.MathUtils.degToRad(latitude);
          const pole = new THREE.Vector3(0, Math.sin(lat), -Math.cos(lat));
          skyDrags.set(controller, { hand: input?.hand, tool, pole, moved: false, start: direction.clone(),
            previous: direction.clone().projectOnPlane(pole), elevation: Math.asin(direction.y),
            weather: controls.weather.values.indexOf(weather) });
          skyTap = true;
        }
        return;
      }
      pressedDesk = desk;
      if (desk.kind === 'controls') togglePanel();
      if (desk.kind === 'place') selectPlace(desk.place);
      if (desk.kind === 'scope') {
        dragOwner = controller;
        scopeGrab = { distance:desk.distance, hand:input?.hand, started:false };
        return;
      }
      if (desk.kind === 'dial' && !skyDrags.size) {
        scopeGrab = false;
        dragOwner = controller;
        nearGrab = !!desk.near;
        podium.grab(desk);
        setTime(podium.hourAt(desk));
      }
    });
    controller.addEventListener('select', () => {
      const {menu,desk} = target();
      if (pressedButton && !pressedButton.place && menu && buttonAt(menu) === pressedButton) pressedButton.action();
      else if (skyTap && !skyDrags.get(controller)?.moved && !pressedDesk && !panel.visible && !desk && !dragOwner) identify(controllerRay(controller));
      pressedButton = pressedDesk = undefined;
    });
    for (const event of ['selectend', 'disconnected']) {
      controller.addEventListener(event, () => {
        const drag = skyDrags.get(controller);
        if (drag) {
          skyTap = event !== 'disconnected' && !drag.moved;
          skyDrags.delete(controller);
        }
        if (dragOwner === controller) dragOwner = undefined;
        if (event === 'disconnected') pressedButton = pressedDesk = undefined;
      });
    }
    return pointer;
  });

  xr.addEventListener('sessionstart', () => { placePodium = true; });
  xr.addEventListener('sessionend', () => {
    panel.visible = false;
    showOnNextFrame = false;
    dragOwner = undefined;
    skyDrags.clear();
    for (const pointer of controllers) {
      pointer.cursor.visible = pointer.line.visible = false;
      pointer.hover = undefined;
    }
    lastRender = '';
  });

  function update({ hour, mode, place, date, presets, settings, sound, audioError, guide, visitLabel }) {
    if (showOnNextFrame || placePodium) {
      const pose = xr.getFrame()?.getViewerPose(xr.getReferenceSpace());
      if (pose) locate(pose.transform);
    }
    for (const pointer of controllers) {
      const { controller, line, cursor } = pointer;
      line.visible = controller.visible;
      const menu = controller.visible && panel.visible && aim(controller);
      const hover = menu ? buttonAt(menu) : undefined;
      if (pointer.hover !== hover) {
        pointer.hover = hover;
        lastRender = '';
      }
      cursor.visible = Boolean(menu);
      if (menu) {
        cursor.position.set((menu.x / width - .5) * panelWidth, (.5 - menu.y / height) * panel.geometry.parameters.height, .001);
      }
      if (!controller.visible) continue;
      const skyDrag = skyDrags.get(controller);
      const sight = controllerRay(controller);
      if (skyDrag?.hand) {
        const frame = xr.getFrame();
        const space = xr.getReferenceSpace();
        const tip = frame?.getJointPose(skyDrag.hand.get('index-finger-tip'), space);
        const viewer = frame?.getViewerPose(space);
        if (tip && viewer) {
          const direction = handDirection.copy(tip.transform.position).sub(viewer.transform.position).normalize();
          if (!skyDrag.handLocated) {
            skyDrag.start.copy(direction);
            skyDrag.previous.copy(direction).projectOnPlane(skyDrag.pole);
            skyDrag.elevation = Math.asin(direction.y);
            skyDrag.handLocated = true;
          }
          moveSky(skyDrag, direction);
        }
      } else moveSky(skyDrag, sight.direction);
      const dragging = dragOwner === controller;
      const desk = dragging && !scopeGrab ? (nearGrab ? podium.touch(sight, true) : podium.pick(sight, true))
        : instrumentHit(sight);
      line.scale.z = menu?.distance ?? Math.min(desk?.distance ?? Infinity, 1.8);
      if (dragging && scopeGrab) steerScope(sight);
      else if (dragging && desk?.kind === 'dial') setTime(podium.hourAt(desk));
    }
    if (!panel.visible) return;
    const minute = Math.floor(hour * 60 + 1e-8) % 1440;
    const renderKey = [minute, mode, place, date, sound, audioError, page, guide.caption, guide.visible, visitLabel, ...Object.values(settings)].join(':');
    if (renderKey === lastRender) return;
    lastRender = renderKey;
    cycleButton.label = mode === 'hold' ? 'Resume cycle' : mode === 'live' ? 'Start cycle' : 'Hold sky';
    liveButton.label = mode === 'live' ? 'Live now ✓' : 'Live now';
    for (const button of placeButtons) button.label = (button.place.name === place ? '✓  ' : '') + button.place.name;
    soundButton.label = audioError ? 'Retry sound' : sound ? 'Sound on' : 'Sound off';
    for (const button of presetButtons) button.disabled = presets[button.label] === null;
    markButton.disabled = aimButton.disabled = !guide.visible;
    visitButton.label = visitLabel;
    soundSwitch.label = soundButton.label;
    for (const button of placeButtons) button.active = button.place.name === place;
    for (const tab of tabs) tab.active = tab.label === page;
    drawPanel(context, minute, date, buttons(), page, settings, guide, controllers);
    texture.needsUpdate = true;
  }

  return { update };
}

function drawPanel(context, minute, date, buttons, page, settings, guide, pointers) {
  function text(value, x, y, size, color = '#f6f2dc') {
    context.font = size + 'px system-ui, sans-serif';
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(value, x, y);
  }

  context.fillStyle = '#0c1c16';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#48614a';
  context.lineWidth = 4;
  context.strokeRect(8, 8, width - 16, height - 16);
  if (page !== 'Time') {
    sections[page].forEach((key, i) => {
      text(controls[key].label, width / 2, 134 + i * 100, 26, '#b3d69e');
      text(displayValue(key, settings[key]), width / 2, 171 + i * 100, 32);
    });
  } else {
    text('Solar time  ' + formatSolarTime(minute), width/2, 350, 28, '#f6f2dc');
    text(date, width / 2, 394, 27, '#b3d69e');
  }

  if (page === 'Explore') {
    text(guide.caption, width / 2, 236, 31);
    text('Beside the podium · Hold the tube to aim', width / 2, 382, 24, '#b3d69e');
    text('Historical sky · 20 July 1969', width / 2, 432, 28, '#b3d69e');
    text(date + ' · ' + formatSolarTime(minute) + ' solar time', width / 2, 575, 26);
  }
  for (const button of buttons) {
    const { x, y, w, h, label, disabled, active } = button;
    context.fillStyle = disabled ? '#182920' : active ? '#d6c497' : '#233c2d';
    context.fillRect(x, y, w, h);
    if (pointers.some(pointer => pointer.hover === button)) {
      context.lineWidth = 5;
      context.strokeStyle = active ? '#31472e' : '#ffe093';
      context.strokeRect(x + 3, y + 3, w - 6, h - 6);
    }
    text(label, x + w / 2, y + h / 2, h < 45 ? 23 : 30, disabled ? '#8c9a89' : active ? '#17251b' : '#f6f2dc');
  }
  const hint = { 'Split hands': 'Left · weather     Right · time', 'Swap hands': 'Left · time     Right · weather',
    Time: 'Hold the sky · Follow the sun’s arc', Weather: 'Hold the sky · Lift for heavier weather' };
  text(hint[settings.skyTool], 278, 692, 24, '#b3d69e');
}
