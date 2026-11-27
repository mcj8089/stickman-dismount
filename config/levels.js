/**
 * 16 个关卡布局（4 大世界 × 4 关，每域第 4 关为 BOSS）
 * 坐标系：x 向右、y 向上，单位米。
 *   terrain: 轴对齐碰撞箱 {x,y,w,h}（中心点）
 *   ramps:   斜坡线段 {x1,y1,x2,y2}
 *   spikes:  尖刺条 {x,y,w,dir}（y 为基线，dir=刺朝向）
 *   saws:    电锯 {x,y,r,speed,range?,scan?}（range/scan = 水平往返）
 *   hammers: 摆锤 {x,y,len,r,speed,phase}
 *   bombs:   地雷 {x,y}
 *   coins:   金币 {x,y}（用 row() 辅助生成）
 *   boss:    BOSS {x,y,hp,scale,id}
 */

function row(x, y, n, dx, dy) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ x: x + i * (dx == null ? 1.1 : dx), y: y + i * (dy == null ? 0 : dy) });
  return out;
}

function arc(x, y, n, r) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.15 + 0.7 * (i / (n - 1)));
    out.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.8 });
  }
  return out;
}

export const LEVELS = [
  // ================= 世界 1：后院（新手引导） =================
  {
    id: 1, world: 0, target: 2000,
    start: { x: 0, y: 0 },
    terrain: [
      { x: -4, y: -1, w: 12, h: 2 },          // 出发台
      { x: 14, y: -2, w: 24, h: 2 },          // 主平台
      { x: 34, y: 1.5, w: 6, h: 9 },          // 终点墙
    ],
    ramps: [{ x1: 4, y1: 0, x2: 9, y2: -1 }],
    spikes: [{ x: 20, y: -1, w: 4, dir: "up" }],
    coins: [...row(10, 2.5, 5), ...arc(18, 5, 6, 4)],
  },
  {
    id: 2, world: 0, target: 20000,
    start: { x: 0, y: 6 },
    terrain: [
      { x: -4, y: 5, w: 12, h: 2 },
      { x: 12, y: 2, w: 10, h: 2 },
      { x: 24, y: -1.5, w: 22, h: 3 },
      { x: 40, y: 2.5, w: 5, h: 12 },
    ],
    ramps: [{ x1: 4, y1: 6, x2: 10, y2: 3 }],
    spikes: [{ x: 22, y: -0, w: 5, dir: "up" }, { x: 32, y: 0, w: 4, dir: "up" }],
    coins: [...row(6, 8, 4, 1.2, -0.6), ...arc(20, 6, 6, 4.5)],
  },
  {
    id: 3, world: 0, target: 28000,
    start: { x: 0, y: 3 },
    terrain: [
      { x: -4, y: 2, w: 12, h: 2 },
      { x: 18, y: -1, w: 32, h: 2 },
      { x: 37, y: 2, w: 6, h: 10 },
    ],
    spikes: [
      { x: 12, y: -0, w: 4, dir: "up" }, { x: 21, y: 0, w: 4, dir: "up" },
      { x: 29, y: 0, w: 4, dir: "up" }, { x: 34, y: -0.8, w: 2, dir: "up" },
    ],
    saws: [{ x: 26, y: 2.2, r: 1.1, speed: 3.2 }],
    coins: [...row(10, 5, 6), ...row(22, 4.5, 5)],
  },
  {
    id: 4, world: 0, target: 1500, boss: { id: "titan", x: 13, y: 0, hp: 2000, scale: 5.2 },
    start: { x: 0, y: 2 },
    terrain: [
      { x: -4, y: 1, w: 12, h: 2 },
      { x: 18, y: -1, w: 30, h: 2 },
      { x: 38, y: 2, w: 6, h: 10 },
    ],
    coins: [...row(9, 5, 5), ...arc(20, 6, 5, 4)],
  },

  // ================= 世界 2：沙漠工地（炸弹与坡道） =================
  {
    id: 5, world: 1, target: 3500,
    start: { x: 0, y: 8 },
    terrain: [
      { x: -4, y: 7, w: 12, h: 2 },
      { x: 14, y: 3, w: 12, h: 2 },
      { x: 30, y: -1, w: 20, h: 2 },
      { x: 42, y: 2, w: 5, h: 12 },
    ],
    ramps: [{ x1: 4, y1: 8, x2: 11, y2: 4 }],
    bombs: [{ x: 12, y: -0 }, { x: 26, y: 4 }, { x: 34, y: 0 }],
    spikes: [{ x: 36, y: 0, w: 3, dir: "up" }],
    coins: [...row(8, 10, 4, 1.3, -0.9), ...arc(16, 8, 6, 4.5)],
  },
  {
    id: 6, world: 1, target: 11500,
    start: { x: 0, y: 4 },
    terrain: [
      { x: -4, y: 3, w: 12, h: 2 },
      { x: 16, y: 0, w: 30, h: 2 },
      { x: 34, y: 3, w: 6, h: 12 },
    ],
    saws: [
      { x: 12, y: 2.6, r: 1.0, speed: 3.6 },
      { x: 22, y: 2.2, r: 1.2, speed: -2.8, range: 4, scan: 3 },
    ],
    spikes: [{ x: 28, y: 1, w: 4, dir: "up" }],
    coins: [...row(9, 6, 5), ...row(24, 5, 5)],
  },
  {
    id: 7, world: 1, target: 21000,
    start: { x: 0, y: 10 },
    terrain: [
      { x: -4, y: 9, w: 12, h: 2 },
      { x: 13, y: 5, w: 9, h: 2 },
      { x: 26, y: 1, w: 9, h: 2 },
      { x: 40, y: -2, w: 14, h: 2 },
      { x: 49, y: 2, w: 5, h: 12 },
    ],
    ramps: [
      { x1: 4, y1: 10, x2: 9, y2: 6 },
      { x1: 17, y1: 6, x2: 23, y2: 2 },
    ],
    spikes: [{ x: 36, y: -1, w: 5, dir: "up" }, { x: 20, y: 2, w: 3, dir: "up" }],
    bombs: [{ x: 43, y: -1 }],
    coins: [...row(7, 12, 4, 1.4, -1), ...arc(30, 7, 7, 5)],
  },
  {
    id: 8, world: 1, target: 2200, boss: { id: "megalith", x: 13, y: 0, hp: 2800, scale: 5.6 },
    start: { x: 0, y: 3 },
    terrain: [
      { x: -4, y: 2, w: 12, h: 2 },
      { x: 18, y: -1, w: 32, h: 2 },
      { x: 38, y: 2, w: 6, h: 10 },
    ],
    saws: [{ x: 24, y: 2.0, r: 1.1, speed: 3.0 }],
    coins: [...row(9, 5, 5), ...arc(21, 6.5, 5, 4.5)],
  },

  // ================= 世界 3：钢铁工厂（锯与锤） =================
  {
    id: 9, world: 2, target: 5500,
    start: { x: 0, y: 6 },
    terrain: [
      { x: -4, y: 5, w: 12, h: 2 },
      { x: 17, y: 0, w: 34, h: 2 },
      { x: 36, y: 3, w: 6, h: 12 },
    ],
    hammers: [
      { x: 14, y: 8, len: 4.2, r: 1.0, speed: 2.4, phase: 0 },
      { x: 24, y: 8, len: 4.2, r: 1.0, speed: 2.4, phase: Math.PI },
      { x: 33, y: 8, len: 4.2, r: 1.0, speed: 2.4, phase: 0 },
    ],
    spikes: [{ x: 19, y: 1, w: 4, dir: "up" }],
    coins: [...row(8, 8, 5), ...row(22, 5, 5)],
  },
  {
    id: 10, world: 2, target: 7500,
    start: { x: 0, y: 3 },
    terrain: [
      { x: -4, y: 2, w: 12, h: 2 },
      { x: 19, y: -1, w: 36, h: 2 },
      { x: 39, y: 2, w: 6, h: 12 },
    ],
    spikes: [
      { x: 10, y: 0, w: 4, dir: "up" }, { x: 18, y: 0, w: 4, dir: "up" },
      { x: 26, y: 0, w: 4, dir: "up" }, { x: 33, y: 0, w: 4, dir: "up" },
    ],
    saws: [{ x: 30, y: 2.4, r: 1.2, speed: -3.6, range: 6, scan: 2.5 }],
    coins: [...row(8, 5.5, 6), ...row(24, 5, 6)],
  },
  {
    id: 11, world: 2, target: 2000,
    start: { x: 0, y: 9 },
    terrain: [
      { x: -4, y: 8, w: 12, h: 2 },
      { x: 12, y: 4, w: 8, h: 2 },
      { x: 25, y: 0, w: 20, h: 2 },
      { x: 37, y: 3, w: 5, h: 12 },
    ],
    ramps: [{ x1: 4, y1: 9, x2: 9, y2: 5 }],
    saws: [{ x: 20, y: 2.6, r: 1.1, speed: 3.8 }],
    bombs: [{ x: 15, y: 5 }, { x: 31, y: 1 }],
    hammers: [{ x: 28, y: 7, len: 4.5, r: 1.0, speed: 2.8, phase: 1.2 }],
    coins: [...row(7, 11, 4, 1.3, -0.8), ...arc(18, 7, 6, 4.5)],
  },
  {
    id: 12, world: 2, target: 3000, boss: { id: "ironjaw", x: 13, y: 0, hp: 3800, scale: 6.0 },
    start: { x: 0, y: 4 },
    terrain: [
      { x: -4, y: 3, w: 12, h: 2 },
      { x: 19, y: 0, w: 34, h: 2 },
      { x: 40, y: 3, w: 6, h: 12 },
    ],
    saws: [{ x: 25, y: 2.4, r: 1.0, speed: 3.2 }],
    spikes: [{ x: 15, y: 1, w: 3, dir: "up" }],
    coins: [...row(9, 6, 5), ...arc(22, 7, 5, 4.5)],
  },

  // ================= 世界 4：熔岩炼狱（全家桶） =================
  {
    id: 13, world: 3, target: 8500,
    start: { x: 0, y: 14 },
    terrain: [
      { x: -4, y: 13, w: 12, h: 2 },
      { x: 20, y: 6, w: 30, h: 2 },
      { x: 38, y: 9, w: 6, h: 12 },
      { x: 6, y: -4, w: 40, h: 2 },       // 深渊底
    ],
    ramps: [{ x1: 4, y1: 14, x2: 14, y2: 7.5 }],
    spikes: [
      { x: 18, y: 7, w: 5, dir: "up" }, { x: 30, y: 7, w: 5, dir: "up" },
      { x: 8, y: -3, w: 30, dir: "up" },   // 底部尖刺海
    ],
    bombs: [{ x: 26, y: 7 }],
    coins: [...row(7, 16, 5, 1.5, -1.1), ...arc(22, 12, 7, 5)],
  },
  {
    id: 14, world: 3, target: 14500,
    start: { x: 0, y: 5 },
    terrain: [
      { x: -4, y: 4, w: 12, h: 2 },
      { x: 16, y: 0, w: 34, h: 2 },
      { x: 36, y: 3, w: 6, h: 12 },
    ],
    saws: [
      { x: 12, y: 2.4, r: 1.1, speed: 3.6 },
      { x: 22, y: 2.2, r: 1.2, speed: -3.0, range: 5, scan: 2.2 },
      { x: 30, y: 2.4, r: 1.1, speed: 3.6 },
    ],
    hammers: [{ x: 18, y: 8, len: 4.4, r: 1.0, speed: 3.0, phase: 0.8 }],
    spikes: [{ x: 26, y: 1, w: 4, dir: "up" }],
    coins: [...row(8, 7, 5), ...row(24, 5, 5)],
  },
  {
    id: 15, world: 3, target: 17000,
    start: { x: 0, y: 10 },
    terrain: [
      { x: -4, y: 9, w: 12, h: 2 },
      { x: 12, y: 5, w: 8, h: 2 },
      { x: 25, y: 1, w: 10, h: 2 },
      { x: 38, y: -2, w: 12, h: 2 },
      { x: 47, y: 2, w: 5, h: 12 },
    ],
    ramps: [{ x1: 4, y1: 10, x2: 9, y2: 6 }],
    saws: [{ x: 16, y: 7.4, r: 1.1, speed: 3.8 }, { x: 33, y: 0.6, r: 1.2, speed: -3.2 }],
    hammers: [{ x: 29, y: 8, len: 4.6, r: 1.0, speed: 3.0, phase: 1.5 }],
    bombs: [{ x: 22, y: 6 }, { x: 42, y: -1 }],
    spikes: [{ x: 36, y: -1, w: 5, dir: "up" }, { x: 24, y: 2, w: 3, dir: "up" }],
    coins: [...row(7, 12, 4, 1.4, -1), ...arc(28, 8, 7, 5)],
  },
  {
    id: 16, world: 3, target: 4000, boss: { id: "colossus", x: 13, y: 0, hp: 5000, scale: 6.4 },
    start: { x: 0, y: 5 },
    terrain: [
      { x: -4, y: 4, w: 12, h: 2 },
      { x: 20, y: 0, w: 36, h: 2 },
      { x: 42, y: 3, w: 6, h: 12 },
    ],
    hammers: [
      { x: 15, y: 8, len: 4.4, r: 1.0, speed: 2.8, phase: 0 },
      { x: 27, y: 8, len: 4.4, r: 1.0, speed: 2.8, phase: Math.PI },
    ],
    saws: [{ x: 23, y: 2.4, r: 1.1, speed: 3.4 }],
    spikes: [{ x: 12, y: 1, w: 3, dir: "up" }],
    coins: [...row(8, 7, 5), ...arc(25, 8, 6, 5)],
  },
];
