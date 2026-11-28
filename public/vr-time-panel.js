import * as THREE from './vendor/three/three.module.min.js';

const width = 768;
const height = 740;

export function formatSolarTime(minute) {
  const hours = String(Math.floor(minute / 60)).padStart(2, '0');
  return hours + ':' + String(minute % 60).padStart(2, '0');
}

export function createTimePanel(scene, xr, { setTime, selectPreset, toggleCycle, goLive, toggleSound, places, selectPlace, podium, shiftDate, cycleSetting, identify }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panelWidth = 0.94;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(panelWidth, panelWidth * height / width),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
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
  let forestOpen = false;
  const tab = { x: 405, y: 28, w: 327, h: 55, action() { forestOpen = !forestOpen; } };
  const conditions = ['season', 'weather', 'wind'].map((key, i) => ({
    key, x: 75, y: 180 + i * 125, w: 618, h: 86, action: () => cycleSetting(key),
  }));
  const forestButtons = [tab, ...conditions];
  const skyButtons = [tab, ...presetButtons, ...placeButtons, previousDay, nextDay, cycleButton, liveButton, soundButton];

  function buttonAt(hit) {
    return (forestOpen ? forestButtons : skyButtons).find(({ x, y, w, h, disabled }) =>
      !disabled && hit.x >= x && hit.x <= x + w && hit.y >= y && hit.y <= y + h);
  }

  const ray = new THREE.Raycaster();
  const rotation = new THREE.Matrix4();
  const head = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let dragOwner;
  let nearGrab = false;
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
      placePodium = false;
    }
    if (!showOnNextFrame) return;
    showOnNextFrame = false;
    panel.position.copy(head).addScaledVector(forward.normalize(), 1.25);
    panel.position.y = Math.max(0.56, head.y - 0.22);
    panel.rotation.y = Math.atan2(-forward.x, -forward.z);
    panel.updateMatrixWorld(true);
    panel.visible = true;
  }

  const lineGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(), new THREE.Vector3(0, 0, -1),
  ]);
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xd4ebaf, transparent: true, opacity: 0.65 });
  const controllers = Array.from({ length: 2 }, (_, index) => {
    const controller = xr.getController(index);
    const line = new THREE.Line(lineGeometry, lineMaterial);
    line.visible = false;
    controller.add(line);
    scene.add(controller);

    let pressedButton;
    let pressedDesk;
    function target() {
      const sight = controllerRay(controller);
      const desk = podium.touch(sight) || podium.pick(sight);
      const menu = panel.visible && aim(controller);
      if (menu && (!desk || menu.distance < desk.distance)) return {menu};
      return {desk};
    }
    controller.addEventListener('squeezestart', () => {
      pressedButton = pressedDesk = undefined;
      showOnNextFrame = !panel.visible && !showOnNextFrame;
      panel.visible = false;
      dragOwner = undefined;
    });
    controller.addEventListener('selectstart', () => {
      pressedButton = pressedDesk = undefined;
      if (dragOwner) return;
      const {menu,desk} = target();
      if (menu) {
        pressedButton = buttonAt(menu);
        if (pressedButton?.place) selectPlace(pressedButton.place);
      }
      if (!desk) return;
      pressedDesk = desk;
      if (desk.kind === 'place') selectPlace(desk.place);
      if (desk.kind === 'dial') {
        dragOwner = controller;
        nearGrab = !!desk.near;
        podium.grab(desk);
        setTime(podium.hourAt(desk));
      }
    });
    controller.addEventListener('select', () => {
      const {menu,desk} = target();
      if (pressedButton && !pressedButton.place && menu && buttonAt(menu) === pressedButton) pressedButton.action();
      else if (!pressedDesk && !panel.visible && !desk && !dragOwner) identify(controllerRay(controller));
      pressedButton = pressedDesk = undefined;
    });
    for (const event of ['selectend', 'disconnected']) {
      controller.addEventListener(event, () => {
        if (dragOwner === controller) dragOwner = undefined;
        if (event === 'disconnected') pressedButton = pressedDesk = undefined;
      });
    }
    return { controller, line };
  });

  xr.addEventListener('sessionstart', () => { placePodium = true; });
  xr.addEventListener('sessionend', () => {
    panel.visible = false;
    showOnNextFrame = false;
    dragOwner = undefined;
    for (const { line } of controllers) line.visible = false;
  });

  function update({ hour, mode, place, date, presets, settings, sound, audioError }) {
    if (showOnNextFrame || placePodium) {
      const pose = xr.getFrame()?.getViewerPose(xr.getReferenceSpace());
      if (pose) locate(pose.transform);
    }
    for (const { controller, line } of controllers) {
      line.visible = controller.visible;
      if (!line.visible || !controller.visible) continue;
      const sight = controllerRay(controller);
      const dragging = dragOwner === controller;
      const desk = dragging ? (nearGrab ? podium.touch(sight, true) : podium.pick(sight, true))
        : podium.touch(sight) || podium.pick(sight);
      const menu = panel.visible && aim(controller);
      line.scale.z = Math.min(desk?.distance ?? Infinity, menu?.distance ?? Infinity, 1.8);
      if (dragOwner === controller && desk?.kind === 'dial') setTime(podium.hourAt(desk));
    }
    if (!panel.visible) return;
    const minute = Math.floor(hour * 60 + 1e-8) % 1440;
    const renderKey = [minute, mode, place, date, sound, audioError, forestOpen, settings.season, settings.weather, settings.wind].join(':');
    if (renderKey === lastRender) return;
    lastRender = renderKey;
    cycleButton.label = mode === 'hold' ? 'Resume cycle' : mode === 'live' ? 'Start cycle' : 'Hold sky';
    liveButton.label = mode === 'live' ? 'Live now ✓' : 'Live now';
    for (const button of placeButtons) button.label = (button.place.name === place ? '✓  ' : '') + button.place.name;
    soundButton.label = audioError ? 'Retry sound' : sound ? 'Sound on' : 'Sound off';
    for (const button of presetButtons) button.disabled = presets[button.label] === null;
    tab.label = forestOpen ? '‹ Sky & time' : 'Forest conditions ›';
    for (const button of conditions) {
      const name = button.key[0].toUpperCase() + button.key.slice(1);
      button.label = name + '   ·   ' + settings[button.key] + '   ↻';
    }
    drawPanel(context, minute, date, forestOpen ? forestButtons : skyButtons, forestOpen);
    texture.needsUpdate = true;
  }

  return { update };
}

function drawPanel(context, minute, date, buttons, forestOpen) {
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
  if (forestOpen) text('Forest conditions', 200, 55, 33);
  else {
    text('Choose a place', 200, 55, 33);
    text('Solar time  ' + formatSolarTime(minute), width/2, 350, 28, '#f6f2dc');
    text(date, width / 2, 394, 27, '#b3d69e');
  }

  for (const { x, y, w, h, label, disabled } of buttons) {
    context.fillStyle = disabled ? '#182920' : '#233c2d';
    context.fillRect(x, y, w, h);
    text(label, x + w / 2, y + h / 2, h < 45 ? 23 : 30, disabled ? '#8c9a89' : '#f6f2dc');
  }
  text('Trigger to turn or select · Grip to hide', width / 2, 696, 24, '#b3d69e');
}
