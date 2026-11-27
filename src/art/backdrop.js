import { GAME_CONFIG } from "../../config/game.config.js";
import { Ragdoll, POSE_SHAPES } from "../game/physics.js";
import { RagdollView } from "./ragdoll.js";

/**
 * 主菜单背景（Canvas 2D，idle：菜单/地图/商店时绘制）。
 * keyart 后院小世界：蓝天流云 / 绿顶白屋 / 远山 / 红土地面 / 道具，
 * 外加一个不停挥手、周期性表演"蓄力→吓惨"表情的大火柴人。
 */

const W0 = GAME_CONFIG.worlds[0]; // 菜单固定用后院主题（晴天）
const DARK = "#3a2620";

function rgb(n) {
  return "#" + (n | 0).toString(16).padStart(6, "0");
}

export class MenuBackdrop {
  constructor() {
    this.time = 0;
    this.clouds = [];
    for (const [cx, cy, spd, sc] of [[8, 14, 0.55, 1], [22, 17, 0.35, 1.35], [33, 11, 0.7, 0.8], [42, 15, 0.45, 1.1]]) {
      this.clouds.push({ x: cx, y: cy, spd, sc });
    }

    this._buildHero();

    this._perfT = 3.5;
    this._popAt = -1;
    this._chargeFrom = -1;
  }

  // ---------------- 主角（大号挥手火柴人） ----------------

  _buildHero() {
    const M = GAME_CONFIG.menu;
    this.hero = new Ragdoll("classic", M.heroScale);
    this.heroX = M.heroX;
    this.hero.sdt = 1 / 60;
    this.heroView = new RagdollView({ body: 0xf5f2ea, line: 0x1c1e24 });
    this.heroView.setMood("idle", 0);
  }

  /** 手动关键帧动画：挥手 + 呼吸 + 周期性"咬牙蓄力 → 吓惨拉伸" */
  _driveHero(dt) {
    const t = this.time;
    const S = this.hero.scale;
    const wave = 0.5 + 0.5 * Math.sin(t * 2.6);
    const breathe = Math.sin(t * 1.8) * 0.05 * S;

    this._perfT -= dt;
    if (this._perfT <= 0 && this.heroView.mood === "idle") {
      this._perfT = 9;
      this._chargeFrom = t;
      this.heroView.setMood("charge", 1.1);
      this._popAt = t + 1.1;
    }
    if (this._popAt > 0 && t >= this._popAt) {
      this._popAt = -1;
      this.heroView.setMood("scared", 2.4);
      this.heroView.pop(1.25);
    }
    const charge = this.heroView.mood === "charge" && this._chargeFrom >= 0
      ? Math.min(1, (t - this._chargeFrom) / 1.1)
      : 0;
    this.heroView.setCharge(charge);

    const base = POSE_SHAPES.classic;
    for (let i = 0; i < this.hero.particles.length; i++) {
      const b = base[i];
      const p = this.hero.particles[i];
      let x = this.heroX + b[0] * S;
      let y = b[1] * S + breathe;
      if (i === 5) y += wave * 0.16 * S;
      if (i === 6) { x += wave * 0.5 * S; y += (0.52 + wave * 0.14) * S; }
      if (i === 0) y += Math.sin(t * 1.8 + 0.6) * 0.035 * S;
      p.px = p.x;
      p.py = p.y;
      p.x = x;
      p.y = y;
    }
    this.heroView.update(this.hero, dt);
  }

  // ---------------- 帧更新 ----------------

  update(dt) {
    this.time += dt;
    for (const c of this.clouds) {
      c.x -= dt * c.spd;
      if (c.x < -14) c.x += 60;
    }
    this._driveHero(dt);
  }

  // ---------------- 绘制 ----------------

  draw(ctx, cam, vw, vh) {
    const X = (x) => cam.ox + x * cam.scale;
    const Y = (y) => cam.oy - y * cam.scale;
    const L = (m) => m * cam.scale;
    const camX = cam.wx;

    // 天空
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, rgb(W0.skyTop));
    g.addColorStop(1, rgb(W0.skyBottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    // 太阳
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = rgb(W0.accent);
    ctx.beginPath();
    ctx.arc(X(30 - camX * 0.1), Y(17), L(3.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 流云
    ctx.fillStyle = "rgba(255,255,255,0.93)";
    for (const c of this.clouds) {
      const s = L(c.sc * 1.4);
      const cx = X(c.x - camX * 0.1), cy = Y(c.y);
      ctx.beginPath();
      ctx.arc(cx, cy, s, 0, Math.PI * 2);
      ctx.arc(cx - s * 1.2, cy - s * 0.2, s * 0.7, 0, Math.PI * 2);
      ctx.arc(cx + s * 1.15, cy - s * 0.25, s * 0.68, 0, Math.PI * 2);
      ctx.arc(cx + s * 0.15, cy - s * 0.45, s * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 远山两层（视差）
    this._hills(ctx, X, Y, L, camX * 0.75, rgb(W0.hillFar), 6.2, 4.5, -2.4, 13);
    this._hills(ctx, X, Y, L, camX * 0.5, rgb(W0.hill), 5.6, 3.4, -1.6, 10.5);

    // 房屋（远景装饰）
    this._house(ctx, X, Y, L, 6.5);

    // 地面
    ctx.fillStyle = rgb(W0.ground);
    ctx.fillRect(0, Y(0), vw, vh - Y(0));
    ctx.fillStyle = rgb(W0.groundTop);
    ctx.fillRect(0, Y(0), vw, L(0.32));
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.05);
    ctx.beginPath();
    ctx.moveTo(0, Y(0));
    ctx.lineTo(vw, Y(0));
    ctx.stroke();

    // 灌木
    for (const bx of [5.5, 20.5, 27.5, 31, 36]) {
      ctx.beginPath();
      ctx.ellipse(X(bx), Y(0.34), L(0.72), L(0.42), 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = "#5cb452";
      ctx.fill();
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.03);
      ctx.stroke();
    }
    // 小树
    for (const [tx, ts] of [[3.6, 1], [29.5, 1.25], [38.5, 0.9]]) {
      ctx.fillStyle = "#7a5230";
      ctx.fillRect(X(tx - 0.13), Y(1.2 * ts), L(0.26), L(1.2 * ts));
      ctx.beginPath();
      ctx.arc(X(tx), Y(1.8 * ts), L(0.9 * ts), 0, Math.PI * 2);
      ctx.fillStyle = "#4e9e46";
      ctx.fill();
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.035);
      ctx.stroke();
    }

    // 弹簧跳板（左）
    ctx.save();
    ctx.translate(X(8.6), Y(1.5));
    ctx.rotate(0.32);
    ctx.fillStyle = "#565e69";
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.035);
    this._roundRect(ctx, -L(0.75), -L(0.11), L(1.5), L(0.22), L(0.08));
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#3a3f47";
    ctx.fillRect(X(7.95 - 0.1), Y(1.5), L(0.2), L(0.75));
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = rgb(W0.accent);
      this._roundRect(ctx, X(8.35 - 0.25), Y(0.45 + i * 0.3 + 0.06), L(0.5), L(0.12), L(0.05));
      ctx.fill();
    }

    // TNT 箱子两箱
    for (const [tx, ty] of [[12.2, 0.45], [13.4, 0.45]]) {
      ctx.fillStyle = "#b03a2e";
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.04);
      this._roundRect(ctx, X(tx - 0.35), Y(ty + 0.35), L(0.7), L(0.7), L(0.06));
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#2a0d10";
      ctx.fillRect(X(tx - 0.37), Y(ty + 0.13), L(0.74), L(0.16));
      ctx.strokeStyle = "#c9a15a";
      ctx.lineWidth = L(0.06);
      ctx.beginPath();
      ctx.moveTo(X(tx), Y(ty + 0.35));
      ctx.quadraticCurveTo(X(tx + 0.1), Y(ty + 0.55), X(tx + 0.02), Y(ty + 0.62));
      ctx.stroke();
    }

    // 金币堆（右）：三枚旋转金币
    for (let i = 0; i < 3; i++) {
      const ph = Math.sin(this.time * 2.2 + i * 1.7) * 0.8;
      const cx = X(25.2 + i * 0.75), cy = Y(1.1 + (i % 2) * 0.55);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1 - Math.abs(ph) * 0.3, 1);
      ctx.beginPath();
      ctx.arc(0, 0, L(0.3), 0, Math.PI * 2);
      ctx.fillStyle = "#f2b632";
      ctx.fill();
      ctx.strokeStyle = "#b07f1a";
      ctx.lineWidth = L(0.045);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, L(0.18), 0, Math.PI * 2);
      ctx.fillStyle = "#ffe08a";
      ctx.fill();
      ctx.restore();
    }

    // 主角
    this.heroView.draw(ctx, cam);
  }

  _house(ctx, X, Y, L, wx) {
    const x = X(wx), y = Y(-1.6);
    const hw = L(4.2), hh = L(2.4);
    ctx.fillStyle = "#f4f1e8";
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.05);
    ctx.fillRect(x - hw / 2, y - hh, hw, hh);
    ctx.strokeRect(x - hw / 2, y - hh, hw, hh);
    // 屋顶
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.64, y - hh);
    ctx.lineTo(x, y - hh - L(1.7));
    ctx.lineTo(x + hw * 0.64, y - hh);
    ctx.closePath();
    ctx.fillStyle = "#4fae6e";
    ctx.fill();
    ctx.stroke();
    // 门 + 窗
    ctx.fillStyle = "#e0603c";
    ctx.fillRect(x - L(0.5), y - L(1.35), L(1.0), L(1.35));
    ctx.strokeRect(x - L(0.5), y - L(1.35), L(1.0), L(1.35));
    ctx.fillStyle = "#bfe3f2";
    ctx.fillRect(x + L(0.9), y - hh + L(0.5), L(0.8), L(0.8));
    ctx.strokeRect(x + L(0.9), y - hh + L(0.5), L(0.8), L(0.8));
  }

  _hills(ctx, X, Y, L, shift, color, spacing, hMax, baseY, w0) {
    ctx.fillStyle = color;
    const first = Math.floor((-20 - shift) / spacing) - 1;
    for (let i = first; i < first + 12; i++) {
      const wx = i * spacing + ((i * 7919) % 10) * 0.4 - shift;
      const h = hMax * 0.7 + ((i * 104729) % 6) * 0.5;
      const w = w0 + ((i * 131) % 8) * 0.4;
      const sx = X(wx), sy = Y(baseY);
      ctx.beginPath();
      ctx.moveTo(sx - L(w / 2), sy);
      ctx.quadraticCurveTo(sx, sy - L(h * 2), sx + L(w / 2), sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  dispose() {
    /* Canvas 模式无需释放 */
  }
}
