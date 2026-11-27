/**
 * 场景 2D 渲染（Canvas）：keyart 卡通画风。
 * 天空渐变 / 流云 / 视差远山 / 房屋树木装饰 / 红土地形 / 尖刺 / 卡通锯齿刀盘 /
 * 摆锤 / 地雷 / 金币 / 出发点大炮。
 * 碰撞体与关卡数据逻辑与旧版完全一致（box/seg/circle）。
 */

const SPIKE_W = 0.62;
const SPIKE_H = 0.78;
const DARK = "#3a2620";            // 卡通描边（暖深色）
const OUTLINE_W = 0.055;           // 描边厚度（米）

function rgb(n) {
  return "#" + (n | 0).toString(16).padStart(6, "0");
}

export class Scenery {
  constructor(level, world) {
    this.level = level;
    this.world = world;
    this.colliders = [];
    this.coins = [];
    this.bombs = [];
    this.saws = [];
    this.hammers = [];
    this.updaters = [];
    this.time = 0;
    this.camX = 0;

    this._buildTerrain();
    this._buildSpikes();
    this._buildSaws();
    this._buildHammers();
    this._buildBombs();
    this._buildCoins();
    this._buildDecor();
    this._buildClouds();
  }

  // ---------------- 数据构建（与旧版一致） ----------------

  _buildTerrain() {
    const lv = this.level;
    for (const t of lv.terrain || []) {
      this.colliders.push({ kind: "box", x: t.x, y: t.y, w: t.w, h: t.h, type: "ground", mult: 1 });
    }
    for (const r of lv.ramps || []) {
      this.colliders.push({ kind: "seg", x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, r: 0.25, type: "ground", mult: 1 });
    }
  }

  _buildSpikes() {
    for (const s of this.level.spikes || []) {
      this.colliders.push({ kind: "box", x: s.x, y: s.y + 0.35, w: s.w, h: 0.7, type: "spike", mult: 2.6 });
    }
  }

  _buildSaws() {
    for (const s of this.level.saws || []) {
      const col = { kind: "circle", x: s.x, y: s.y, r: s.r * 1.05, type: "saw", mult: 3.2, vx: 0, vy: 0 };
      this.colliders.push(col);
      const saw = { def: s, col, spin: 0 };
      this.saws.push(saw);
      if (s.range) {
        const phase = s.scan || 2;
        this.updaters.push((dt) => {
          const prevX = col.x;
          col.x = s.x + Math.sin(this.time * 0.9 / phase * Math.PI * 2 * 0.35 + (s.x % 6.28)) * s.range * 0.5;
          col.vx = dt > 0 ? (col.x - prevX) / dt : 0;
        });
      }
    }
  }

  _buildHammers() {
    for (const h of this.level.hammers || []) {
      const col = { kind: "circle", x: h.x, y: h.y, r: h.r, type: "hammer", mult: 2.2 };
      this.colliders.push(col);
      this.hammers.push({ def: h, col, x: h.x, y: h.y, swing: 0 });
    }
  }

  _buildBombs() {
    for (const b of this.level.bombs || []) {
      const col = { kind: "circle", x: b.x, y: b.y + 0.4, r: 0.45, type: "bomb", mult: 0 };
      this.colliders.push(col);
      this.bombs.push({ def: b, col, taken: false });
    }
  }

  _buildCoins() {
    for (const c of this.level.coins || []) {
      this.coins.push({ x: c.x, y: c.y, taken: false, baseY: c.y });
    }
  }

  _buildDecor() {
    // 装饰物沿地面段布置（纯背景，无碰撞）
    const lv = this.level;
    const id = this.world.id;
    this.decor = [];
    for (const t of lv.terrain || []) {
      const gy = t.y + t.h / 2;
      const count = Math.max(1, Math.floor(t.w / 9));
      for (let i = 0; i < count; i++) {
        const x = t.x - t.w / 2 + 3 + i * (t.w / count) + ((i * 31) % 3);
        this.decor.push({ type: id, x, y: gy, seed: (i * 97 + t.x * 13) % 100 });
      }
    }
  }

  _buildClouds() {
    this.clouds = [];
    for (let i = 0; i < 5; i++) {
      this.clouds.push({
        x: i * 9 + ((i * 37) % 5),
        y: 9 + ((i * 53) % 6),
        s: 0.7 + ((i * 29) % 10) / 12,
        spd: 0.25 + ((i * 17) % 10) / 22
      });
    }
  }

  // ---------------- 帧更新（数据与旧版一致） ----------------

  update(dt, camX) {
    this.time += dt;
    this.camX = camX;
    for (const u of this.updaters) u(dt);
    for (const s of this.saws) {
      s.spin += dt * s.def.speed;
      s.col.y = s.def.y;
    }
    for (const h of this.hammers) {
      const swing = Math.sin(this.time * h.def.speed + (h.def.phase || 0)) * 1.15;
      h.swing = swing;
      h.col.x = h.x + Math.sin(swing) * h.def.len;
      h.col.y = h.y - Math.cos(swing) * h.def.len;
    }
    for (const c of this.coins) {
      if (c.taken) continue;
      c.bob = Math.sin(this.time * 2.4 + c.x) * 0.14;
    }
    for (const cl of this.clouds) {
      cl.x -= dt * cl.spd;
      if (cl.x < -20) cl.x += 90;
    }
  }

  /** 引爆离 (x,y) 最近的未爆炸弹：隐藏并返回位置 */
  takeBombAt(x, y) {
    let best = null;
    let bestD = 1.2;
    for (const b of this.bombs) {
      if (b.taken) continue;
      const dx = b.col.x - x, dy = b.col.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (!best) return null;
    best.taken = true;
    return { x: best.col.x, y: best.col.y };
  }

  /** 拾取金币：返回被吃掉的金币数组 */
  takeCoins(points, radius) {
    const got = [];
    for (const c of this.coins) {
      if (c.taken) continue;
      for (const p of points) {
        const dx = p.x - c.x, dy = p.y - c.y;
        if (dx * dx + dy * dy < radius * radius) {
          c.taken = true;
          got.push(c);
          break;
        }
      }
    }
    return got;
  }

  dispose() {
    /* Canvas 模式无需释放 */
  }

  // ==================== 绘制 ====================

  draw(ctx, cam, vw, vh) {
    const X = (x) => cam.ox + x * cam.scale;
    const Y = (y) => cam.oy - y * cam.scale;
    const L = (m) => m * cam.scale;
    const W = this.world;
    const camX = this.camX;

    // ---- 天空（屏幕空间渐变）----
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, rgb(W.skyTop));
    g.addColorStop(1, rgb(W.skyBottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    // 太阳（柔光）
    const sunX = X(16 - camX), sunY = Y(21);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = rgb(W.accent);
    ctx.beginPath();
    ctx.arc(sunX, sunY, L(3.6), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // ---- 流云 ----
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    for (const cl of this.clouds) {
      const cx = X(cl.x - camX * 0.12), cy = Y(cl.y), s = L(cl.s);
      this._cloud(ctx, cx, cy, s);
    }

    // ---- 远山（视差 0.25）----
    this._hills(ctx, X, Y, L, camX * 0.75, rgb(W.hillFar), 9, 6.5, -6.2, 7.4);
    // ---- 近山（视差 0.5）----
    this._hills(ctx, X, Y, L, camX * 0.5, rgb(W.hill), 7.2, 5, -4.6, 6.4);

    // ---- 主题装饰（房屋 / 树木 / 仙人掌 / 齿轮 / 火焰）----
    for (const d of this.decor) this._drawDecor(ctx, X, Y, L, d, W.id);

    // ---- 地形 ----
    for (const t of this.level.terrain || []) this._terrainBox(ctx, X, Y, L, t, W);
    for (const r of this.level.ramps || []) this._ramp(ctx, X, Y, L, r, W);

    // ---- 尖刺 ----
    for (const s of this.level.spikes || []) this._spikes(ctx, X, Y, L, s, W);

    // ---- 锯齿刀盘 ----
    for (const s of this.saws) this._saw(ctx, X, Y, L, s);

    // ---- 摆锤 ----
    for (const h of this.hammers) this._hammer(ctx, X, Y, L, h);

    // ---- 地雷 ----
    for (const b of this.bombs) {
      if (!b.taken) this._bomb(ctx, X, Y, L, b.col.x, b.col.y);
    }

    // ---- 金币 ----
    for (const c of this.coins) {
      if (c.taken) continue;
      this._coin(ctx, X, Y, L, c.x, (c.baseY || c.y) + (c.bob || 0));
    }

    // ---- 出发点大炮 ----
    const start = this.level.start;
    if (start) this._cannon(ctx, X, Y, L, start.x, start.y);
  }

  // ---------------- 元素绘制 ----------------

  _cloud(ctx, cx, cy, s) {
    ctx.beginPath();
    ctx.arc(cx, cy, s * 1.1, 0, Math.PI * 2);
    ctx.arc(cx - s * 1.15, cy - s * 0.18, s * 0.78, 0, Math.PI * 2);
    ctx.arc(cx + s * 1.1, cy - s * 0.22, s * 0.72, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.2, cy - s * 0.42, s * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  _hills(ctx, X, Y, L, shift, color, spacing, hMax, baseY, w0) {
    ctx.fillStyle = color;
    const first = Math.floor((-30 - shift) / spacing) - 1;
    for (let i = first; i < first + 14; i++) {
      const wx = i * spacing + ((i * 7919) % 10) * 0.4 - shift;
      const h = (hMax * 0.6) + ((i * 104729) % 7) * 0.55;
      const w = w0 + ((i * 131) % 8) * 0.5;
      const sx = X(wx), sy = Y(baseY);
      ctx.beginPath();
      ctx.moveTo(sx - L(w / 2), sy);
      ctx.quadraticCurveTo(sx, sy - L(h * 2.1), sx + L(w / 2), sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _terrainBox(ctx, X, Y, L, t, W) {
    const x = X(t.x - t.w / 2), y = Y(t.y + t.h / 2);
    const w = L(t.w), h = L(t.h);
    // 主体
    ctx.fillStyle = rgb(W.plat);
    ctx.fillRect(x, y, w, h);
    // 顶部亮条
    ctx.fillStyle = rgb(W.groundTop);
    ctx.fillRect(x, y, w, Math.min(L(0.28), h));
    // 描边
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(OUTLINE_W);
    ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, w - ctx.lineWidth, h + L(1));
    // 土壤斑点
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    const n = Math.max(2, Math.floor(t.w / 2.2));
    for (let i = 0; i < n; i++) {
      const px = x + L(((i * 191 + t.x * 53) % 100) / 100 * t.w);
      const py = y + L(0.5 + ((i * 83 + t.y * 31) % 100) / 100 * Math.max(0.4, t.h - 0.9));
      ctx.beginPath();
      ctx.ellipse(px, py, L(0.09), L(0.05), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _ramp(ctx, X, Y, L, r, W) {
    ctx.lineCap = "round";
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.5 + OUTLINE_W * 2);
    ctx.beginPath();
    ctx.moveTo(X(r.x1), Y(r.y1));
    ctx.lineTo(X(r.x2), Y(r.y2));
    ctx.stroke();
    ctx.strokeStyle = rgb(W.platTop);
    ctx.lineWidth = L(0.5);
    ctx.beginPath();
    ctx.moveTo(X(r.x1), Y(r.y1));
    ctx.lineTo(X(r.x2), Y(r.y2));
    ctx.stroke();
  }

  _spikes(ctx, X, Y, L, s, W) {
    const n = Math.max(1, Math.round(s.w / SPIKE_W));
    // 木底座
    ctx.fillStyle = rgb(W.plat);
    ctx.fillRect(X(s.x - s.w / 2), Y(s.y + 0.18), L(s.w), L(0.18));
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.03);
    ctx.strokeRect(X(s.x - s.w / 2), Y(s.y + 0.18), L(s.w), L(0.18));
    // 金属尖刺
    for (let i = 0; i < n; i++) {
      const x = s.x - s.w / 2 + SPIKE_W / 2 + i * (s.w / n);
      const bx = X(x), by = Y(s.y + 0.16);
      ctx.beginPath();
      ctx.moveTo(bx - L(SPIKE_W * 0.42), by);
      ctx.lineTo(bx, by - L(SPIKE_H));
      ctx.lineTo(bx + L(SPIKE_W * 0.42), by);
      ctx.closePath();
      ctx.fillStyle = "#c7ced6";
      ctx.fill();
      ctx.strokeStyle = "#5d6670";
      ctx.lineWidth = L(0.035);
      ctx.stroke();
    }
  }

  /** keyart 同款锯齿刀盘：奶油色盘面 + 灰色尖齿 */
  _saw(ctx, X, Y, L, s) {
    const r = s.def.r;
    const cx = X(s.col.x), cy = Y(s.col.y);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-s.spin);
    // 齿
    ctx.fillStyle = "#9aa1a9";
    ctx.strokeStyle = "#5d6670";
    ctx.lineWidth = L(0.03);
    const nT = 11;
    for (let i = 0; i < nT; i++) {
      const a = (i / nT) * Math.PI * 2;
      const t1 = a - 0.13, t2 = a + 0.13;
      ctx.beginPath();
      ctx.moveTo(Math.cos(t1) * r * 0.96, -Math.sin(t1) * r * 0.96);
      ctx.lineTo(Math.cos(a) * r * 1.28, -Math.sin(a) * r * 1.28);
      ctx.lineTo(Math.cos(t2) * r * 0.96, -Math.sin(t2) * r * 0.96);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // 盘面（奶油色）
    ctx.beginPath();
    ctx.arc(0, 0, L(r), 0, Math.PI * 2);
    ctx.fillStyle = "#f2e7d4";
    ctx.fill();
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(OUTLINE_W);
    ctx.stroke();
    // 中环 + 中孔
    ctx.beginPath();
    ctx.arc(0, 0, L(r * 0.42), 0, Math.PI * 2);
    ctx.fillStyle = "#c3cad2";
    ctx.fill();
    ctx.strokeStyle = "#8a9098";
    ctx.lineWidth = L(0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, L(r * 0.16), 0, Math.PI * 2);
    ctx.fillStyle = "#6b7178";
    ctx.fill();
    ctx.restore();
  }

  _hammer(ctx, X, Y, L, h) {
    const px = X(h.x), py = Y(h.y);
    const bx = X(h.col.x), by = Y(h.col.y);
    // 吊臂
    ctx.lineCap = "round";
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.2);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = "#6a7280";
    ctx.lineWidth = L(0.13);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
    // 锤头
    ctx.beginPath();
    ctx.arc(bx, by, L(h.def.r), 0, Math.PI * 2);
    ctx.fillStyle = "#4a525c";
    ctx.fill();
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(OUTLINE_W);
    ctx.stroke();
    // 高光
    ctx.beginPath();
    ctx.arc(bx - L(h.def.r * 0.3), by - L(h.def.r * 0.3), L(h.def.r * 0.22), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fill();
    // 顶部支点
    ctx.beginPath();
    ctx.arc(px, py, L(0.2), 0, Math.PI * 2);
    ctx.fillStyle = "#333a44";
    ctx.fill();
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.03);
    ctx.stroke();
  }

  _bomb(ctx, X, Y, L, x, y) {
    const cx = X(x), cy = Y(y);
    // 引信
    ctx.strokeStyle = "#c9a15a";
    ctx.lineWidth = L(0.06);
    ctx.beginPath();
    ctx.moveTo(cx + L(0.1), cy - L(0.3));
    ctx.quadraticCurveTo(cx + L(0.22), cy - L(0.5), cx + L(0.1), cy - L(0.58));
    ctx.stroke();
    // 弹体
    ctx.beginPath();
    ctx.arc(cx, cy, L(0.38), 0, Math.PI * 2);
    ctx.fillStyle = "#22262c";
    ctx.fill();
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.045);
    ctx.stroke();
    // 高光
    ctx.beginPath();
    ctx.arc(cx - L(0.12), cy - L(0.12), L(0.1), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fill();
  }

  _coin(ctx, X, Y, L, x, y) {
    const cx = X(x), cy = Y(y);
    const wob = Math.sin(this.time * 3 + x) * 0.25;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 - Math.abs(wob) * 0.35, 1);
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

  /** 出发点大炮（keyart 同款橙红炮管 + 木架） */
  _cannon(ctx, X, Y, L, sx, sy) {
    const px = X(sx - 0.15), py = Y(sy + 0.5);
    const ang = 40 * Math.PI / 180;
    // 炮管
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-ang);
    const len = L(1.75), rOut = L(0.42);
    ctx.strokeStyle = DARK;
    ctx.lineWidth = L(0.05);
    // 炮身
    ctx.beginPath();
    this._roundRectPath(ctx, -len * 0.25, -rOut, len, rOut * 2, rOut * 0.7);
    ctx.fillStyle = "#f59a3c";
    ctx.fill();
    ctx.stroke();
    // 红色箍带
    ctx.beginPath();
    this._roundRectPath(ctx, len * 0.1, -rOut * 1.04, len * 0.22, rOut * 2.08, rOut * 0.3);
    ctx.fillStyle = "#e8503c";
    ctx.fill();
    ctx.stroke();
    // 炮口（金环 + 深洞）
    ctx.beginPath();
    ctx.arc(len * 0.75, 0, rOut * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = "#f2c53d";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(len * 0.75, 0, rOut * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = "#3a2a28";
    ctx.fill();
    ctx.restore();
    // 木架车轮
    for (const wx of [-0.42, 0.12]) {
      ctx.beginPath();
      ctx.arc(X(sx + wx), Y(sy + 0.24), L(0.26), 0, Math.PI * 2);
      ctx.fillStyle = "#7a5230";
      ctx.fill();
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.04);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(X(sx + wx), Y(sy + 0.24), L(0.08), 0, Math.PI * 2);
      ctx.fillStyle = DARK;
      ctx.fill();
    }
  }

  _drawDecor(ctx, X, Y, L, d, id) {
    const x = X(d.x), y = Y(d.y);
    if (id === "backyard") {
      const s = 0.8 + (d.seed % 40) / 100;
      if (d.seed % 5 === 0) {
        // 白墙绿顶小屋（keyart）
        const hw = L(2.6), hh = L(1.5);
        ctx.fillStyle = "#f4f1e8";
        ctx.fillRect(x - hw / 2, y - hh, hw, hh);
        ctx.strokeStyle = DARK;
        ctx.lineWidth = L(0.04);
        ctx.strokeRect(x - hw / 2, y - hh, hw, hh);
        // 屋顶
        ctx.beginPath();
        ctx.moveTo(x - hw * 0.62, y - hh);
        ctx.lineTo(x, y - hh - L(1.05));
        ctx.lineTo(x + hw * 0.62, y - hh);
        ctx.closePath();
        ctx.fillStyle = "#4fae6e";
        ctx.fill();
        ctx.stroke();
        // 门
        ctx.fillStyle = "#e0603c";
        ctx.fillRect(x - L(0.3), y - L(0.85), L(0.6), L(0.85));
        ctx.strokeRect(x - L(0.3), y - L(0.85), L(0.6), L(0.85));
      } else if (d.seed % 3 === 0) {
        // 树
        ctx.fillStyle = "#7a5230";
        ctx.fillRect(x - L(0.12), y - L(1.1) * s, L(0.24), L(1.1) * s);
        ctx.beginPath();
        ctx.arc(x, y - L(1.6) * s, L(0.85) * s, 0, Math.PI * 2);
        ctx.fillStyle = "#4e9e46";
        ctx.fill();
        ctx.strokeStyle = DARK;
        ctx.lineWidth = L(0.035);
        ctx.stroke();
      } else {
        // 灌木
        ctx.beginPath();
        ctx.ellipse(x, y - L(0.3), L(0.75) * s, L(0.48) * s, 0, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = "#5cb452";
        ctx.fill();
        ctx.strokeStyle = DARK;
        ctx.lineWidth = L(0.03);
        ctx.stroke();
      }
    } else if (id === "desert") {
      // 仙人掌
      ctx.fillStyle = "#3f7d4c";
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.03);
      this._roundRectPath(ctx, x - L(0.15), y - L(1.5), L(0.3), L(1.5), L(0.15));
      ctx.fill(); ctx.stroke();
      this._roundRectPath(ctx, x + L(0.2), y - L(1.1), L(0.22), L(0.6), L(0.11));
      ctx.fill(); ctx.stroke();
      this._roundRectPath(ctx, x - L(0.44), y - L(0.9), L(0.22), L(0.45), L(0.11));
      ctx.fill(); ctx.stroke();
    } else if (id === "factory") {
      // 齿轮
      ctx.save();
      ctx.translate(x, y - L(1.2));
      ctx.rotate(this.time * 0.4);
      ctx.fillStyle = "#59616c";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(L(-0.09), L(-0.95), L(0.18), L(0.3));
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, L(0.72), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, L(0.22), 0, Math.PI * 2);
      ctx.fillStyle = "#8d99a6";
      ctx.fill();
      ctx.restore();
    } else {
      // 炼狱火焰
      const fl = 0.85 + Math.sin(this.time * 6 + d.x) * 0.15;
      ctx.beginPath();
      ctx.moveTo(x - L(0.32), y);
      ctx.quadraticCurveTo(x - L(0.3), y - L(0.7) * fl, x, y - L(1.15) * fl);
      ctx.quadraticCurveTo(x + L(0.3), y - L(0.7) * fl, x + L(0.32), y);
      ctx.closePath();
      ctx.fillStyle = "#ff6a3d";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - L(0.16), y);
      ctx.quadraticCurveTo(x - L(0.14), y - L(0.4) * fl, x, y - L(0.68) * fl);
      ctx.quadraticCurveTo(x + L(0.14), y - L(0.4) * fl, x + L(0.16), y);
      ctx.closePath();
      ctx.fillStyle = "#ffc53d";
      ctx.fill();
    }
  }

  _roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
