// The headset panel and the browser use the same ranges and state.
export const controls = {
  season: { label: 'Season', values: ['Calendar', 'Spring', 'Summer', 'Autumn', 'Winter'] },
  weather: { label: 'Weather', values: ['Clear', 'Cloudy', 'Rain', 'Storm'] },
  wind: { label: 'Wind', values: ['Calm', 'Gentle', 'Breezy'], initial: 'Gentle' },
  cloud: { label: 'Cloud cover', max: 1, step: .1, initial: 0 },
  foliage: { label: 'Foliage density', max: 1, step: .1, initial: 1 },
  skyTool: { label: 'Sky gesture', values: ['Split hands', 'Swap hands', 'Time', 'Weather'] },
  stars: { label: 'Star brightness', max: 2, step: .1, initial: 1 },
  figures: { label: 'Constellations', values: ['Off', 'On'] },
  compass: { label: 'Compass', values: ['Off', 'On'] },
  pace: { label: 'Time cycle', values: ['3 min/day', '12 min/day', '1 min/day'] },
  volume: { label: 'Master volume', max: 1, step: .1, initial: .6 },
  windMix: { label: 'Leaves & wind', max: 1, step: .1, initial: .55 },
  rainMix: { label: 'Rain & thunder', max: 1, step: .1, initial: .65 },
  target: { label: 'Sky finder', values: ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] },
  calls: { label: 'Wildlife calls', max: 1, step: .1, initial: .5 },
};

export const sections = {
  Woodland: ['season', 'weather', 'wind', 'cloud', 'foliage'],
  Sky: ['skyTool', 'stars', 'figures', 'compass', 'pace'],
  Sound: ['volume', 'windMix', 'rainMix', 'calls'],
  Explore: ['target'],
};

export function displayValue(key, value) {
  return controls[key].values ? value : Math.round(value * 100) + '%';
}

export function setupControls(params) {
  const settings = {};
  const fields = {};
  function set(key, value) {
    settings[key] = value;
    fields[key].input.value = value;
    fields[key].output.textContent = controls[key].values ? '' : displayValue(key, value);
  }
  function step(key, direction) {
    const { values, step, max } = controls[key];
    const current = settings[key];
    set(key, values ? values[(values.indexOf(current) + direction + values.length) % values.length]
      : Math.min(max, Math.max(0, Math.round((current + direction * step) * 100) / 100)));
  }
  for (const [section, keys] of Object.entries(sections)) {
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = section;
    details.append(title);
    for (const key of keys) {
      const spec = controls[key];
      const label = document.createElement('label');
      label.className = 'control-row';
      const input = document.createElement(spec.values ? 'select' : 'input');
      const output = document.createElement('output');
      input.id = key;
      if (spec.values) input.append(...spec.values.map(value => new Option(value, value)));
      else Object.assign(input, { type: 'range', min: 0, max: spec.max, step: .01 });
      const param = params.get(key);
      const initial = spec.initial ?? spec.values[0];
      const value = spec.values ? (spec.values.includes(param) ? param : initial)
        : (param?.trim() && Number.isFinite(+param) ? Math.min(spec.max, Math.max(0, +param)) : initial);
      fields[key] = { input, output };
      set(key, value);
      input.addEventListener(spec.values ? 'change' : 'input', () => set(key, spec.values ? input.value : input.valueAsNumber));
      label.append(spec.label, input, output);
      details.append(label);
    }
    if (section === 'Explore') details.append(document.querySelector('#sky-guide'));
    document.querySelector('#scene-controls').append(details);
  }
  return { settings, set, step };
}
