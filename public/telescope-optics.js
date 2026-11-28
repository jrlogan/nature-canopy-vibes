// Draw into a 300 px square. Both the projection and the VR eyepiece use these illustrations.
window.drawTelescopeBody = function drawTelescopeBody(ctx, name, illumination, phase) {
  const size = 300;
  const radius = name === 'Saturn' ? 62 : 105;
  function rings() {
    ctx.save();
    ctx.translate(150, 150);
    ctx.rotate(-.3);
    ctx.scale(1, .34);
    for (const [color, width, radius] of [['#c5b797', 24, 111], ['#514d42', 4, 112]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (name === 'Saturn') rings();
  const pigment = {
    Moon: [190,190,184], Mercury: [173,162,144], Venus: [239,222,171],
    Mars: [204,112,73], Jupiter: [218,190,150], Saturn: [222,202,157],
  }[name];
  const pixels = ctx.getImageData(0, 0, size, size);
  const zLight = 2 * illumination - 1;
  const xLight = Math.sqrt(Math.max(0, 1 - zLight*zLight)) * (name === 'Moon' && phase > .5 ? -1 : 1);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const nx = x/radius, ny = y/radius;
      const squared = nx*nx + ny*ny;
      if (squared > 1) continue;
      const nz = Math.sqrt(1 - squared);
      const light = .035 + .965 * Math.pow(Math.max(0, nx*xLight + nz*zLight), .55);
      let tone = .94;
      if (name === 'Jupiter' || name === 'Saturn') tone = .82 + .14 * Math.sin(ny*24 + Math.sin(nx*8)*.3);
      else if (name !== 'Venus') tone = .78 + .18 * Math.sin(nx*13 + Math.sin(ny*9)) * Math.cos(ny*17);
      const index = ((y+150)*size + x+150)*4;
      for (let c = 0; c < 3; c++) pixels.data[index+c] = pigment[c] * light * tone;
      pixels.data[index+3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  if (name === 'Saturn') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 150, size, 150);
    ctx.clip();
    rings();
    ctx.restore();
  }
};
