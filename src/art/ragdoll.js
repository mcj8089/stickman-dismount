import { BONES, LIMB_GROUPS } from "../game/physics.js";

/**
 * 布娃娃 2D 渲染器（Canvas）：把 verlet 粒子骨架画成 keyart 同款卡通小人。
 * 画风要点（对应 assets/images/keyart.jpg）：
 *  - 白色胶囊身体 + 粗深色描边（两遍绘制：先描边层后主体层，剪影干净）
 *  - 大圆头：大白椭圆眼 + 黑瞳孔（视线随速度偏移）、红圆鼻头、大笑嘴（深色口腔 + 白牙条）
 *  - 红色帽子（玩家默认佩戴；BOSS 怒容不带帽、改呆毛）
 *  - 表情状态机（idle 微笑 / charge 咬牙蓄力 / scared 吓惨 / hurt 疼哭 X 眼 / dizzy 晕眩吐舌）
 *  - 眨眼、瞪圆、白手套、深色球鞋、腮红、眩晕星星
 *  - 蓄力 squash & stretch + 发射瞬间拉伸回弹
 * 肢解后：断肢骨染血肉色，断口持续渗血（onBleed 回调由 engine 注入）。
 */

const HEAD_EX = 2;          // 头部视觉半径 = 粒子半径 × 系数（卡通大头）
const FLESH = "#c22430";    // 断肢血肉色
const FLESH_DARK = "#8f1d26";
const CAP_RED = "#e8503c";  // 帽子红
const CAP_BAND = "#c73a30"; // 帽檐深红
const NOSE_RED = "#f0603c"; // 红鼻头
const NOSE_DARK = "#c24528";
const MOUTH_DARK = "#69232a";
const TONGUE = "#ff8a8a";
const TEETH = "#ffffff";
const BLUSH = "#ff9aa2";
const STAR_C = "#ffd94a";
const GLOVE = "#f7f8fa";

function hex(n) {
  return "#" + (n | 0).toString(16).padStart(6, "0");
}
function parseHex(c) {
  if (typeof c === "number") return [ (c >> 16) & 255, (c >> 8) & 255, c & 255 ];
  const v = parseInt(c.slice(1), 16);
  return [ (v >> 16) & 255, (v >> 8) & 255, v & 255 ];
}
function lerpColor(a, b, t) {
  if (t <= 0) return a;
  const ca = parseHex(a), cb = parseHex(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return "rgb(" + r + "," + g + "," + bl + ")";
}
function shade(c, k) {
  const v = parseHex(c);
  return "rgb(" + Math.round(v[0] * k) + "," + Math.round(v[1] * k) + "," + Math.round(v[2] * k) + ")";
}

/** 世界坐标 → 屏幕（cam = { scale, ox, oy }，y 向上） */
function mkX(cam) { return (x) => cam.ox + x * cam.scale; }
function mkY(cam) { return (y) => cam.oy - y * cam.scale; }
function mkL(cam) { return (m) => m * cam.scale; }

export class RagdollView {
  /**
   * @param opts { body, line, angry, face }
   *   angry=true：怒眉 + 呆毛 + 不画帽子（BOSS 用）；face=false 关闭表情
   */
  constructor(opts) {
    const o = opts || {};
    this.bodyColor = hex(o.body != null ? o.body : 0xf5f2ea);
    this.lineColor = hex(o.line != null ? o.line : 0x1c1e24);
    this.angry = !!o.angry;
    this.hasFace = o.face !== false;

    this.visible = true;
    this.flash = 0;        // 受击闪白 0..1（BOSS 用）
    this.offsetX = 0;      // 绘制横移（BOSS 震屏用，米）
    this.onBleed = null;   // 断口渗血回调 (x, y) => void

    // ---- 表情/动画状态 ----
    this.time = 0;
    this.mood = "idle";          // idle | charge | scared | hurt | dizzy
    this._moodT = 0;
    this._prevMood = "idle";
    this._charge = 0;
    this._popT = 0;
    this._popK = 1.25;
    this._blinkT = 1.5 + Math.random() * 2.5;
    this._blink = 0;

    this._fleshed = new Set();   // 已染血肉色的分组
    this.ragdoll = null;
  }

  setColors(body, line) {
    this.bodyColor = hex(body);
    this.lineColor = hex(line);
  }

  setVisible(v) {
    this.visible = !!v;
  }

  /** 肢体断裂视觉：该组骨骼整体染成血肉色 */
  applyDismember(group) {
    if (!this._fleshed) this._fleshed = new Set();
    this._fleshed.add(group);
  }

  // ==================== 表情 / 动画 API ====================

  setMood(m, dur) {
    if (m === "hurt" && this.mood !== "hurt") this._prevMood = this.mood === "hurt" ? this._prevMood : this.mood;
    this.mood = m;
    this._moodT = dur || 0;
  }

  setCharge(c) {
    this._charge = Math.max(0, Math.min(1, c || 0));
  }

  pop(k) {
    this._popK = k || 1.25;
    this._popT = 0.24;
  }

  _tickMood(dt) {
    if (this._moodT > 0) {
      this._moodT -= dt;
      if (this._moodT <= 0) {
        if (this.mood === "hurt") this.setMood(this._prevMood || "scared", 0);
        else if (this.mood !== "idle") this.setMood("idle", 0);
      }
    }
    this._blinkT -= dt;
    if (this._blinkT <= 0) {
      this._blink = 0.12;
      this._blinkT = 2.2 + Math.random() * 2.8;
    }
    if (this._blink > 0) this._blink -= dt;
  }

  // ==================== 每帧同步 ====================

  /** 每帧同步动画计时器与断肢着色；渲染由 draw() 完成 */
  update(ragdoll, dt) {
    dt = dt || 0;
    this.time += dt;
    this.ragdoll = ragdoll;
    if (this.hasFace) this._tickMood(dt);
    if (ragdoll.brokenGroups && ragdoll.brokenGroups.size > 0) {
      for (const g of ragdoll.brokenGroups) this.applyDismember(g);
    }
    // 断口渗血：已断裂肢组的粒子按概率滴血（由 engine 的 effects 接管）
    if (this.onBleed && ragdoll.brokenGroups && ragdoll.brokenGroups.size > 0) {
      for (const g of ragdoll.brokenGroups) {
        const idx = LIMB_GROUPS[g];
        if (!idx) continue;
        for (const i of idx) {
          const p = ragdoll.particles[i];
          if (Math.random() < 0.06) this.onBleed(p.x, p.y - p.r * 0.5);
        }
      }
    }
  }

  // ==================== 绘制 ====================

  draw(ctx, cam) {
    if (!this.visible || !this.ragdoll) return;
    const X = mkX(cam), Y = mkY(cam), L = mkL(cam);
    const rag = this.ragdoll;
    const ps = rag.particles;
    const s = rag.scale;
    const flashK = Math.max(0, Math.min(1, this.flash));
    const bodyC = lerpColor(this.bodyColor, "#ffffff", flashK);
    const lineC = this.lineColor;
    const ow = Math.max(0.05, 0.26 * s);   // 描边厚度（米）

    // squash & stretch：绕质心整体缩放
    const sq = this._squash();
    const c = rag.center();

    ctx.save();
    ctx.translate(X(c.x + this.offsetX), Y(c.y));
    ctx.scale(sq.sx, sq.sy);
    ctx.translate(-X(c.x + this.offsetX), -Y(c.y));

    const ox = this.offsetX;
    const seg = (a, b) => {
      const pa = ps[a], pb = ps[b];
      ctx.beginPath();
      ctx.moveTo(X(pa.x + ox), Y(pa.y));
      ctx.lineTo(X(pb.x + ox), Y(pb.y));
      ctx.stroke();
    };

    // ---- Pass 1：描边层（全部骨骼一次画完，主体层覆盖内部交叠）----
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = lineC;
    for (const b of BONES) {
      ctx.lineWidth = L(b.r * 2 * s + ow);
      seg(b.a, b.b);
    }
    // 头描边
    const head = ps[0];
    const R = head.r * HEAD_EX;
    ctx.lineWidth = L(ow * 0.9);
    ctx.beginPath();
    ctx.arc(X(head.x + ox), Y(head.y), L(R + ow * 0.45), 0, Math.PI * 2);
    ctx.stroke();

    // ---- Pass 2：主体层 ----
    for (const b of BONES) {
      const fleshed = this._fleshed.has(b.g) || (b.a === 0 && this._fleshed.has("head"));
      ctx.strokeStyle = fleshed ? (b.r > 0.2 ? FLESH : FLESH_DARK) : bodyC;
      ctx.lineWidth = L(b.r * 2 * s);
      seg(b.a, b.b);
    }
    // 肚皮（躯干内侧浅色椭圆，营造体积）
    const chest = ps[1], hip = ps[2];
    {
      const mx = (chest.x + hip.x) / 2 + ox, my = (chest.y + hip.y) / 2;
      const dx = hip.x - chest.x, dy = hip.y - chest.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 0.5;
      const ang = Math.atan2(-(dy), dx); // 屏幕 y 翻转
      ctx.save();
      ctx.translate(X(mx), Y(my));
      ctx.rotate(-ang);
      ctx.fillStyle = shade(this.bodyColor, 0.9);
      ctx.beginPath();
      ctx.ellipse(0, 0, L(len * 0.34), L(0.26 * s * 0.62), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- 手套 / 球鞋 / 呆毛 ----
    this._drawHands(ctx, X, Y, L, ps, s, ox, bodyC, lineC, ow);
    this._drawShoes(ctx, X, Y, L, ps, s, ox, lineC, ow);
    if (this.angry) this._drawAhoge(ctx, X, Y, L, head, R, lineC, ox);

    // ---- 头 + 表情 + 帽 ----
    ctx.fillStyle = this._fleshed.has("head") ? FLESH : bodyC;
    ctx.beginPath();
    ctx.arc(X(head.x + ox), Y(head.y), L(R), 0, Math.PI * 2);
    ctx.fill();

    // 眩晕星星（头之上、脸之下绘制均可，画在脸前面更醒目）
    if (this.hasFace) this._drawStars(ctx, X, Y, L, head, R);

    if (this.hasFace) this._drawFace(ctx, X, Y, L, ps, ox, flashK);

    ctx.restore();
  }

  _squash() {
    let sx = 1, sy = 1;
    if (this.mood === "charge") {
      sy = 1 - 0.15 * this._charge;
      sx = 1 + 0.13 * this._charge;
    }
    if (this._popT > 0) {
      this._popT -= 1 / 60; // 无 dt 时按帧推进（视觉脉冲，精度不敏感）
      const k = Math.max(0, this._popT / 0.24);
      sy *= 1 + (this._popK - 1) * k;
      sx *= 1 - (this._popK - 1) * 0.6 * k;
    }
    return { sx, sy };
  }

  _drawHands(ctx, X, Y, L, ps, s, ox, bodyC, lineC, ow) {
    for (const i of [4, 6]) {
      const p = ps[i];
      const fleshed = this._fleshed.has(i === 4 ? "armL" : "armR");
      ctx.beginPath();
      ctx.arc(X(p.x + ox), Y(p.y), L(0.3 * s + ow * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = lineC;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(X(p.x + ox), Y(p.y), L(0.26 * s), 0, Math.PI * 2);
      ctx.fillStyle = fleshed ? FLESH : GLOVE;
      ctx.fill();
    }
  }

  _drawShoes(ctx, X, Y, L, ps, s, ox, lineC, ow) {
    for (const [knee, foot, g] of [[7, 8, "legL"], [9, 10, "legR"]]) {
      const pk = ps[knee], pf = ps[foot];
      const fleshed = this._fleshed.has(g);
      const ang = Math.atan2(-(pf.y - pk.y), pf.x - pk.x); // 屏幕角度
      ctx.save();
      ctx.translate(X(pf.x + ox), Y(pf.y));
      ctx.rotate(ang);
      // 鞋身：圆角矩形（深色）
      ctx.fillStyle = fleshed ? FLESH : lineC;
      const bw = L(0.44 * s), bh = L(0.24 * s);
      this._roundRect(ctx, -bw * 0.42, -bh / 2 - L(0.03 * s), bw, bh, bh / 2);
      ctx.fill();
      // 白鞋头
      ctx.beginPath();
      ctx.arc(bw * 0.42, L(0.015 * s), L(0.1 * s), 0, Math.PI * 2);
      ctx.fillStyle = fleshed ? FLESH_DARK : "#f4f6f8";
      ctx.fill();
      ctx.restore();
    }
  }

  _drawAhoge(ctx, X, Y, L, head, R, lineC, ox) {
    const sdt = (this.ragdoll && this.ragdoll.sdt) || 1 / 60;
    const hvx = (head.x - head.px) / sdt;
    const rootX = head.x + ox, rootY = head.y + R * 0.92;
    const a1 = Math.sin(this.time * 3.2) * 0.45 - hvx * 0.03 - 0.25;
    const a2 = a1 + Math.sin(this.time * 4.1 + 1) * 0.42;
    const l1 = R * 0.3, l2 = R * 0.24;
    const x1 = rootX + Math.sin(a1) * l1, y1w = rootY + Math.cos(a1) * l1;
    ctx.strokeStyle = lineC;
    ctx.lineCap = "round";
    ctx.lineWidth = L(0.055);
    ctx.beginPath(); ctx.moveTo(X(rootX), Y(rootY)); ctx.lineTo(X(x1), Y(y1w)); ctx.stroke();
    const x2 = x1 + Math.sin(a2) * l2, y2w = y1w + Math.cos(a2) * l2;
    ctx.lineWidth = L(0.045);
    ctx.beginPath(); ctx.moveTo(X(x1), Y(y1w)); ctx.lineTo(X(x2), Y(y2w)); ctx.stroke();
  }

  _drawStars(ctx, X, Y, L, head, R) {
    if (this.mood !== "dizzy") return;
    ctx.fillStyle = STAR_C;
    ctx.strokeStyle = "#b07f1a";
    ctx.lineWidth = L(0.018);
    for (let i = 0; i < 3; i++) {
      const a = this.time * 2.6 + (i * Math.PI * 2) / 3;
      const x = X(head.x + Math.cos(a) * R * 0.85);
      const y = Y(head.y + R * 0.62 + Math.sin(a) * R * 0.28);
      this._star(ctx, x, y, L(0.11 * R / 0.64), L(0.045 * R / 0.64));
    }
  }

  _star(ctx, x, y, r1, r2) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? r1 : r2;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  /** 表情：脸部局部坐标（y 向下），随"胸→头"方向旋转，头部视觉半径 0.32 */
  _drawFace(ctx, X, Y, L, ps, ox, flashK) {
    const head = ps[0], chest = ps[1];
    const hang = Math.atan2(head.y - chest.y, head.x - chest.x);
    const R = head.r * HEAD_EX;
    const fr = R / 0.32;

    ctx.save();
    ctx.translate(X(head.x + ox), Y(head.y));
    ctx.rotate(-(hang - Math.PI / 2));
    ctx.scale(L(fr), L(fr));

    const m = this.mood;
    const blink = this._blink > 0;
    const scared = m === "scared";
    const hurt = m === "hurt" || m === "dizzy";
    const charging = m === "charge";
    const line = this.lineColor;
    ctx.lineCap = "round";

    // --- 眉毛 ---
    const angry = charging || hurt || this.angry;
    ctx.strokeStyle = line;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(-0.155, angry ? -0.075 : scared ? -0.095 : -0.085);
    ctx.lineTo(-0.05, angry ? -0.1 : scared ? -0.075 : -0.09);
    ctx.moveTo(0.05, angry ? -0.1 : scared ? -0.075 : -0.09);
    ctx.lineTo(0.155, angry ? -0.075 : scared ? -0.095 : -0.085);
    ctx.stroke();

    // --- 眼睛 ---
    const eyeY = -0.005;
    if (hurt) {
      // X 眼
      ctx.lineWidth = 0.035;
      ctx.strokeStyle = line;
      for (const ex of [-0.105, 0.105]) {
        ctx.beginPath();
        ctx.moveTo(ex - 0.055, eyeY - 0.055); ctx.lineTo(ex + 0.055, eyeY + 0.055);
        ctx.moveTo(ex + 0.055, eyeY - 0.055); ctx.lineTo(ex - 0.055, eyeY + 0.055);
        ctx.stroke();
      }
    } else {
      const es = scared ? 1.28 : charging ? 0.85 : blink ? 0.12 : 1;
      const rx = 0.095 * (es < 0.5 ? 1 : es);
      const ry = 0.115 * (blink ? 0.12 : es);
      for (const ex of [-0.105, 0.105]) {
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 0.016;
        ctx.strokeStyle = blink ? line : "rgba(0,0,0,0)";
        if (!blink) { ctx.strokeStyle = shade(line, 0.9); ctx.stroke(); }
      }
      if (!blink) {
        // 瞳孔：视线随头部速度偏移
        const sdt = (this.ragdoll && this.ragdoll.sdt) || 1 / 240;
        const hvx = (head.x - head.px) / sdt;
        const hvy = (head.y - head.py) / sdt;
        const px = Math.max(-0.028, Math.min(0.028, hvx * 0.004));
        const py = Math.max(-0.022, Math.min(0.022, -hvy * 0.0034));
        ctx.fillStyle = line;
        for (const ex of [-0.105, 0.105]) {
          ctx.beginPath();
          ctx.ellipse(ex + px, eyeY + 0.02 + py, 0.048, 0.052, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // --- 红鼻头 ---
    ctx.beginPath();
    ctx.arc(0, 0.055, 0.045, 0, Math.PI * 2);
    ctx.fillStyle = NOSE_RED;
    ctx.fill();
    ctx.lineWidth = 0.014;
    ctx.strokeStyle = NOSE_DARK;
    ctx.stroke();

    // --- 嘴 ---
    const my = 0.165;
    if (m === "idle" || m === "dizzy") {
      // 大笑嘴：深色口腔 + 白牙条
      const wob = m === "dizzy" ? 0.5 : 0;
      ctx.save();
      ctx.translate(wob * 0.03, 0);
      ctx.rotate(wob * 0.3);
      ctx.beginPath();
      ctx.ellipse(0, my, 0.1, 0.07, 0, 0, Math.PI * 2);
      ctx.fillStyle = MOUTH_DARK;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(0, my - 0.05, 0.09, 0.032, 0, 0, Math.PI * 2);
      ctx.fillStyle = TEETH;
      ctx.fill();
      if (m === "dizzy") {
        ctx.beginPath();
        ctx.ellipse(0.045, my + 0.05, 0.035, 0.05, 0, 0, Math.PI * 2);
        ctx.fillStyle = TONGUE;
        ctx.fill();
      }
      ctx.restore();
      ctx.lineWidth = 0.018;
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.ellipse(0, my, 0.1, 0.07, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (charging) {
      // 咬牙：白牙块 + 竖缝
      const h = 0.05 * (0.8 + this._charge * 0.5);
      ctx.fillStyle = TEETH;
      this._roundRect(ctx, -0.085, my - h / 2, 0.17, h, 0.02);
      ctx.fill();
      ctx.lineWidth = 0.014;
      ctx.strokeStyle = line;
      this._roundRect(ctx, -0.085, my - h / 2, 0.17, h, 0.02);
      ctx.stroke();
      ctx.beginPath();
      for (const vx of [-0.03, 0.03]) {
        ctx.moveTo(vx, my - h / 2); ctx.lineTo(vx, my + h / 2);
      }
      ctx.lineWidth = 0.01;
      ctx.stroke();
    } else {
      // scared / hurt：惊叫大 O
      const rx = scared ? 0.075 : 0.1;
      const ry = scared ? 0.105 : 0.085;
      ctx.beginPath();
      ctx.ellipse(0, my, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = MOUTH_DARK;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(0, my - ry * 0.62, rx * 0.82, 0.03, 0, 0, Math.PI * 2);
      ctx.fillStyle = TEETH;
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 0.018;
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.ellipse(0, my, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // --- 腮红 ---
    if ((m === "idle" || m === "dizzy") && !this.angry) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = BLUSH;
      for (const bx of [-0.2, 0.2]) {
        ctx.beginPath();
        ctx.ellipse(bx, 0.09, 0.048, 0.036, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // --- 帽子（BOSS 怒容不戴）---
    if (!this.angry) {
      // 帽穹：红色半圆罩住头顶
      ctx.beginPath();
      ctx.arc(0, -0.1, 0.315, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = CAP_RED;
      ctx.fill();
      ctx.lineWidth = 0.02;
      ctx.strokeStyle = line;
      ctx.stroke();
      // 帽檐带
      ctx.beginPath();
      this._roundRect(ctx, -0.33, -0.155, 0.66, 0.085, 0.04);
      ctx.fillStyle = CAP_BAND;
      ctx.fill();
      ctx.lineWidth = 0.016;
      ctx.strokeStyle = line;
      this._roundRect(ctx, -0.33, -0.155, 0.66, 0.085, 0.04);
      ctx.stroke();
    }

    ctx.restore();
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
    /* Canvas 模式无需释放资源 */
  }
}
