// Procedural textures drawn on canvases: no image downloads, crisp at any size.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function finish(c: HTMLCanvasElement, anisotropy: number, srgb = true): Texture {
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

/** Wavy grain lines over a base tone. */
function grain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rand: () => number,
  lines: number,
) {
  for (let i = 0; i < lines; i++) {
    const gy = y + rand() * h;
    const amp = 0.6 + rand() * 2.2;
    const freq = 0.004 + rand() * 0.02;
    const phase = rand() * 10;
    ctx.strokeStyle =
      rand() < 0.5 ? `rgba(40,22,10,${0.05 + rand() * 0.12})` : `rgba(255,220,170,${0.03 + rand() * 0.06})`;
    ctx.lineWidth = 0.5 + rand() * 1.4;
    ctx.beginPath();
    for (let gx = x; gx <= x + w; gx += 6) {
      const yy = gy + Math.sin(gx * freq + phase) * amp + Math.sin(gx * freq * 3.1) * amp * 0.3;
      if (gx === x) ctx.moveTo(gx, yy);
      else ctx.lineTo(gx, yy);
    }
    ctx.stroke();
  }
}

/** Dark lacquered walnut, the classic beit midrash bookcase. */
export function woodTexture(anisotropy: number): Texture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const rand = rng(7);
  const g = ctx.createLinearGradient(0, 0, 0, S);
  for (let i = 0; i <= 8; i++)
    g.addColorStop(i / 8, `hsl(${18 + rand() * 8}, ${42 + rand() * 12}%, ${19 + rand() * 7}%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = rand() < 0.6 ? `rgba(20,8,2,${0.08 + rand() * 0.14})` : `rgba(150,80,40,${0.05 + rand() * 0.08})`;
    ctx.fillRect(0, rand() * S, S, 3 + rand() * 26);
  }
  grain(ctx, 0, 0, S, S, rand, 360);
  for (let i = 0; i < 3; i++) {
    const kx = rand() * S,
      ky = rand() * S;
    for (let r = 24; r > 2; r -= 3) {
      ctx.strokeStyle = `rgba(15,6,2,${0.14 + (24 - r) * 0.01})`;
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 2.4, r * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return finish(c, anisotropy);
}

/** Jerusalem stone floor: 60 cm limestone slabs, each a slightly different cream, with fine pits. */
export function stoneTexture(anisotropy: number): Texture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const rand = rng(13);
  const n = 4; // 4 x 4 slabs per tile (tile = 2.4 m)
  const t = S / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      ctx.fillStyle = `hsl(${34 + rand() * 6}, ${30 + rand() * 12}%, ${68 + rand() * 7}%)`;
      ctx.fillRect(x * t, y * t, t, t);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(${rand() < 0.5 ? "120,95,60" : "255,250,235"},${rand() * 0.12})`;
        ctx.beginPath();
        ctx.arc(x * t + rand() * t, y * t + rand() * t, rand() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      const cloud = ctx.createRadialGradient(
        x * t + rand() * t,
        y * t + rand() * t,
        0,
        x * t + t / 2,
        y * t + t / 2,
        t,
      );
      cloud.addColorStop(0, "rgba(255,245,225,.18)");
      cloud.addColorStop(1, "rgba(160,130,90,.12)");
      ctx.fillStyle = cloud;
      ctx.fillRect(x * t, y * t, t, t);
    }
  }
  ctx.fillStyle = "rgba(110,90,65,.28)";
  for (let i = 0; i <= n; i++) {
    ctx.fillRect(i * t - 1.5, 0, 3, S);
    ctx.fillRect(0, i * t - 1.5, S, 3);
  }
  return finish(c, anisotropy);
}

/** Sefer spine (tinted per book): leather grain, gilt bands and a title panel. */
export function spineTexture(anisotropy: number): Texture {
  const [c, ctx] = canvas(64, 256);
  const rand = rng(3);
  ctx.fillStyle = "#e6e6e6";
  ctx.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${rand() * 0.07})`;
    ctx.fillRect(rand() * 64, rand() * 256, 1 + rand() * 2, 1);
  }
  ctx.fillStyle = "#ffe9a8";
  for (const y of [16, 22, 232, 238]) ctx.fillRect(0, y, 64, 2.5);
  ctx.fillRect(10, 70, 44, 2); // title panel
  ctx.fillRect(10, 112, 44, 2);
  ctx.fillStyle = "rgba(255,233,168,.75)";
  for (let y = 80; y < 106; y += 7) ctx.fillRect(16 + rand() * 6, y, 26 + rand() * 6, 2.5);
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillRect(0, 248, 64, 8);
  return finish(c, anisotropy);
}

/** Felt-like noise for the reading-area rugs. */
export function feltTexture(anisotropy: number): Texture {
  const [c, ctx] = canvas(256, 256);
  const rand = rng(5);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${rand() * 0.08})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1, 1 + rand() * 2);
  }
  return finish(c, anisotropy);
}

export { rng };
