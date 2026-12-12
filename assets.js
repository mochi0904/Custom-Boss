import { SOLAR_PLANETS } from './config.js';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Flood-fill outer black background to transparent while preserving dark interiors (like Black Hole center or dark hair)
function keyBlackBackground(img, threshold = 22, feather = 26) {
  if (!img) return null;
  const w = img.width;
  const h = img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Downsampled flood fill (2x2 or full res) - full res BFS using typed array queue is <10ms for 1024x1024
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBg = (idx) => {
    const p = idx * 4;
    const m = Math.max(data[p], data[p + 1], data[p + 2]);
    return m <= threshold;
  };

  const pushSeed = (x, y) => {
    const idx = y * w + x;
    if (!visited[idx] && isBg(idx)) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    pushSeed(x, 0);
    pushSeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushSeed(0, y);
    pushSeed(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    data[p + 3] = 0; // transparent

    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && isBg(n)) { visited[n] = 1; queue[tail++] = n; }
    }
    if (x < w - 1) {
      const n = idx + 1;
      if (!visited[n] && isBg(n)) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y > 0) {
      const n = idx - w;
      if (!visited[n] && isBg(n)) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y < h - 1) {
      const n = idx + w;
      if (!visited[n] && isBg(n)) { visited[n] = 1; queue[tail++] = n; }
    }
  }

  // Soft edge feathering for pixels adjacent to keyed background
  for (let i = 0; i < total; i++) {
    if (visited[i]) continue;
    const x = i % w;
    const y = (i - x) / w;
    const touchesBg =
      (x > 0 && visited[i - 1]) ||
      (x < w - 1 && visited[i + 1]) ||
      (y > 0 && visited[i - w]) ||
      (y < h - 1 && visited[i + w]);
    if (touchesBg) {
      const p = i * 4;
      const lum = Math.max(data[p], data[p + 1], data[p + 2]);
      if (lum < threshold + feather) {
        data[p + 3] = Math.round(((lum - threshold) / feather) * 200);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

// High-craft ornate non-rectangular Twilight Sword (황혼의 검) sprite on canvas
function buildTwilightSwordCanvas() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 640;
  const ctx = c.getContext('2d');
  const cx = 128;

  ctx.save();
  // Outer crimson-amber aura
  ctx.shadowColor = '#f43f5e';
  ctx.shadowBlur = 24;

  // Blazing crescent-edged sword blade (pointing UP)
  const bladeGrad = ctx.createLinearGradient(cx - 26, 20, cx + 26, 440);
  bladeGrad.addColorStop(0, '#fff7ed');
  bladeGrad.addColorStop(0.25, '#fbbf24');
  bladeGrad.addColorStop(0.65, '#f43f5e');
  bladeGrad.addColorStop(1, '#7e22ce');

  ctx.fillStyle = bladeGrad;
  ctx.beginPath();
  ctx.moveTo(cx, 18); // razor tip
  ctx.quadraticCurveTo(cx + 22, 110, cx + 24, 230);
  ctx.lineTo(cx + 15, 255);
  ctx.lineTo(cx + 28, 300);
  ctx.lineTo(cx + 19, 430);
  ctx.lineTo(cx - 19, 430);
  ctx.lineTo(cx - 28, 300);
  ctx.lineTo(cx - 15, 255);
  ctx.lineTo(cx - 24, 230);
  ctx.quadraticCurveTo(cx - 22, 110, cx, 18);
  ctx.closePath();
  ctx.fill();

  // Inner metallic ridge & twilight runes
  ctx.shadowBlur = 0;
  const coreGrad = ctx.createLinearGradient(cx, 35, cx, 420);
  coreGrad.addColorStop(0, '#ffffff');
  coreGrad.addColorStop(0.4, '#fde047');
  coreGrad.addColorStop(1, '#4c0519');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(cx, 38);
  ctx.lineTo(cx + 8, 420);
  ctx.lineTo(cx - 8, 420);
  ctx.closePath();
  ctx.fill();

  // Glowing golden glyphs down the fuller
  ctx.fillStyle = '#fef08a';
  for (let y = 100; y <= 390; y += 48) {
    ctx.beginPath();
    ctx.moveTo(cx, y - 10);
    ctx.lineTo(cx + 5, y);
    ctx.lineTo(cx, y + 10);
    ctx.lineTo(cx - 5, y);
    ctx.closePath();
    ctx.fill();
  }

  // Ornate crescent solar crossguard
  const guardGrad = ctx.createLinearGradient(cx - 72, 420, cx + 72, 470);
  guardGrad.addColorStop(0, '#fbbf24');
  guardGrad.addColorStop(0.5, '#9f1239');
  guardGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = guardGrad;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 78, 405);
  ctx.quadraticCurveTo(cx - 42, 448, cx, 430);
  ctx.quadraticCurveTo(cx + 42, 448, cx + 78, 405);
  ctx.quadraticCurveTo(cx + 50, 468, cx, 462);
  ctx.quadraticCurveTo(cx - 50, 468, cx - 78, 405);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center twilight ruby core
  ctx.fillStyle = '#fb7185';
  ctx.beginPath();
  ctx.arc(cx, 444, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff1f2';
  ctx.beginPath();
  ctx.arc(cx - 3, 441, 4, 0, Math.PI * 2);
  ctx.fill();

  // Hilt & spiked pommel
  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(cx - 9, 460, 18, 118);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  for (let y = 472; y < 572; y += 16) {
    ctx.beginPath();
    ctx.moveTo(cx - 9, y);
    ctx.lineTo(cx + 9, y + 10);
    ctx.stroke();
  }

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(cx, 622);
  ctx.lineTo(cx + 18, 586);
  ctx.lineTo(cx, 574);
  ctx.lineTo(cx - 18, 586);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return c;
}

// High-detail procedural Solar System Planet canvases
function buildPlanetCanvas(planet) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = 74;

  // Atmospheric outer glow
  const glow = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.45);
  glow.addColorStop(0, planet.colorA + '88');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Back ring half
  if (planet.rings) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.strokeStyle = planet.colorA + 'aa';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Sphere shading
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const sph = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.35, r * 0.1, cx, cy, r * 1.15);
  sph.addColorStop(0, '#ffffff');
  sph.addColorStop(0.25, planet.colorA);
  sph.addColorStop(0.8, planet.colorB);
  sph.addColorStop(1, '#090912');
  ctx.fillStyle = sph;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  if (planet.bands) {
    for (let i = -3; i <= 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(cx - r, cy + i * 16 - 5, r * 2, 9);
    }
  } else {
    // Continents / craters
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(cx - 20, cy - 12, 16, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 22, cy + 16, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(cx + 10, cy - 26, 12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Front ring half
  if (planet.rings) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.strokeStyle = planet.colorA;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.4, r * 0.33, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  return c;
}

class AssetRegistry {
  constructor() {
    this.loaded = false;
    this.sprites = {};
    this.planets = [];
  }

  async loadAll() {
    if (this.loaded) return this;
    const [
      astra,
      astraAwakened,
      swordMilky,
      swordVoid,
      blackhole,
      arrow,
      curvedStar,
      apple,
      cosmicBg
    ] = await Promise.all([
      loadImage('assets/astra_boss.jpg'),
      loadImage('assets/astra_awakened.jpg'),
      loadImage('assets/sword_milkyway.jpg'),
      loadImage('assets/sword_void.jpg'),
      loadImage('assets/blackhole_vfx.jpg'),
      loadImage('assets/starlight_arrow.jpg'),
      loadImage('assets/curved_star.jpg'),
      loadImage('assets/apple_item.jpg'),
      loadImage('assets/cosmic_bg.jpg')
    ]);

    this.sprites = {
      astra: keyBlackBackground(astra, 20, 28),
      astraAwakened: keyBlackBackground(astraAwakened, 20, 28),
      swordMilky: keyBlackBackground(swordMilky, 20, 24),
      swordVoid: keyBlackBackground(swordVoid, 16, 22),
      swordTwilight: buildTwilightSwordCanvas(),
      blackhole: keyBlackBackground(blackhole, 16, 24),
      arrow: keyBlackBackground(arrow, 20, 24),
      curvedStar: keyBlackBackground(curvedStar, 20, 24),
      apple: keyBlackBackground(apple, 20, 24),
      cosmicBg
    };

    this.planets = SOLAR_PLANETS.map((p) => ({
      ...p,
      canvas: buildPlanetCanvas(p)
    }));

    this.loaded = true;
    return this;
  }
}

export const assets = new AssetRegistry();
