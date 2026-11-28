import { Quaternion, Vector3 } from './vendor/three/three.module.min.js';

// Synthesized woodland ambience. Its schedule uses audio time, independently
// of the sky clock, so moving the dial never speeds the calls up.
export function createClearingAudio(xr, settings) {
  let audio;
  let enabled = false;
  let nextCall = 0;
  let nextThunder = 0;
  let wasAudible = false;
  const forward = new Vector3();
  const up = new Vector3();
  const orientation = new Quaternion();
  const position = new Vector3();

  function build() {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    function sourceAt(x, y, z) {
      const pan = context.createPanner();
      pan.panningModel = 'HRTF';
      pan.refDistance = 3;
      pan.positionX.value = x;
      pan.positionY.value = y;
      pan.positionZ.value = z;
      pan.connect(master);
      return pan;
    }

    const rustle = context.createBufferSource();
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    rustle.buffer = buffer;
    rustle.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 720;
    filter.Q.value = 0.65;
    const breeze = context.createGain();
    rustle.connect(filter).connect(breeze).connect(sourceAt(2.8, 6, -1));
    rustle.start();

    function noiseLayer(type, frequency, position, offset) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const tone = context.createBiquadFilter();
      tone.type = type;
      tone.frequency.value = frequency;
      tone.Q.value = .55;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(tone).connect(gain).connect(sourceAt(...position));
      source.start(0, offset);
      return gain;
    }
    const patter = noiseLayer('bandpass', 3200, [-3, 3, -2], .41);
    const rainfall = noiseLayer('lowpass', 1800, [4, 2, 3], 1.24);
    const thunder = noiseLayer('lowpass', 150, [-8, 3, -11], .73);
    const cricket = context.createOscillator();
    cricket.frequency.value = 3550;
    const insects = context.createGain();
    insects.gain.value = 0;
    // A short recorded envelope keeps chirps smooth between headset frames.
    const envelope = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const pulse = envelope.getChannelData(0);
    for (let i = 0; i < pulse.length; i++) {
      const t = i / pulse.length;
      pulse[i] = t < .32 ? Math.sin(Math.PI * t / .32) ** 2 * Math.sin(Math.PI * t * 26) ** 4 : 0;
    }
    const rhythm = context.createBufferSource();
    rhythm.buffer = envelope;
    rhythm.loop = true;
    const gate = context.createGain();
    gate.gain.value = 0;
    rhythm.connect(gate.gain);
    cricket.connect(gate).connect(insects).connect(sourceAt(3, .35, -2));
    rhythm.start();
    cricket.start();
    return { context, master, breeze, patter, rainfall, thunder, insects,
      bird: sourceAt(-5, 5, -7), owl: sourceAt(8, 4, 9) };
  }

  async function toggle() {
    if (enabled) {
      enabled = false;
      syncAudibility();
      return;
    }
    audio ||= build();
    await audio.context.resume();
    if (audio.context.state !== 'running') throw new Error('The audio context is suspended.');
    enabled = true;
    syncAudibility();
  }

  function syncAudibility() {
    if (!audio) return;
    const { context, master } = audio;
    const session = xr.getSession();
    const audible = enabled && (session ? session.visibilityState === 'visible' : !document.hidden);
    if (audible === wasAudible) return;
    const now = context.currentTime;
    master.gain.setTargetAtTime(audible ? settings.volume : 0, now, 0.05);
    if (audible) nextCall = now + 2;
    wasAudible = audible;
  }

  document.addEventListener('visibilitychange', syncAudibility);
  xr.addEventListener('sessionstart', () => {
    xr.getSession().addEventListener('visibilitychange', syncAudibility);
    syncAudibility();
  });
  xr.addEventListener('sessionend', syncAudibility);

  function update(camera, sunAltitude, wind, weather, season, latitude) {
    if (!wasAudible) return;
    const { context, breeze } = audio;
    const now = context.currentTime;
    const session = xr.getSession();
    const pose = session && xr.getFrame()?.getViewerPose(xr.getReferenceSpace());
    if (pose) {
      position.copy(pose.transform.position);
      orientation.copy(pose.transform.orientation);
    } else if (!session) {
      position.copy(camera.position);
      orientation.copy(camera.quaternion);
    }
    forward.set(0, 0, -1).applyQuaternion(orientation);
    up.set(0, 1, 0).applyQuaternion(orientation);
    const listener = context.listener;
    listener.positionX.value = position.x;
    listener.positionY.value = position.y;
    listener.positionZ.value = position.z;
    listener.forwardX.value = forward.x;
    listener.forwardY.value = forward.y;
    listener.forwardZ.value = forward.z;
    listener.upX.value = up.x;
    listener.upY.value = up.y;
    listener.upZ.value = up.z;
    const storm = weather === 'Storm';
    const rain = storm || weather === 'Rain';
    const gust = .65 + .22 * Math.sin(now * .37) + .13 * Math.sin(now * .81);
    audio.master.gain.setTargetAtTime(settings.volume, now, .085);
    breeze.gain.value = settings.windMix * wind * (.11 + .10 * gust);
    audio.patter.gain.setTargetAtTime(rain ? settings.rainMix * (.28 + .10 * gust) : 0, now, .42);
    audio.rainfall.gain.setTargetAtTime(rain ? settings.rainMix * (storm ? .58 : .27) : 0, now, .6);
    audio.insects.gain.setTargetAtTime(!rain && season === 'Summer' && sunAltitude < -2 && Math.abs(latitude) < 60
      ? settings.calls * .035 : 0, now, .45);
    if (!storm) nextThunder = 0;
    else if (!nextThunder) nextThunder = now + 2;
    else if (now > nextThunder + 5) nextThunder = now + 8 + Math.random() * 12;
    const rumble = storm && now >= nextThunder ? Math.sin(Math.PI * Math.min(1, (now-nextThunder)/5)) ** 2 : 0;
    audio.thunder.gain.setTargetAtTime(settings.rainMix * rumble * (3 + gust), now, .15);

    if (now >= nextCall && !rain && settings.calls > 0) {
      const owl = sunAltitude < -6;
      call(owl, now);
      nextCall = now + (owl ? 15 : 6) + Math.random() * 10;
    }
  }

  function call(owl, now) {
    const { context, bird } = audio;
    // Same owl and woodland-bird pitch patterns as the projection.
    const notes = owl ? [[0, .26, 410], [.42, .28, 410], [.9, .65, 365]]
      : [[0, .16, 2450], [.28, .2, 2920], [.64, .3, 2580]];
    for (const [offset, duration, pitch] of notes) {
      const start = now + offset;
      const end = start + duration;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = owl ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(pitch * .82, start);
      oscillator.frequency.exponentialRampToValueAtTime(pitch * 1.15, start + duration * .35);
      oscillator.frequency.exponentialRampToValueAtTime(pitch * .9, end);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.linearRampToValueAtTime((owl ? .40 : .23) * settings.calls, start + duration * .2);
      gain.gain.exponentialRampToValueAtTime(.0001, end);
      oscillator.connect(gain).connect(owl ? audio.owl : bird);
      oscillator.start(start);
      oscillator.stop(end);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
  }

  return { toggle, update, get enabled() { return enabled; } };
}
