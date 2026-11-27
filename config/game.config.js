/**
 * 全局数值配置（火柴人作死模拟器）
 * 手感相关参数全部集中在这里，改这里即可调手感，不用碰游戏逻辑。
 */

export const GAME_CONFIG = {
  storageKey: "stickmandismount.save.v1",
  mutedKey: "stickmandismount.muted",
  nameKey: "stickmandismount.name",

  // ---- 布娃娃物理（verlet 粒子，单位：米 / 秒）----
  physics: {
    gravity: 30,          // 重力加速度（街机化偏大）
    substeps: 4,          // 每帧物理子步数
    iterations: 7,        // 约束松弛迭代次数
    drag: 0.999,          // 空气阻尼（每子步速度保留率）
    groundFriction: 0.72, // 切向摩擦保留率（越小越涩）
    restitution: 0.32,    // 法向反弹系数
    settleSpeed: 0.55,    // 判定"静止"的均速阈值（m/s）
    settleDelay: 1.15,    // 持续静止多久结束回合（秒）
    maxRoundTime: 14,     // 单回合最长飞行时间（秒）
    killY: -26            // 掉出世界底线的 Y
  },

  // ---- 发射（蓄力 START）----
  launch: {
    angleDeg: 40,          // 默认发射仰角
    powerMin: 8,           // 点按最小初速
    powerMax: 30,          // 蓄满初速
    chargeTime: 1.35,      // 蓄满耗时（秒）
    spinCharge: 5.2,       // 蓄满自带的初始角速度（rad/s）
    leanForce: 26,         // 空中左右控制力（加在手/脚粒子上）
    leanFuel: 2.6          // 空中控制总燃料（秒）
  },

  // ---- 伤害与计分 ----
  score: {
    speedThreshold: 3.2,   // 低于该撞击速度不计分
    basePower: 62,         // 撞击伤害基数
    headMult: 2.2,         // 头部撞击倍率
    limbMult: 0.7,         // 四肢倍率
    spikeMult: 2.6,        // 尖刺倍率
    sawMult: 3.2,          // 电锯倍率
    bombDamage: 2600,      // 炸弹固定伤害
    bigHitSlowMo: 1800,    // 单次伤害超过该值触发慢镜头
    slowMoScale: 0.3,
    slowMoTime: 0.5,
    ouchAt: 1500,          // "哎哟!"横幅阈值
    unstoppableAt: 4200    // "势不可挡"横幅阈值
  },

  // ---- 血腥效果（血滴喷溅 + 地面血渍贴花）----
  gore: {
    enabled: true,         // 总开关（false 完全无血）
    minDamage: 160,        // 低于该单次伤害不喷血
    minSpeed: 4.5,         // 低于该撞击速度不喷血（微碰不流血）
    bloodPerDamage: 0.05,  // 每点伤害对应的血浆量（血条+血滴+血雾+血点总量）
    maxBlood: 46,          // 单次喷血浆总量上限
    splatAt: 620,          // 单次伤害达到该值时在地面留血渍
    dismemberAt: 900,      // 单次伤害达到该值触发肢离破碎（断肢）
    maxDismember: 2,       // 单回合最多断肢次数（避免一上来就碎）
    gibsPerDismember: 9,   // 每次肢解抛出的血块数
    bossGibs: 16           // BOSS 死亡肢解抛出的血块数
  },

  // ---- 相机（正交跟随）----
  camera: {
    height: 11.5,          // 视口高度（米）
    minZoom: 8,            // 高速时拉远到的视口高度
    stiffness: 0.09,       // 追踪平滑系数
    lookAhead: 2.8,        // 随速度前伸
    shakeDecay: 6.2
  },

  // ---- 主菜单（idle 时的背景场景与相机）----
  menu: {
    camX: 15.5,            // 菜单相机 X（对准菜单面板右侧的展示区）
    camY: 4.8,             // 菜单相机 Y
    camHAdd: 1.2,          // 菜单视口在 CAM.height 上的增量
    heroX: 17.2,           // 菜单主角（大火柴人）站位
    heroScale: 1.7         // 菜单主角体型
  },

  // ---- 经济 ----
  economy: {
    perDamage: 0.028,      // 每 1 点伤害折算金币
    coinValue: 25,         // 场景金币面值
    firstClearBonus: 160,  // 首通奖励
    targetRefund: 0.5      // 未达标回合结算折算（伤害照给金币）
  },

  // ---- 星级（伤害达成率）----
  stars: [1.0, 1.45, 1.9],   // 1星=target，2/3星为 target 的倍数

  // ---- 世界主题（4 大关域，每域 4 关）----
  worlds: [
    {
      id: "backyard",
      skyTop: 0x45bdf2, skyBottom: 0xd9f4ff, hill: 0x6fc248, hillFar: 0x9ad86e,
      ground: 0xc4573f, groundTop: 0xd97a55, plat: 0xb04a33, platTop: 0xd0684a,
      accent: 0xffc53d, bgm: "bgm_backyard"
    },
    {
      id: "desert",
      skyTop: 0xffc98a, skyBottom: 0xffe8c2, hill: 0xd8a35e, hillFar: 0xe8c389,
      ground: 0xc99552, groundTop: 0xdfae6b, plat: 0x5a4632, platTop: 0x7d6244,
      accent: 0xff7043, bgm: "bgm_desert"
    },
    {
      id: "factory",
      skyTop: 0x9fb4c9, skyBottom: 0xcfd9e4, hill: 0x7c8894, hillFar: 0x9aa6b2,
      ground: 0x5f6a76, groundTop: 0x77848f, plat: 0x39414b, platTop: 0x535d68,
      accent: 0x4fd3ff, bgm: "bgm_factory"
    },
    {
      id: "inferno",
      skyTop: 0x33202e, skyBottom: 0x6a3040, hill: 0x4d3038, hillFar: 0x63404a,
      ground: 0x4a3238, groundTop: 0x5f4147, plat: 0x2c2226, platTop: 0x453338,
      accent: 0xff5c33, bgm: "bgm_inferno"
    }
  ]
};

/**
 * 角色皮肤（金币购买）
 * body 主体 / line 描边与脸 / fx 皮肤特效色
 */
export const SKINS = [
  { id: "classic", price: 0,    body: 0xf5f2ea, line: 0x1c1e24 },
  { id: "ninja",   price: 600,  body: 0x2b2f3a, line: 0x10131c },
  { id: "zombie",  price: 1200, body: 0x8fce6a, line: 0x2f4d22 },
  { id: "robot",   price: 1800, body: 0x69d2e7, line: 0x17505f },
  { id: "gold",    price: 2600, body: 0xf2b632, line: 0x7a5410 },
  { id: "lava",    price: 3600, body: 0xff6a3d, line: 0x5f150a }
];

/**
 * 发射姿势：pose 为 11 个粒子的局部布局（相对出生点，单位米）
 * 顺序：头/胸/胯/左肘/左手/右肘/右手/左膝/左脚/右膝/右脚
 * spin 为初始角速度方向系数（头朝下撞更疼）
 */
export const POSES = [
  { id: "classic",   price: 0,   spin: 1.0 },
  { id: "cannon",    price: 0,   spin: 2.2 },
  { id: "superman",  price: 800, spin: 0.6 },
  { id: "spread",    price: 1400,spin: 1.6 },
  { id: "handstand", price: 2200,spin: 3.0 }
];

/**
 * 载具：改变发射初速 / 质量 / 弹道；首次大撞击后脱落
 */
export const VEHICLES = [
  { id: "none",   price: 0,    speed: 1.0,  mass: 1.0,  angle: 0  },
  { id: "cart",   price: 900,  speed: 1.08, mass: 1.18, angle: -4 },
  { id: "rocket", price: 1700, speed: 1.26, mass: 1.05, angle: -8 },
  { id: "cannon", price: 2800, speed: 1.45, mass: 1.3,  angle: -12 }
];

/**
 * 道具（同时只能各装一件，装配后立即生效）
 */
export const PROPS = [
  { id: "helmet", price: 1100, desc: "prop.helmet.desc" },  // 铆钉头盔：头部伤害 ×1.5
  { id: "springs",price: 1600, desc: "prop.springs.desc" }, // 弹簧鞋：反弹 ×1.6
  { id: "magnet", price: 1300, desc: "prop.magnet.desc" }   // 金币磁铁：拾取半径 ×2.5
];
