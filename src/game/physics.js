/**
 * 2D 布娃娃物理（verlet 积分 + 距离约束 + 静态碰撞）
 * 坐标系：x 向右，y 向上。
 *
 * 粒子索引：0 头 1 胸 2 胯 | 3 左肘 4 左手 5 右肘 6 右手 | 7 左膝 8 左脚 9 右膝 10 右脚
 */

export const PART = { HEAD: "head", BODY: "body", LIMB: "limb" };

export class Particle {
  constructor(x, y, r, part, mass) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.r = r;
    this.part = part;
    this.mass = mass || 1;
    // 逆质量：约束求解的权重（缺失会导致所有约束被跳过 → 身体被拉长）
    this.inv = 1 / this.mass;
    this.pin = false;
  }
}

/** 经典站姿局部布局（相对出生点脚底中心） */
const POSE_SHAPES = {
  classic: [
    [0, 1.55], [0, 1.1], [0, 0.55],
    [-0.3, 0.95], [-0.52, 0.72], [0.3, 0.95], [0.52, 0.72],
    [-0.16, 0.28], [-0.22, 0.02], [0.16, 0.28], [0.22, 0.02]
  ],
  cannon: [
    [0, 1.15], [0, 0.92], [0, 0.62],
    [-0.24, 0.85], [-0.34, 0.62], [0.24, 0.85], [0.34, 0.62],
    [-0.2, 0.5], [-0.3, 0.32], [0.2, 0.5], [0.3, 0.32]
  ],
  superman: [
    [0.05, 1.35], [0, 1.05], [0, 0.55],
    [0.35, 1.2], [0.8, 1.3], [-0.3, 0.95], [-0.7, 0.85],
    [-0.42, 0.45], [-0.85, 0.35], [-0.46, 0.4], [-0.9, 0.28]
  ],
  spread: [
    [0, 1.5], [0, 1.1], [0, 0.6],
    [-0.55, 1.15], [-0.95, 1.4], [0.55, 1.15], [0.95, 1.4],
    [-0.42, 0.32], [-0.75, 0.12], [0.42, 0.32], [0.75, 0.12]
  ],
  handstand: [
    [0, 0.35], [0, 0.85], [0, 1.3],
    [-0.3, 0.15], [-0.55, 0.02], [0.3, 0.15], [0.55, 0.02],
    [-0.24, 1.6], [-0.3, 1.95], [0.24, 1.6], [0.3, 1.95]
  ]
};

/** 骨骼：粒子对 + 半径 + 肢体分组（供物理约束与渲染共用） */
const BONES = [
  { a: 0, b: 1, r: 0.24, g: "head" },  // 颈
  { a: 1, b: 2, r: 0.26, g: "torso" },  // 躯干
  { a: 1, b: 3, r: 0.15, g: "armL" }, { a: 3, b: 4, r: 0.14, g: "armL" },   // 左臂
  { a: 1, b: 5, r: 0.15, g: "armR" }, { a: 5, b: 6, r: 0.14, g: "armR" },   // 右臂
  { a: 2, b: 7, r: 0.17, g: "legL" }, { a: 7, b: 8, r: 0.15, g: "legL" },   // 左腿
  { a: 2, b: 9, r: 0.17, g: "legR" }, { a: 9, b: 10, r: 0.15, g: "legR" }   // 右腿
];

/** 软 braces：维持人形不散架，但允许果冻感形变 */
const BRACES = [
  { a: 0, b: 2, stiff: 0.5, g: "torso" },   // 脊柱挺直
  { a: 7, b: 9, stiff: 0.65, g: "legL" },  // 双膝间距
  { a: 8, b: 10, stiff: 0.55, g: "legL" }, // 双脚间距
  { a: 1, b: 7, stiff: 0.35, g: "legL" },
  { a: 1, b: 9, stiff: 0.35, g: "legR" }
];

/** 肢体分组 → 粒子索引（断肢冲量与渲染着色用） */
export const LIMB_GROUPS = {
  head: [0],
  torso: [1, 2],
  armL: [3, 4],
  armR: [5, 6],
  legL: [7, 8],
  legR: [9, 10]
};

const RADII = [0.32, 0.22, 0.24, 0.11, 0.13, 0.11, 0.13, 0.13, 0.16, 0.13, 0.16];
const PARTS = [PART.HEAD, PART.BODY, PART.BODY, PART.LIMB, PART.LIMB, PART.LIMB, PART.LIMB, PART.LIMB, PART.LIMB, PART.LIMB, PART.LIMB];
const MASSES = [1.1, 1.3, 1.2, 0.4, 0.35, 0.4, 0.35, 0.5, 0.45, 0.5, 0.45];

export class Ragdoll {
  /**
   * @param poseId 姿势 id（config/game.config.js POSES）
   * @param scale 整体缩放（BOSS 用）
   */
  constructor(poseId, scale) {
    this.scale = scale || 1;
    const shape = POSE_SHAPES[poseId] || POSE_SHAPES.classic;
    this.particles = shape.map((o, i) => new Particle(o[0] * this.scale, o[1] * this.scale, RADII[i] * this.scale, PARTS[i], MASSES[i]));
    this.bones = BONES.map((b) => ({ ...b }));
    this.constraints = [];
    for (const b of BONES) this.constraints.push(this._makeC(b.a, b.b, 1, b.g));
    for (const b of BRACES) this.constraints.push(this._makeC(b.a, b.b, b.stiff, b.g));
    this.launchSpin = 0;
    this.impacts = [];   // step() 产出：{pi, speed, x, y, nx, ny, part, type, mult}
    this.spent = 0;      // 已用空中控制燃料（秒）
    this.brokenGroups = new Set(); // 已断裂的肢体分组
  }

  _makeC(a, b, stiff, g) {
    const pa = this.particles[a];
    const pb = this.particles[b];
    const dx = pa.x - pb.x;
    const dy = pa.y - pb.y;
    return { a, b, len: Math.sqrt(dx * dx + dy * dy), stiff, g: g || "torso", broken: false };
  }

  /** 把整个布娃娃放到世界坐标（脚底中心对齐到 x,y） */
  place(x, y) {
    const s = this.scale;
    for (const p of this.particles) {
      p.x += x;
      p.y += y;
      p.px = p.x;
      p.py = p.y;
    }
    this.originX = x;
    this.originY = y;
  }

  /**
   * 发射：全员赋相同初速 + 绕质心角速度
   * @param vx vy 真实速度（米/秒）；spin 角速度（弧度/秒）
   * @param sdt 物理子步时长（秒）——verlet 位移 = 速度 × 子步时长
   */
  launch(vx, vy, spin, sdt) {
    this.launchSpin = spin;
    // 质心
    let cx = 0, cy = 0, m = 0;
    for (const p of this.particles) { cx += p.x * p.mass; cy += p.y * p.mass; m += p.mass; }
    cx /= m; cy /= m;
    for (const p of this.particles) {
      const rx = p.x - cx;
      const ry = p.y - cy;
      const dvx = (vx - ry * spin) * sdt;
      const dvy = (vy + rx * spin) * sdt;
      p.px = p.x - dvx;
      p.py = p.y - dvy;
    }
  }

  /** 空中姿态微调：dir=+1 顺时针翻，-1 逆时针；返回是否还有燃料 */
  lean(dir, sdt, force, fuel) {
    if (this.spent >= fuel) return false;
    this.spent += sdt;
    // 加速度 → 每子步位移增量 = a·sdt²
    const f = force * sdt * sdt;
    const handR = this.particles[6], handL = this.particles[4];
    const footR = this.particles[10], footL = this.particles[8];
    if (dir > 0) {
      handR.x += f; handL.x += f;
      footL.x -= f * 0.8; footR.x -= f * 0.8;
    } else {
      handR.x -= f; handL.x -= f;
      footL.x += f * 0.8; footR.x += f * 0.8;
    }
    return true;
  }

  center() {
    let cx = 0, cy = 0;
    for (const p of this.particles) { cx += p.x; cy += p.y; }
    const n = this.particles.length;
    return { x: cx / n, y: cy / n };
  }

  avgSpeed() {
    // 真实速度（米/秒）：位移/子步 ÷ 子步时长
    let v = 0;
    for (const p of this.particles) {
      const dx = p.x - p.px, dy = p.y - p.py;
      v += Math.sqrt(dx * dx + dy * dy);
    }
    const sdt = this.sdt || (1 / 240);
    return v / this.particles.length / sdt;
  }

  /**
   * 推进一帧物理（内部再分子步）
   * @param colliders 静态碰撞体数组（box/seg/circle）
   * @returns impact 影响事件数组（speed 为真实米/秒）
   */
  step(dt, gravity, params, colliders) {
    this.impacts.length = 0;
    const sub = params.substeps || 4;
    const sdt = dt / sub;
    this.sdt = sdt;
    for (let s = 0; s < sub; s++) {
      this._integrate(sdt, gravity, params);
      for (let it = 0; it < (params.iterations || 6); it++) {
        this._solveConstraints();
        this._collide(colliders, params);
      }
    }
    return this.impacts;
  }

  _integrate(dt, gravity, params) {
    const drag = params.drag;
    for (const p of this.particles) {
      if (p.pin) { p.px = p.x; p.py = p.y; continue; }
      const vx = (p.x - p.px) * drag;
      const vy = (p.y - p.py) * drag;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy - gravity * dt * dt;
    }
  }

  _solveConstraints() {
    for (const c of this.constraints) {
      if (c.broken) continue;
      const pa = this.particles[c.a];
      const pb = this.particles[c.b];
      let dx = pb.x - pa.x;
      let dy = pb.y - pa.y;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-6) continue;
      const diff = (d - c.len) / d * c.stiff;
      const wa = pa.pin ? 0 : pa.inv;
      const wb = pb.pin ? 0 : pb.inv;
      const wsum = wa + wb;
      if (!wsum) continue;
      const ox = dx * diff, oy = dy * diff;
      pa.x += ox * (wa / wsum); pa.y += oy * (wa / wsum);
      pb.x -= ox * (wb / wsum); pb.y -= oy * (wb / wsum);
    }
  }

  /** 单个粒子 vs 一个碰撞体的响应，返回撞击事件或 null */
  _hit(p, nx, ny, depth, params, type, mult, surfaceVx, surfaceVy) {
    // 推出
    p.x += nx * depth;
    p.y += ny * depth;
    let vx = p.x - p.px - (surfaceVx || 0);
    let vy = p.y - p.py - (surfaceVy || 0);
    const vn = vx * nx + vy * ny;
    // 记录撞击（速度换算为真实米/秒）
    let event = null;
    const realSpeed = -vn / (this.sdt || (1 / 240));
    if (vn < 0 && realSpeed > (params.recordSpeed || 2.2)) {
      event = {
        pi: this.particles.indexOf(p),
        part: p.part,
        speed: realSpeed,
        x: p.x - nx * p.r,
        y: p.y - ny * p.r,
        nx, ny,
        type,
        mult
      };
      this.impacts.push(event);
    }
    // 速度响应：法向反弹 + 切向摩擦
    if (vn < 0) {
      const rest = params.restitution * (this.restitutionBoost || 1);
      const tx = vx - vn * nx;
      const ty = vy - vn * ny;
      const fric = params.groundFriction;
      const nvx = tx * fric - vn * rest * nx + (surfaceVx || 0);
      const nvy = ty * fric - vn * rest * ny + (surfaceVy || 0);
      p.px = p.x - nvx;
      p.py = p.y - nvy;
    }
    return event;
  }

  _collide(colliders, params) {
    for (const p of this.particles) {
      if (p.pin) continue;
      for (const c of colliders) {
        if (c.kind === "box") {
          // AABB：最近点法
          const cx = Math.max(c.x - c.w / 2, Math.min(p.x, c.x + c.w / 2));
          const cy = Math.max(c.y - c.h / 2, Math.min(p.y, c.y + c.h / 2));
          let dx = p.x - cx;
          let dy = p.y - cy;
          let d = Math.sqrt(dx * dx + dy * dy);
          if (d < p.r) {
            let nx, ny, depth;
            if (d > 1e-6) {
              nx = dx / d; ny = dy / d; depth = p.r - d;
            } else {
              // 粒心在盒内：沿最小穿透轴推出
              const ox = c.w / 2 - Math.abs(p.x - c.x);
              const oy = c.h / 2 - Math.abs(p.y - c.y);
              if (ox < oy) { nx = Math.sign(p.x - c.x) || 1; ny = 0; depth = ox + p.r; }
              else { nx = 0; ny = Math.sign(p.y - c.y) || 1; depth = oy + p.r; }
            }
            this._hit(p, nx, ny, depth, params, c.type, c.mult);
          }
        } else if (c.kind === "seg") {
          // 线段胶囊：最近点法
          const abx = c.x2 - c.x1, aby = c.y2 - c.y1;
          const len2 = abx * abx + aby * aby || 1e-6;
          let t = ((p.x - c.x1) * abx + (p.y - c.y1) * aby) / len2;
          t = Math.max(0, Math.min(1, t));
          const cx = c.x1 + abx * t;
          const cy = c.y1 + aby * t;
          const dx = p.x - cx, dy = p.y - cy;
          const rr = p.r + c.r;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < rr) {
            const dd = d > 1e-6 ? d : 1e-6;
            this._hit(p, dx / dd, dy / dd, rr - d, params, c.type, c.mult);
          }
        } else if (c.kind === "circle") {
          const dx = p.x - c.x, dy = p.y - c.y;
          const rr = p.r + c.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 1e-6;
            this._hit(p, dx / d, dy / d, rr - d, params, c.type, c.mult, c.vx || 0, c.vy || 0);
          }
        }
      }
    }
  }

  /** 爆炸冲压：以 (ex,ey) 为中心施加径向冲量（power 为米/秒速度增量） */
  blast(ex, ey, radius, power) {
    const sdt = this.sdt || (1 / 240);
    for (const p of this.particles) {
      if (p.pin) continue;
      const dx = p.x - ex, dy = p.y - ey;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > radius) continue;
      const k = (1 - d / radius) * power * sdt;
      const nx = d > 1e-4 ? dx / d : 0;
      const ny = d > 1e-4 ? dy / d : 1;
      p.px -= nx * k;
      p.py -= ny * k;
    }
  }

  /**
   * 肢离破碎：断开指定肢体分组的全部约束，并给断肢一个向外/上的分离冲量
   * @param group "head" | "armL" | "armR" | "legL" | "legR"
   * @returns 断口世界坐标（供喷血/BGM），已断裂过返回 null
   */
  dismember(group) {
    if (this.brokenGroups.has(group)) return null;
    const idx = LIMB_GROUPS[group];
    if (!idx) return null;
    this.brokenGroups.add(group);
    let broke = false;
    const set = new Set(idx);
    for (const c of this.constraints) {
      // 粒子级断开：任何涉及该肢体粒子的约束全部断裂（含跨组 brace）
      if ((set.has(c.a) || set.has(c.b)) && !c.broken) { c.broken = true; broke = true; }
    }
    if (!broke) return null;
    // 断口位置：该组粒子与躯干的平均接触点
    let sx = 0, sy = 0, n = 0;
    for (const i of idx) { sx += this.particles[i].x; sy += this.particles[i].y; n++; }
    sx /= n; sy /= n;
    // 分离冲量：沿当前整体速度方向 + 向上外抛
    const sdt = this.sdt || (1 / 240);
    let vx = 0, vy = 0;
    for (const i of idx) {
      const p = this.particles[i];
      vx += (p.x - p.px) / sdt;
      vy += (p.y - p.py) / sdt;
    }
    vx /= idx.length; vy /= idx.length;
    const k = 7 * sdt; // 米/秒增量换算成子步位移
    for (const i of idx) {
      const p = this.particles[i];
      if (p.pin) continue;
      const rx = (Math.random() - 0.5) * 4;
      p.px -= (vx * 0.6 + rx) * k;
      p.py -= (Math.max(vy, 2) + 3 + Math.random() * 3) * k;
    }
    return { x: sx, y: sy };
  }

  /** 全部肢解（BOSS 死亡用） */
  dismemberAll() {
    const out = [];
    for (const g of Object.keys(LIMB_GROUPS)) {
      if (g === "torso") continue;
      const p = this.dismember(g);
      if (p) out.push(p);
    }
    return out;
  }

  /** 某分组是否已断裂 */
  isBroken(group) {
    return this.brokenGroups.has(group);
  }
}

/**
 * 构建布娃娃（含可选 BOSS），供 level/engine 使用。
 * 粒子-粒子碰撞在 engine 中做（玩家 vs BOSS）。
 */
export function createRagdoll(poseId, scale) {
  return new Ragdoll(poseId, scale);
}

export { POSE_SHAPES, BONES };
