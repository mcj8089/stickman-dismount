/**
 * 同伴集群（Canvas 2D）：出发台边摇旗呐喊的小火柴人。
 * 静止时小幅摇摆；撞击时集体蹦跳欢呼（excite 触发）。
 */
const CROWD_COLORS = ["#2b2f3a", "#4a5568", "#6a4a2e", "#8c2f36", "#3f6f8a"];
const FLAG_COLORS = ["#ffc53d", "#ff5c33", "#35e0c8"];
const DARK = "#241a16";

export class Swarm {
  constructor(startX, startY) {
    this.members = [];
    this.exciteT = 0;
    this.time = Math.random() * 10;
    const n = 7;
    for (let i = 0; i < n; i++) {
      this.members.push({
        x: startX - 2.6 + i * 0.42,
        base: startY,
        color: CROWD_COLORS[i % CROWD_COLORS.length],
        flag: i % 2 === 0,
        flagColor: FLAG_COLORS[i % 3],
        scale: 0.8 + (i % 3) * 0.1,
        phase: i * 1.7,
        speed: 2 + (i % 4) * 0.6,
        y: startY,
        rot: 0,
        flagRot: 0
      });
    }
  }

  /** 撞击欢呼：k 为强度 0~1 */
  excite(k) {
    this.exciteT = Math.min(1.6, this.exciteT + 0.5 + k);
  }

  update(dt) {
    this.time += dt;
    if (this.exciteT > 0) this.exciteT -= dt;
    const hype = Math.max(0, this.exciteT) / 1.6;
    for (const m of this.members) {
      const b = Math.sin(this.time * m.speed + m.phase);
      const jump = hype > 0.02 ? Math.max(0, Math.sin(this.time * (m.speed * 2.4) + m.phase)) * hype * 0.55 : 0;
      m.y = m.base + jump;
      m.rot = b * (0.06 + hype * 0.22);
      m.flagRot = Math.sin(this.time * 6 + m.phase) * 0.35;
      m.wave = 0.5 + 0.5 * Math.sin(this.time * m.speed * 1.7 + m.phase);
    }
  }

  draw(ctx, cam) {
    const X = (x) => cam.ox + x * cam.scale;
    const Y = (y) => cam.oy - y * cam.scale;
    const L = (m) => m * cam.scale;
    for (const m of this.members) {
      const s = m.scale;
      const cx = X(m.x), cy = Y(m.y);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(m.rot);
      ctx.lineCap = "round";
      // 身体
      ctx.strokeStyle = m.color;
      ctx.lineWidth = L(0.1 * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, L(0.5 * s));
      ctx.stroke();
      // 双腿
      ctx.lineWidth = L(0.07 * s);
      ctx.beginPath();
      ctx.moveTo(0, L(0.12 * s));
      ctx.lineTo(L(-0.1 * s), 0);
      ctx.moveTo(0, L(0.12 * s));
      ctx.lineTo(L(0.1 * s), 0);
      ctx.stroke();
      // 挥手臂
      const wx = L((0.14 + m.wave * 0.1) * s);
      const wy = L((0.42 + m.wave * 0.16) * s);
      ctx.lineWidth = L(0.07 * s);
      ctx.beginPath();
      ctx.moveTo(0, L(0.4 * s));
      ctx.lineTo(wx, -wy + L(0.62 * s));
      ctx.stroke();
      // 头
      ctx.beginPath();
      ctx.arc(0, L(0.62 * s), L(0.13 * s), 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.strokeStyle = DARK;
      ctx.lineWidth = L(0.025 * s);
      ctx.stroke();
      // 小旗子
      if (m.flag) {
        ctx.strokeStyle = DARK;
        ctx.lineWidth = L(0.035 * s);
        ctx.beginPath();
        ctx.moveTo(wx, -wy + L(0.62 * s));
        ctx.lineTo(wx + L(0.06 * s), -wy + L(0.98 * s));
        ctx.stroke();
        ctx.save();
        ctx.translate(wx + L(0.06 * s), -wy + L(0.98 * s));
        ctx.rotate(m.flagRot);
        ctx.fillStyle = m.flagColor;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(L(0.26 * s), L(0.07 * s));
        ctx.lineTo(0, L(0.15 * s));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = DARK;
        ctx.lineWidth = L(0.02 * s);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  dispose() {
    /* Canvas 模式无需释放 */
  }
}
