// Императивная сборка воксель-города на чистом three.js (порт из voxel-city.html).
// Возвращает группу со статичной геометрией и ссылки на динамические части для render-loop.
import * as THREE from "three";
import type { MinistrySummary } from "@moc/shared";
import {
  ministryVisual,
  MOOD_PHRASES,
  type TopperKind,
} from "./city-config.js";
import {
  ministryFireLevel,
  type CountryMood,
  type CityPalette,
} from "../../shared/country-status.js";

// Детерминированный ГПСЧ — стабильная генерация при перерисовках.
function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// геометрия города
const NB = 6;
const PLOT = 4;
const ROAD = 2.4;
const PITCH = PLOT + ROAD;
const EXTENT = (NB - 1) * PITCH + PLOT;
const OFF = -EXTENT / 2;
const plotCenter = (i: number) => OFF + i * PITCH + PLOT / 2;
const HALF = EXTENT / 2 + ROAD;
const roadLine = (k: number) => OFF + k * PITCH + PLOT + ROAD / 2;

export const CITY_EXTENT = EXTENT;

interface Mover {
  axis: 0 | 1;
  lane: number;
  pos: number;
  speed: number;
  dir: 1 | -1;
}
interface Talker {
  sprite: THREE.Sprite;
  idx: number;
  phrase: number;
  next: number;
}

export interface CityBuildOptions {
  ministries: MinistrySummary[];
  mood: CountryMood;
  palette: CityPalette;
  /** Множитель плотности жителей/машин (мобайл/перф). */
  perf: number;
  /** Мягкие тени и труба-дым отключаются на слабых устройствах. */
  lowDetail: boolean;
  /** prefers-reduced-motion: пламя статично, без искр и мерцания. */
  reducedMotion: boolean;
}

/**
 * Сколько подвижных объектов (жителей/машин/баблов) разместить:
 * базовое количество масштабируется и перф-режимом (мобайл/слабое устройство),
 * и людностью по статусу страны (процветание — людно, коллапс — пусто).
 */
export function scaleCount(
  base: number,
  perf: number,
  density: number,
  min: number,
): number {
  return Math.max(min, Math.round(base * perf * density));
}

export interface CityScene {
  group: THREE.Group;
  /** Меши зданий-министерств для пикинга (тап по зданию). */
  pickables: Array<{ mesh: THREE.Mesh; ministryId: string }>;
  /** Обновляет анимацию (вызывается из render-loop). */
  tick: (now: number, dt: number) => void;
  /** Освобождает ресурсы. */
  dispose: () => void;
}

export function buildCity(opts: CityBuildOptions): CityScene {
  const { ministries, mood, palette, perf, lowDetail, reducedMotion } = opts;
  // Амплитуда тревожной дрожи города: растёт к кризису/коллапсу.
  const crisisShake = mood === "collapse" ? 0.16 : mood === "crisis" ? 0.07 : 0;
  // Сид завязан на состав министерств → стабильная планировка между статусами.
  const seedStr = ministries.map((m) => m.id).join("|") || "city";
  const rnd = mulberry32(hashSeed(seedStr));

  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  const cube = track(new THREE.BoxGeometry(1, 1, 1));
  const LM = (c: number) => track(new THREE.MeshLambertMaterial({ color: c }));
  const EM = (c: number, i = 1) =>
    track(
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: i,
      }),
    );
  const vox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    cx: number,
    cy: number,
    cz: number,
  ) => {
    const m = new THREE.Mesh(cube, mat);
    m.scale.set(w, h, d);
    m.position.set(cx, cy, cz);
    m.castShadow = !lowDetail;
    m.receiveShadow = !lowDetail;
    group.add(m);
    return m;
  };

  // асфальт
  const ground = new THREE.Mesh(
    track(new THREE.BoxGeometry(EXTENT + ROAD * 2 + 4, 1, EXTENT + ROAD * 2 + 4)),
    LM(0x22212a),
  );
  ground.position.y = -0.5;
  ground.receiveShadow = !lowDetail;
  group.add(ground);

  // тротуарные подушки участков
  const padMat = LM(0x3c3a44);
  const padGeo = track(new THREE.BoxGeometry(PLOT, 0.14, PLOT));
  for (let i = 0; i < NB; i++)
    for (let j = 0; j < NB; j++) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(plotCenter(i), 0.07, plotCenter(j));
      pad.receiveShadow = !lowDetail;
      group.add(pad);
    }

  // дорожная разметка
  const dashMat = track(new THREE.MeshBasicMaterial({ color: 0xd9b24a }));
  const dashGeo = track(new THREE.BoxGeometry(0.12, 0.02, 0.5));
  for (let k = 0; k < NB - 1; k++) {
    const c = roadLine(k);
    for (let p = -HALF; p < HALF; p += 1.1) {
      const d1 = new THREE.Mesh(dashGeo, dashMat);
      d1.position.set(c, 0.09, p);
      group.add(d1);
      const d2 = new THREE.Mesh(dashGeo, dashMat);
      d2.rotation.y = Math.PI / 2;
      d2.position.set(p, 0.09, c);
      group.add(d2);
    }
  }

  // светящиеся окна (InstancedMesh)
  const winGeo = track(new THREE.BoxGeometry(0.16, 0.22, 0.06));
  const winMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd98a,
      emissive: 0xffb24d,
      emissiveIntensity: palette.litWindows * 2.2,
    }),
  );
  const winInst: Array<{ x: number; y: number; z: number; ry: number }> = [];
  const addWindows = (cx: number, cz: number, h: number, w: number) => {
    const lit = palette.litWindows;
    for (let fy = 0; fy < h; fy++) {
      if (rnd() < 0.2) continue;
      for (let fx = -1; fx <= 1; fx++) {
        if (rnd() < 0.4) continue;
        if (rnd() < lit)
          winInst.push({ x: cx + fx * 0.42, y: 0.55 + fy, z: cz + w / 2 + 0.02, ry: 0 });
        if (rnd() < lit * 0.85)
          winInst.push({ x: cx + w / 2 + 0.02, y: 0.55 + fy, z: cz + fx * 0.42, ry: Math.PI / 2 });
      }
    }
  };

  const palette5 = [0x6f6a73, 0x7d7782, 0x595563, 0x6b6f7a, 0x847b86];

  // подпись-плашка (sprite с canvas-текстом, авто-ширина)
  const labelTextures: THREE.Texture[] = [];
  const makeLabel = (text: string, hex: number) => {
    const font = "700 34px Inter, sans-serif";
    const PADX = 22,
      BAR = 10,
      GAP = 14,
      H = 72;
    const meas = document.createElement("canvas").getContext("2d")!;
    meas.font = font;
    const tw = Math.ceil(meas.measureText(text).width);
    const W = PADX + BAR + GAP + tw + PADX;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d")!;
    x.font = font;
    x.fillStyle = "rgba(12,10,16,0.80)";
    const r = 16;
    x.beginPath();
    x.moveTo(r, 2);
    x.arcTo(W - 2, 2, W - 2, H - 2, r);
    x.arcTo(W - 2, H - 2, 2, H - 2, r);
    x.arcTo(2, H - 2, 2, 2, r);
    x.arcTo(2, 2, W - 2, 2, r);
    x.fill();
    x.fillStyle = "#" + hex.toString(16).padStart(6, "0");
    x.fillRect(PADX, 20, BAR, 32);
    x.fillStyle = "#f3f0ea";
    x.textAlign = "left";
    x.textBaseline = "middle";
    x.fillText(text, PADX + BAR + GAP, H / 2 + 1);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    labelTextures.push(tex);
    const mat = track(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    const sp = new THREE.Sprite(mat);
    const worldH = 1.0;
    sp.scale.set((worldH * W) / H, worldH, 1);
    return sp;
  };

  const rr = (
    x: CanvasRenderingContext2D,
    X: number,
    Y: number,
    W: number,
    H: number,
    r: number,
  ) => {
    x.beginPath();
    x.moveTo(X + r, Y);
    x.arcTo(X + W, Y, X + W, Y + H, r);
    x.arcTo(X + W, Y + H, X, Y + H, r);
    x.arcTo(X, Y + H, X, Y, r);
    x.arcTo(X, Y, X + W, Y, r);
  };
  const emblemTex = (kind: string, col: number) => {
    const S = 128;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const x = c.getContext("2d")!;
    const cx = S / 2,
      cy = S / 2;
    rr(x, 4, 4, S - 8, S - 8, 18);
    x.fillStyle = "rgba(18,16,24,0.92)";
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = "#" + col.toString(16).padStart(6, "0");
    x.stroke();
    x.lineCap = "round";
    x.lineJoin = "round";
    if (kind === "dollar") {
      x.font = "800 80px Inter,sans-serif";
      x.fillStyle = "#7fe0c0";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("$", cx, cy + 4);
    } else if (kind === "cross") {
      x.fillStyle = "#ff5a5a";
      x.fillRect(cx - 13, cy - 36, 26, 72);
      x.fillRect(cx - 36, cy - 13, 72, 26);
    } else if (kind === "school") {
      x.fillStyle = "#e8d8c0";
      x.beginPath();
      x.moveTo(cx - 42, cy - 2);
      x.lineTo(cx, cy - 24);
      x.lineTo(cx + 42, cy - 2);
      x.lineTo(cx, cy + 20);
      x.closePath();
      x.fill();
      x.fillRect(cx - 22, cy + 8, 44, 22);
    } else if (kind === "chart") {
      x.fillStyle = "#7be08f";
      [24, 46, 66].forEach((h, i) => x.fillRect(cx - 46 + i * 32, cy + 32 - h, 24, h));
    } else if (kind === "shield") {
      x.fillStyle = "#aab4cc";
      x.beginPath();
      x.moveTo(cx, cy - 42);
      x.lineTo(cx + 34, cy - 26);
      x.lineTo(cx + 30, cy + 20);
      x.lineTo(cx, cy + 44);
      x.lineTo(cx - 30, cy + 20);
      x.lineTo(cx - 34, cy - 26);
      x.closePath();
      x.fill();
    } else if (kind === "gear") {
      x.strokeStyle = "#e0b24d";
      x.lineWidth = 9;
      x.beginPath();
      x.arc(cx, cy, 24, 0, 7);
      x.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.283;
        x.beginPath();
        x.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24);
        x.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
        x.stroke();
      }
    } else if (kind === "globe") {
      x.strokeStyle = "#8fb4e8";
      x.lineWidth = 5;
      x.beginPath();
      x.arc(cx, cy, 38, 0, 7);
      x.stroke();
      x.beginPath();
      x.moveTo(cx - 38, cy);
      x.lineTo(cx + 38, cy);
      x.moveTo(cx, cy - 38);
      x.lineTo(cx, cy + 38);
      x.stroke();
      x.beginPath();
      x.ellipse(cx, cy, 17, 38, 0, 0, 7);
      x.stroke();
    } else if (kind === "leaf") {
      x.fillStyle = "#74c06f";
      x.beginPath();
      x.ellipse(cx, cy, 22, 42, 0.6, 0, 7);
      x.fill();
      x.strokeStyle = "#234a22";
      x.lineWidth = 4;
      x.beginPath();
      x.moveTo(cx - 15, cy + 28);
      x.lineTo(cx + 15, cy - 28);
      x.stroke();
    } else if (kind === "scales") {
      x.strokeStyle = "#e8d8c0";
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(cx, cy - 38);
      x.lineTo(cx, cy + 38);
      x.moveTo(cx - 42, cy - 24);
      x.lineTo(cx + 42, cy - 24);
      x.stroke();
      [-42, 42].forEach((o) => {
        x.beginPath();
        x.moveTo(cx + o, cy - 24);
        x.lineTo(cx + o - 14, cy + 8);
        x.lineTo(cx + o + 14, cy + 8);
        x.closePath();
        x.stroke();
      });
      x.beginPath();
      x.moveTo(cx - 16, cy + 38);
      x.lineTo(cx + 16, cy + 38);
      x.stroke();
    } else if (kind === "masks") {
      x.fillStyle = "#e0b24d";
      x.beginPath();
      x.arc(cx - 15, cy, 24, 0, 7);
      x.fill();
      x.fillStyle = "#d86b9a";
      x.beginPath();
      x.arc(cx + 15, cy, 24, 0, 7);
      x.fill();
    } else if (kind === "wheat") {
      x.strokeStyle = "#cdb84d";
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(cx, cy + 40);
      x.lineTo(cx, cy - 30);
      x.stroke();
      x.fillStyle = "#cdb84d";
      for (let i = 0; i < 4; i++) {
        const yy = cy - 28 + i * 14;
        x.beginPath();
        x.ellipse(cx - 11, yy, 6, 12, 0.5, 0, 7);
        x.fill();
        x.beginPath();
        x.ellipse(cx + 11, yy, 6, 12, -0.5, 0, 7);
        x.fill();
      }
    } else if (kind === "digital") {
      x.font = "800 48px JetBrains Mono,monospace";
      x.fillStyle = "#86b6ff";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("</>", cx, cy + 4);
    }
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    labelTextures.push(t);
    return t;
  };

  const topper = (
    type: TopperKind,
    cx: number,
    cz: number,
    topY: number,
    w: number,
    col: number,
  ) => {
    if (type === "dome") {
      const d = new THREE.Mesh(
        track(new THREE.SphereGeometry(w * 0.52, 18, 10, 0, 6.283, 0, 1.5708)),
        LM(col),
      );
      d.position.set(cx, topY, cz);
      d.castShadow = !lowDetail;
      group.add(d);
    } else if (type === "antenna") {
      vox(0.16, 2.6, 0.16, LM(0x9aa0aa), cx, topY + 1.3, cz);
      const t = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.32, 0.32)), EM(0xff6b6b, 1.6));
      t.position.set(cx, topY + 2.7, cz);
      group.add(t);
    } else if (type === "spire") {
      const s = new THREE.Mesh(track(new THREE.ConeGeometry(w * 0.5, 2.8, 4)), LM(col));
      s.rotation.y = 0.785;
      s.position.set(cx, topY + 1.4, cz);
      s.castShadow = !lowDetail;
      group.add(s);
    } else if (type === "flag") {
      vox(0.12, 1.8, 0.12, LM(0xdddddd), cx, topY + 0.9, cz);
      vox(0.8, 0.5, 0.06, EM(col, 0.6), cx + 0.45, topY + 1.4, cz);
    } else if (type === "turrets") {
      ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).forEach((s) =>
        vox(0.5, 0.9, 0.5, LM(col), cx + s[0] * w * 0.42, topY + 0.35, cz + s[1] * w * 0.42),
      );
    } else if (type === "crane") {
      vox(0.2, 3.2, 0.2, LM(0xd8b24d), cx - w * 0.25, topY + 1.6, cz);
      vox(2.4, 0.18, 0.18, LM(0xd8b24d), cx + 0.35, topY + 3.0, cz);
      vox(0.08, 0.8, 0.08, LM(0x888888), cx + 1.3, topY + 2.55, cz);
    } else if (type === "green") {
      vox(w, 0.22, w, LM(0x4f7a3a), cx, topY + 0.11, cz);
      for (let k = 0; k < 3; k++) {
        const tr = new THREE.Mesh(track(new THREE.ConeGeometry(0.3, 0.8, 7)), LM(0x57946a));
        tr.position.set(cx + (rnd() - 0.5) * w * 0.7, topY + 0.5, cz + (rnd() - 0.5) * w * 0.7);
        group.add(tr);
      }
    } else if (type === "silo") {
      [-1, 1].forEach((s) => {
        const cyy = topY - 1.0;
        const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 2.6, 12)), LM(0xcdb89a));
        cyl.position.set(cx + s * w * 0.58, cyy, cz);
        cyl.castShadow = !lowDetail;
        group.add(cyl);
        const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.48, 0.5, 12)), LM(0x9a8866));
        cap.position.set(cx + s * w * 0.58, cyy + 1.55, cz);
        group.add(cap);
      });
    } else if (type === "columns") {
      const ped = new THREE.Mesh(track(new THREE.ConeGeometry(w * 0.72, 0.8, 4)), LM(col));
      ped.rotation.y = 0.785;
      ped.position.set(cx, topY + 0.4, cz);
      group.add(ped);
      for (let k = -1; k <= 1; k++)
        vox(0.18, 1.2, 0.18, LM(0xe8e2d6), cx + k * w * 0.3, topY - 0.6, cz + w / 2);
    } else if (type === "clock") {
      vox(w * 0.5, 1.1, w * 0.5, LM(col), cx, topY + 0.55, cz);
      const cl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16)), EM(0xffe39a, 0.8));
      cl.rotation.x = 1.5708;
      cl.position.set(cx, topY + 0.6, cz + w * 0.25 + 0.04);
      group.add(cl);
    }
  };

  const emblemOn = (kind: string, col: number, cx: number, cz: number, y: number) => {
    const sp = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: emblemTex(kind, col),
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      ),
    );
    sp.scale.set(1.4, 1.4, 1);
    sp.position.set(cx, y, cz);
    sp.renderOrder = 5;
    group.add(sp);
  };

  const buildGeneric = (cx: number, cz: number) => {
    const col = palette5[(rnd() * palette5.length) | 0];
    const ww = PLOT - 1.1 - (rnd() < 0.4 ? 0.7 : 0);
    const h = 2 + ((rnd() * 4) | 0);
    vox(ww, h, ww, LM(col), cx, h / 2 + 0.14, cz);
    const topY = h + 0.14;
    const st = (rnd() * 5) | 0;
    if (st === 1) vox(ww * 0.6, 1.5, ww * 0.6, LM(col), cx, topY + 0.75, cz);
    else if (st === 2) vox(0.14, 1.6, 0.14, LM(0x9aa0aa), cx, topY + 0.8, cz);
    else if (st === 3) vox(0.7, 0.5, 0.7, LM(0x54515b), cx - ww * 0.18, topY + 0.25, cz - ww * 0.18);
    else if (st === 4) {
      const r = new THREE.Mesh(track(new THREE.ConeGeometry(ww * 0.72, 1.1, 4)), LM(col));
      r.rotation.y = 0.785;
      r.position.set(cx, topY + 0.55, cz);
      r.castShadow = !lowDetail;
      group.add(r);
    }
    addWindows(cx, cz, h, ww);
  };

  // выбор 12 участков под министерства (детерминированно)
  const plots: Array<[number, number]> = [];
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) plots.push([i, j]);
  for (let i = plots.length - 1; i > 0; i--) {
    const r = (rnd() * (i + 1)) | 0;
    [plots[i], plots[r]] = [plots[r], plots[i]];
  }
  const ministryPlot = new Map<string, string>(); // "i:j" → ministryId
  ministries.slice(0, Math.min(ministries.length, plots.length)).forEach((m, k) => {
    const [i, j] = plots[k];
    ministryPlot.set(i + ":" + j, m.id);
  });
  const byId = new Map(ministries.map((m) => [m.id, m]));

  const pickables: Array<{ mesh: THREE.Mesh; ministryId: string }> = [];

  // ---- ПОЖАРЫ: город горит при плохих делах ----
  const buildingTops: Array<{ x: number; z: number; y: number }> = [];
  const ministryFires: Array<{ x: number; z: number; y: number; level: number }> =
    [];
  interface Ember {
    sprite: THREE.Sprite;
    baseY: number;
    speed: number;
    ph: number;
  }
  interface FireFx {
    tongues: THREE.Mesh[];
    glow: THREE.Sprite;
    embers: Ember[];
    s: number;
  }
  const fires: FireFx[] = [];
  let fireLightBudget = lowDetail ? 0 : 6;
  const tongueGeo = track(new THREE.ConeGeometry(0.42, 1.7, 8));
  // языки пламени: смещение x/z, множитель высоты, цвет (наружу оранжевый → внутрь жёлтый)
  const tongueDefs: Array<[number, number, number, number]> = [
    [0, 0, 1.2, 0xff5410],
    [-0.3, 0.18, 0.85, 0xff8a1a],
    [0.28, -0.16, 0.7, 0xffcf3a],
  ];
  // Мягкая радиальная текстура (белый центр → прозрачный край). Без неё спрайт
  // рисуется сплошным квадратом — что и давало «янтарный куб» вокруг пожара.
  const softGlowTex = (() => {
    const S = 64;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    track(tex);
    return tex;
  })();

  function makeFire(x: number, y: number, z: number, level: number) {
    const s = 0.7 + level * 1.25;
    const grp = new THREE.Group();
    const tongues: THREE.Mesh[] = [];
    for (const [ox, oz, hs, col] of tongueDefs) {
      const t = new THREE.Mesh(
        tongueGeo,
        track(
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 3.2,
            transparent: true,
            opacity: 0.95,
          }),
        ),
      );
      t.position.set(ox * s, 0.85 * s * hs, oz * s);
      t.scale.set(s * 0.9, s * hs, s * 0.9);
      t.userData = { ph: rnd() * 6, hs };
      grp.add(t);
      tongues.push(t);
    }
    const glow = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: softGlowTex,
          color: 0xff8a2a,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ) as THREE.SpriteMaterial,
    );
    glow.scale.set(4.2 * s, 4.2 * s, 1);
    glow.position.y = 1.0 * s;
    grp.add(glow);
    // летящие вверх искры
    const embers: Ember[] = [];
    if (!lowDetail && !reducedMotion) {
      for (let e = 0; e < 4; e++) {
        const sp = new THREE.Sprite(
          track(
            new THREE.SpriteMaterial({
              map: softGlowTex,
              color: 0xffb04a,
              transparent: true,
              opacity: 0.9,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ) as THREE.SpriteMaterial,
        );
        sp.scale.set(0.16, 0.16, 1);
        const by = 1.1 * s;
        sp.position.set((rnd() - 0.5) * s, by, (rnd() - 0.5) * s);
        grp.add(sp);
        embers.push({ sprite: sp, baseY: by, speed: 1.4 + rnd() * 1.6, ph: rnd() });
      }
    }
    if (fireLightBudget > 0) {
      fireLightBudget--;
      const light = new THREE.PointLight(0xff5a1a, 3 + level * 2.6, 12, 1.6);
      light.position.set(0, 1.2 * s, 0);
      grp.add(light);
    }
    grp.position.set(x, y, z);
    group.add(grp);
    fires.push({ tongues, glow, embers, s });
  }

  for (let i = 0; i < NB; i++)
    for (let j = 0; j < NB; j++) {
      const cx = plotCenter(i),
        cz = plotCenter(j),
        key = i + ":" + j;
      const minId = ministryPlot.get(key);
      if (!minId && rnd() < 0.05) continue;
      if (minId) {
        const m = byId.get(minId)!;
        const vis = ministryVisual(minId);
        const w = PLOT - 1.0;
        const tall = vis.topper === "silo" || vis.topper === "green";
        const h = tall ? 4 + ((rnd() * 2) | 0) : 7 + ((rnd() * 3) | 0);
        const box = vox(w, h, w, LM(vis.color), cx, h / 2 + 0.14, cz);
        box.userData.ministryId = minId;
        pickables.push({ mesh: box, ministryId: minId });
        // подсветка по состоянию: репутация ярче, проблемы тревожнее
        const rep = Math.max(0, Math.min(100, m.reputation)) / 100;
        const bandColor = m.problemsCount >= 3 ? 0xe0556b : vis.color;
        vox(w + 0.06, 0.4, w + 0.06, EM(bandColor, 0.4 + rep), cx, h - 0.3 + 0.14, cz);
        topper(vis.topper, cx, cz, h + 0.14, w, vis.color);
        emblemOn(vis.emblem, vis.color, cx, cz, h + 1.3);
        const lab = makeLabel(m.name, vis.color);
        lab.position.set(cx, h + 2.9, cz);
        group.add(lab);
        addWindows(cx, cz, h - 1, w);
        buildingTops.push({ x: cx, z: cz, y: h });
        // провал министра (низкая репутация / много проблем) → его здание горит
        const fl = ministryFireLevel(m);
        if (fl > 0.35) ministryFires.push({ x: cx, z: cz, y: h, level: fl });
      } else {
        buildGeneric(cx, cz);
        buildingTops.push({ x: cx, z: cz, y: 3.2 });
      }
    }

  // пожары: сначала по-министерски, затем общие по стране (palette.fires)
  ministryFires.forEach((f) => makeFire(f.x, f.y, f.z, f.level));
  const generalFires = lowDetail
    ? Math.round(palette.fires * perf)
    : palette.fires;
  for (let k = 0; k < generalFires && buildingTops.length > 0; k++) {
    const t = buildingTops[(rnd() * buildingTops.length) | 0];
    makeFire(t.x, t.y, t.z, 0.7 + rnd() * 0.5);
  }

  // instanced окна
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, Math.max(1, winInst.length));
  const dum = new THREE.Object3D();
  winInst.forEach((wn, k) => {
    dum.position.set(wn.x, wn.y, wn.z);
    dum.rotation.set(0, wn.ry, 0);
    dum.updateMatrix();
    winMesh.setMatrixAt(k, dum.matrix);
  });
  winMesh.count = winInst.length;
  group.add(winMesh);

  // жители (InstancedMesh)
  const NPED = scaleCount(90, perf, palette.density, 6);
  const bodyGeo = track(new THREE.BoxGeometry(0.22, 0.42, 0.22));
  const headGeo = track(new THREE.BoxGeometry(0.22, 0.2, 0.22));
  const bodyMesh = new THREE.InstancedMesh(bodyGeo, track(new THREE.MeshLambertMaterial()), NPED);
  const headMesh = new THREE.InstancedMesh(
    headGeo,
    track(new THREE.MeshLambertMaterial({ color: 0xe8d8c0 })),
    NPED,
  );
  bodyMesh.castShadow = !lowDetail;
  const pedC = [0xd86b5a, 0x4f7bd8, 0xe0b24d, 0x57b894, 0xb06bd8, 0xcccccc];
  const peds: Mover[] = [];
  for (let k = 0; k < NPED; k++) {
    const axis: 0 | 1 = rnd() < 0.5 ? 0 : 1;
    const lane = roadLine((rnd() * (NB - 1)) | 0) + (rnd() < 0.5 ? -1.0 : 1.0);
    peds.push({
      axis,
      lane,
      pos: (rnd() - 0.5) * EXTENT,
      speed: 0.5 + rnd() * 0.9,
      dir: rnd() < 0.5 ? 1 : -1,
    });
    bodyMesh.setColorAt(k, new THREE.Color(pedC[(rnd() * pedC.length) | 0]));
  }
  group.add(bodyMesh);
  group.add(headMesh);
  const pedPos: Array<{ x: number; z: number }> = new Array(NPED);

  // спич-баблы (реплики по настроению)
  const phrases = MOOD_PHRASES[mood];
  const bubbleTextures: THREE.Texture[] = [];
  const bubbleTex = (text: string) => {
    const font = "600 26px Inter, sans-serif";
    const meas = document.createElement("canvas").getContext("2d")!;
    meas.font = font;
    const tw = Math.ceil(meas.measureText(text).width);
    const W = tw + 40,
      BH = 46,
      H = BH + 14;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d")!;
    x.font = font;
    x.fillStyle = "rgba(245,240,234,0.97)";
    const r = 14;
    x.beginPath();
    x.moveTo(r, 2);
    x.arcTo(W - 2, 2, W - 2, BH, r);
    x.arcTo(W - 2, BH, 2, BH, r);
    x.arcTo(2, BH, 2, 2, r);
    x.arcTo(2, 2, W - 2, 2, r);
    x.fill();
    x.beginPath();
    x.moveTo(W / 2 - 8, BH - 1);
    x.lineTo(W / 2 + 8, BH - 1);
    x.lineTo(W / 2, H - 2);
    x.closePath();
    x.fill();
    x.fillStyle = "#1a1620";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, W / 2, BH / 2 + 1);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.userData = { W, H };
    bubbleTextures.push(tex);
    return tex;
  };
  const NTALK = scaleCount(14, perf, palette.density, 2);
  const talkers: Talker[] = [];
  for (let n = 0; n < NTALK; n++) {
    const idx = (rnd() * NPED) | 0;
    const phrase = (rnd() * phrases.length) | 0;
    const tex = bubbleTex(phrases[phrase]);
    const sp = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })),
    );
    sp.center.set(0.5, 0);
    const wH = 0.62;
    const ud = tex.userData as { W: number; H: number };
    sp.scale.set((wH * ud.W) / ud.H, wH, 1);
    group.add(sp);
    talkers.push({ sprite: sp, idx, phrase, next: 0.5 + rnd() * 3 });
  }

  // машины (корпус + кабина + колёса)
  const carBodyGeo = track(new THREE.BoxGeometry(0.86, 0.34, 1.7));
  const cabGeo = track(new THREE.BoxGeometry(0.78, 0.32, 0.86));
  const cabMat = LM(0x20242c);
  const headGeoCar = track(new THREE.BoxGeometry(0.7, 0.1, 0.06));
  const headMat = EM(0xfff2cc, 1.4);
  const wGeo = track(new THREE.BoxGeometry(0.2, 0.26, 0.32));
  const wMat = LM(0x111114);
  const makeCar = (col: number) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(carBodyGeo, LM(col));
    body.position.y = 0.34;
    body.castShadow = !lowDetail;
    g.add(body);
    const cab = new THREE.Mesh(cabGeo, cabMat);
    cab.position.set(0, 0.62, -0.06);
    g.add(cab);
    const head = new THREE.Mesh(headGeoCar, headMat);
    head.position.set(0, 0.34, 0.86);
    g.add(head);
    ([[-0.46, 0.16, 0.55], [0.46, 0.16, 0.55], [-0.46, 0.16, -0.55], [0.46, 0.16, -0.55]] as const).forEach(
      (p) => {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(p[0], p[1], p[2]);
        g.add(w);
      },
    );
    return g;
  };
  const carCols = [0xdedede, 0x2a2f38, 0xd8b24d, 0x8a3b32, 0x4f7bd8, 0x57946a];
  const NCAR = scaleCount(18, perf, palette.density, 3);
  const cars: Array<Mover & { g: THREE.Group }> = [];
  for (let k = 0; k < NCAR; k++) {
    const axis: 0 | 1 = rnd() < 0.5 ? 0 : 1;
    const lane = roadLine((rnd() * (NB - 1)) | 0) + (rnd() < 0.5 ? -0.55 : 0.55);
    const g = makeCar(carCols[(rnd() * carCols.length) | 0]);
    const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
    g.rotation.y =
      axis === 0
        ? dir > 0
          ? Math.PI / 2
          : -Math.PI / 2
        : dir > 0
          ? 0
          : Math.PI;
    group.add(g);
    cars.push({ g, axis, lane, pos: (rnd() - 0.5) * EXTENT, speed: 2.4 + rnd() * 2.4, dir });
  }

  // смог
  const smokeGroups: THREE.Group[] = [];
  if (!lowDetail) {
    const smokeGeo = track(new THREE.BoxGeometry(0.9, 0.9, 0.9));
    for (let k = 0; k < palette.smokeStacks; k++) {
      const grp = new THREE.Group();
      const sx = plotCenter((rnd() * NB) | 0),
        sz = plotCenter((rnd() * NB) | 0);
      for (let p = 0; p < 6; p++) {
        const pf = new THREE.Mesh(
          smokeGeo,
          track(
            new THREE.MeshBasicMaterial({
              color: 0x9a8f86,
              transparent: true,
              opacity: 0.16,
              depthWrite: false,
            }),
          ),
        );
        pf.position.set(sx + (rnd() - 0.5), 7 + p * 1.2, sz + (rnd() - 0.5));
        pf.userData = { b: 7 + p * 1.2, ph: rnd() * 6 };
        grp.add(pf);
      }
      group.add(grp);
      smokeGroups.push(grp);
    }
  }

  // ---- анимация ----
  const dummy = new THREE.Object3D();
  const setI = (mesh: THREE.InstancedMesh, k: number, x: number, y: number, z: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
  };
  const adv = (p: Mover, dt: number) => {
    p.pos += p.dir * p.speed * dt;
    if (p.pos > HALF) p.pos = -HALF;
    if (p.pos < -HALF) p.pos = HALF;
    return p.axis === 0 ? { x: p.pos, z: p.lane } : { x: p.lane, z: p.pos };
  };

  const tick = (now: number, dt: number) => {
    for (let k = 0; k < NPED; k++) {
      const p = peds[k];
      const c = adv(p, dt);
      const bob = Math.abs(Math.sin(now * 0.006 * p.speed + k)) * 0.05;
      pedPos[k] = c;
      setI(bodyMesh, k, c.x, 0.33 + bob, c.z);
      setI(headMesh, k, c.x, 0.62 + bob, c.z);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    for (const tk of talkers) {
      const c = pedPos[tk.idx];
      if (c) tk.sprite.position.set(c.x, 0.95, c.z);
      tk.next -= dt;
      if (tk.next <= 0) {
        tk.phrase = (tk.phrase + 1 + ((rnd() * phrases.length) | 0)) % phrases.length;
        const tex = bubbleTex(phrases[tk.phrase]);
        const old = tk.sprite.material.map;
        tk.sprite.material.map = tex;
        if (old) old.dispose();
        const ud = tex.userData as { W: number; H: number };
        tk.sprite.scale.set((0.62 * ud.W) / ud.H, 0.62, 1);
        tk.next = 2.5 + rnd() * 3.5;
      }
    }
    for (const car of cars) {
      const c = adv(car, dt);
      car.g.position.set(c.x, 0, c.z);
    }
    smokeGroups.forEach((g) =>
      g.children.forEach((pf) => {
        const ud = pf.userData as { b: number; ph: number };
        pf.position.y = ud.b + Math.sin(now * 0.0009 + ud.ph) * 0.6;
      }),
    );
    winMat.emissiveIntensity =
      palette.litWindows * 2.2 + Math.sin(now * 0.004) * 0.15;
    // мерцание пламени + летящие искры
    if (!reducedMotion) {
      for (const f of fires) {
        for (const t of f.tongues) {
          const ud = t.userData as { ph: number; hs: number };
          const flick =
            0.85 +
            Math.sin(now * 0.022 + ud.ph) * 0.22 +
            Math.sin(now * 0.055 + ud.ph * 2) * 0.12;
          t.scale.set(f.s * 0.9, f.s * ud.hs * flick, f.s * 0.9);
          (t.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.6 + flick;
        }
        (f.glow.material as THREE.SpriteMaterial).opacity =
          0.45 + Math.sin(now * 0.02 + f.s) * 0.15;
        for (const em of f.embers) {
          const life = (now * 0.001 * em.speed + em.ph) % 1;
          em.sprite.position.y = em.baseY + life * 2.4;
          (em.sprite.material as THREE.SpriteMaterial).opacity = 0.9 * (1 - life);
        }
      }
      // Город «трясёт» при кризисе/коллапсе — нарастающая тревожная дрожь.
      if (crisisShake > 0) {
        group.position.x = Math.sin(now * 0.03) * crisisShake;
        group.position.z = Math.cos(now * 0.041) * crisisShake;
      }
    }
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
    [...labelTextures, ...bubbleTextures].forEach((t) => t.dispose());
    winMesh.dispose();
    bodyMesh.dispose();
    headMesh.dispose();
  };

  return { group, pickables, tick, dispose };
}
