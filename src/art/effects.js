/**
 * 特效 2D（Canvas）：撞击火花 / 烟尘 / 爆炸闪光 / 金币闪光 / 通关彩带 /
 * 血液喷溅（血条+血滴+血雾+血点）/ 血渍贴花 / 肢解血块。
 * 纯数组粒子池，超出寿命回收复用；绘制分两层：
 *   drawUnder — 地面血渍（贴在地形之上、角色之下）
 *   drawOver  — 飞行粒子 / 血块 / 爆炸冲击环
 */
const MAX = 220;
const MAX_SPLATS = 64;
const MAX_GIBS = 40;

const BLOOD_SHADES = ["#c0182b", "#a3121a", "#d92b3a", "#8a0e15", "#e03a48"];

export class Effects {
  constructor() {
    this.pool = [];
    this.live = [];
    for (let i = 0; i < MAX; i++) {
      this.pool.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: "#fff", stretch: null, rot: 0, baseOpacity: 1, z: 0 });
    }
    this.splats = [];
    this.splatIdx = 0;
    for (let i = 0; i < MAX_SPLATS; i++) {
      this.splats.push({ x: 0, y: 0, rx: 0, ry: 0, rot: 0, opacity: 0, on: false });
    }
    this.gibs = [];
    this.gibIdx = 0;
    for (let i = 0; i < MAX_GIBS; i++) {
      this.gibs.push({ x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, life: 0, max: 1, sx: 1, sy: 1, color: "#b01828", on: false, rest: false });
    }
    this.ringT = 0;
    this.ringX = 0;
    this.ringY = 0;
  }

  _spawn(x, y, color, vx, vy, life, size) {
    const p = this.pool.pop();
    if (!p) return null;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.max = life;
    p.size = size || 1;
    p.color = color;
    p.stretch = null;
    p.rot = 0;
    p.baseOpacity = 1;
    this.live.push(p);
    return p;
  }

  burst(x, y, color, n, power) {
    const c = "#" + (color | 0).toString(16).padStart(6, "0");
    const p = power || 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (2 + Math.random() * 6) * p;
      this._spawn(x, y, c, Math.cos(a) * sp, Math.sin(a) * sp, 0.4 + Math.random() * 0.4, 0.6 + Math.random() * 0.9);
    }
  }

  dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      this._spawn(x + (Math.random() - 0.5), y, "#d8d2c4", (Math.random() - 0.5) * 2.4, 1 + Math.random() * 2.2, 0.5 + Math.random() * 0.5, 1.4 + Math.random());
    }
  }

  coinSpark(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this._spawn(x, y, "#ffe08a", Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0.35, 0.7);
    }
  }

  explosion(x, y) {
    this.burst(x, y, 0xff8a3d, 26, 2.2);
    this.burst(x, y, 0xffe08a, 16, 3);
    this.dust(x, y, 10);
    this.ringX = x; this.ringY = y;
    this.ringT = 0.4;
  }

  confetti(x, y) {
    const colors = ["#ff5c8a", "#ffc53d", "#35e0c8", "#4fd3ff", "#b388ff"];
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const p = this._spawn(x + (Math.random() - 0.5) * 3, y + Math.random() * 2, colors[i % colors.length], Math.cos(a) * 4, Math.abs(Math.sin(a)) * 7 + 2, 1.4 + Math.random() * 0.8, 1.1);
      if (p) { p.stretch = [0.5, 1.4]; p.rot = Math.random() * Math.PI; }
    }
  }

  /** 血浆喷溅：血条 + 主血滴 + 血雾 + 细血点 */
  blood(x, y, amount, dirx, diry) {
    const power = Math.max(0.25, Math.min(2.2, amount / 14));
    const hasDir = dirx !== undefined && diry !== undefined;
    const baseA = hasDir ? Math.atan2(diry, dirx) : Math.PI / 2;

    // 1) 血条（高压血柱）
    const bars = Math.round(2 + power * 5);
    for (let i = 0; i < bars; i++) {
      const a = baseA + (Math.random() - 0.5) * 0.5;
      const sp = (7 + Math.random() * 10) * power;
      const p = this._spawn(x, y, BLOOD_SHADES[i % BLOOD_SHADES.length], Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + Math.random() * 0.3, 0.5 + Math.random() * 0.7);
      if (p) {
        p.stretch = [0.5 + power * 0.8, 0.16 + Math.random() * 0.14];
        p.rot = a;
      }
    }

    // 2) 主血滴（大中小三档）
    const n = Math.max(3, Math.min(46, Math.round(amount)));
    for (let i = 0; i < n; i++) {
      const a = baseA + (Math.random() - 0.5) * (hasDir ? 1.9 : Math.PI * 2);
      const sp = (2 + Math.random() * 9) * power;
      const tier = Math.random();
      const size = tier < 0.3 ? 0.85 + Math.random() * 0.6 : tier < 0.7 ? 0.5 + Math.random() * 0.3 : 0.28 + Math.random() * 0.2;
      this._spawn(x, y, BLOOD_SHADES[i % BLOOD_SHADES.length], Math.cos(a) * sp, Math.sin(a) * sp + Math.random() * 3, 0.45 + Math.random() * 0.55, size);
    }

    // 3) 血雾（大而半透明）
    const mist = Math.round(2 + power * 4);
    for (let i = 0; i < mist; i++) {
      const a = baseA + (Math.random() - 0.5) * 2.2;
      const sp = (1 + Math.random() * 4) * power;
      const p = this._spawn(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3, "#9e1220", Math.cos(a) * sp, Math.sin(a) * sp + 1.5, 0.28 + Math.random() * 0.25, 1.6 + Math.random() * 1.6);
      if (p) p.baseOpacity = 0.34;
    }

    // 4) 细血点
    const fine = Math.round(4 + power * 8);
    for (let i = 0; i < fine; i++) {
      const a = baseA + (Math.random() - 0.5) * (hasDir ? 2.4 : Math.PI * 2);
      const sp = (5 + Math.random() * 12) * power;
      this._spawn(x, y, BLOOD_SHADES[(i + 2) % BLOOD_SHADES.length], Math.cos(a) * sp, Math.sin(a) * sp + 2, 0.5 + Math.random() * 0.6, 0.14 + Math.random() * 0.12);
    }
  }

  /** 肢解血块：暗红方块带旋转飞出，落地停留并留血渍 */
  gib(x, y, n, dirx, diry) {
    const hasDir = dirx !== undefined && diry !== undefined;
    const baseA = hasDir ? Math.atan2(diry, dirx) : -Math.PI / 2;
    for (let i = 0; i < n; i++) {
      const g = this.gibs[this.gibIdx % MAX_GIBS];
      this.gibIdx++;
      const a = baseA + (Math.random() - 0.5) * 1.6;
      const sp = 3 + Math.random() * 8;
      g.x = x + (Math.random() - 0.5) * 0.5;
      g.y = y + (Math.random() - 0.5) * 0.5;
      g.vx = Math.cos(a) * sp;
      g.vy = Math.sin(a) * sp + 3 + Math.random() * 3;
      g.rot = Math.random() * Math.PI * 2;
      g.vr = (Math.random() - 0.5) * 18;
      g.life = 2.2 + Math.random() * 1.4;
      g.max = g.life;
      g.rest = false;
      g.on = true;
      const s = 0.5 + Math.random() * 0.9;
      g.sx = s;
      g.sy = s * (0.6 + Math.random() * 0.6);
      g.color = Math.random() < 0.75 ? "#b01828" : "#8a0e15";
    }
  }

  /** 地面血渍贴花（常驻到回合结束，循环复用池位） */
  splat(x, y) {
    const m = this.splats[this.splatIdx % MAX_SPLATS];
    this.splatIdx++;
    m.on = true;
    m.x = x + (Math.random() - 0.5) * 0.6;
    m.y = Math.max(0.08, y + (Math.random() - 0.5) * 0.4);
    m.rot = Math.random() * Math.PI;
    m.rx = 0.5 + Math.random() * 0.9;
    m.ry = 0.32 + Math.random() * 0.4;
    m.opacity = 0.55 + Math.random() * 0.3;
  }

  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.live.splice(i, 1);
        this.pool.push(p);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const g of this.gibs) {
      if (!g.on) continue;
      g.life -= dt;
      if (g.life <= 0) { g.on = false; continue; }
      if (!g.rest) {
        g.vy -= 22 * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.rot += g.vr * dt;
        if (g.y <= 0.14) {
          g.rest = true;
          g.y = 0.14;
          g.vx = 0; g.vy = 0; g.vr = 0;
          g.life = Math.min(g.life, 1.6);
          g.rot = 0;
          g.sx = 0.7; g.sy = 0.4;
          this.splat(g.x, 0.12);
        }
      } else {
        g.life -= dt * 0.8;
      }
    }
    if (this.ringT > 0) this.ringT -= dt;
  }

  /** 底层：血渍贴花（画在角色之下） */
  drawUnder(ctx, cam) {
    const X = (x) => cam.ox + x * cam.scale;
    const Y = (y) => cam.oy - y * cam.scale;
    const L = (m) => m * cam.scale;
    for (const m of this.splats) {
      if (!m.on || m.opacity <= 0) continue;
      ctx.save();
      ctx.globalAlpha = m.opacity;
      ctx.translate(X(m.x), Y(m.y));
      ctx.rotate(m.rot);
      ctx.fillStyle = "#a3121a";
      ctx.beginPath();
      ctx.ellipse(0, 0, L(m.rx), L(m.ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(L(m.rx * 0.5), L(m.ry * 0.4), L(m.rx * 0.4), L(m.ry * 0.35), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 顶层：粒子 / 血块 / 冲击环（画在角色之上） */
  drawOver(ctx, cam) {
    const X = (x) => cam.ox + x * cam.scale;
    const Y = (y) => cam.oy - y * cam.scale;
    const L = (m) => m * cam.scale;

    // 血块（角色之下、地面之上视觉更合理，但为醒目画在顶层底部）
    for (const g of this.gibs) {
      if (!g.on) continue;
      ctx.save();
      ctx.globalAlpha = g.rest ? Math.max(0, g.life / 1.6) * 0.9 : 1;
      ctx.translate(X(g.x), Y(g.y));
      ctx.rotate(g.rest ? 0 : g.rot);
      ctx.fillStyle = g.color;
      ctx.beginPath();
      this._roundRect(ctx, -L(g.sx * 0.13), -L(g.sy * 0.13), L(g.sx * 0.26), L(g.sy * 0.26), L(0.05));
      ctx.fill();
      ctx.restore();
    }

    // 粒子
    for (const p of this.live) {
      const k = p.life / p.max;
      ctx.globalAlpha = k * p.baseOpacity;
      if (p.stretch) {
        const s = 0.5 + k * 0.5;
        ctx.save();
        ctx.translate(X(p.x), Y(p.y));
        // 世界角度转屏幕角度（y 翻转）
        ctx.rotate(-p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, L(0.09 * p.stretch[0] * s), L(0.09 * p.stretch[1] * s), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(X(p.x), Y(p.y), L(0.09 * p.size * (0.5 + k * 0.5)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 爆炸冲击环
    if (this.ringT > 0) {
      const k = Math.max(0, this.ringT / 0.4);
      ctx.globalAlpha = k * 0.9;
      ctx.strokeStyle = "#ffc53d";
      ctx.lineWidth = L(0.22 * k + 0.04);
      ctx.beginPath();
      ctx.arc(X(this.ringX), Y(this.ringY), L(0.6 + (1 - k) * 3.6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  clear() {
    for (let i = this.live.length - 1; i >= 0; i--) this.pool.push(this.live[i]);
    this.live.length = 0;
    for (const s of this.splats) { s.on = false; s.opacity = 0; }
    this.splatIdx = 0;
    for (const g of this.gibs) { g.on = false; }
    this.gibIdx = 0;
    this.ringT = 0;
  }
}
