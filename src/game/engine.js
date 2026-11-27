import { GAME_CONFIG, SKINS, POSES, VEHICLES, PROPS } from "../../config/game.config.js";
import { LEVELS } from "../../config/levels.js";
import { Ragdoll } from "./physics.js";
import { LevelRuntime } from "./level.js";
import { Swarm } from "./swarm.js";
import { RagdollView } from "../art/ragdoll.js";
import { Effects } from "../art/effects.js";
import { MenuBackdrop } from "../art/backdrop.js";

const PC = GAME_CONFIG.physics;
const LC = GAME_CONFIG.launch;
const SC = GAME_CONFIG.score;
const GO = GAME_CONFIG.gore || { enabled: false };
const CAM = GAME_CONFIG.camera;
const FRAME = 1 / 60; // 固定物理步长（秒）

/**
 * 游戏主类：状态机 ready → charging → flight → roundend
 * 物理跑固定 60Hz 累加器（慢镜头 = 累加变慢）；渲染为 Canvas 2D 每帧一次。
 */
export class Game {
  constructor(canvas, ctx) {
    this.canvas = canvas;
    this.ui = ctx.ui;
    this.audio = ctx.audio;
    this.ads = ctx.ads;
    this.i18n = ctx.i18n;
    this.save = ctx.save;
    this.sdk = ctx.sdk;
    this.assets = ctx.assets;

    this.state = "idle";
    this.levelIndex = 1;
    this.runtime = null;
    this.ragdoll = null;
    this.view = null;
    this.swarm = null;
    this.effects = null;

    this.acc = 0;
    this.charge = 0;
    this.score = 0;
    this.runCoins = 0;
    this.flightT = 0;
    this.settleT = 0;
    this.killT = 0;
    this.timeScale = 1;
    this.slowMoT = 0;
    this.shake = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.bossDead = false;
    this.bossEndT = -1;
    this.endLockT = -1;
    this.dismemberCount = 0;
    this._bossCd = 0;
    this.finished = false;
    this.keys = { left: false, right: false };
    this.lastResult = null;

    this._bindInput();
  }

  // ==================== 启动与 Canvas 2D 初始化 ====================

  boot() {
    this.ctx = this.canvas.getContext("2d");
    this.dpr = 1;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.camX = 4;
    this.camY = 4;
    this.camH = CAM.height;
    // 相机平滑状态（EMA，修复逐帧符号翻转导致的画面抖动）
    this._camVX = 0;
    this._camVY = 0;
    this._camCY = 4;

    // 菜单背景：idle（菜单/地图/商店）时绘制
    this._menuT = 0;
    this.backdrop = new MenuBackdrop();

    window.addEventListener("resize", () => this._resize());
    this._resize();
    this.audio.restoreMuted();
    this.ui.setSoundLabel(this.audio.muted);

    this.ui.bindSave({
      statsFn: () => this.save.stats(),
      bestOf: (id) => this.save.bestOf(id),
      ownedFn: (cat) => this.save.owned(cat),
      isEquippedFn: (cat, id) => this.save.isEquipped(cat, id)
    });
    this.ui._setName = (n) => this.save.setName(n);
    this.ui.onDouble = () => this.doubleCoins();
    this.ui.onPlay = (lv) => this.startLevel(lv);
    this.ui.onLevels = () => { this.state = "idle"; this.ui.showLevels(); };
    this.ui.onShop = (tab) => { this.state = "idle"; this.ui.showShop(tab); };
    this.ui.onBack = () => this.ui.showMenu();
    this.ui.onSound = () => {
      const muted = this.audio.toggleMuted();
      this.ui.setSoundLabel(muted);
    };
    this.ui.onPause = () => this.pause();
    this.ui.onResume = () => this.resume();
    this.ui.onRestart = () => this.startLevel(this.levelIndex);
    this.ui.onMenu = () => { this.state = "idle"; this.ui.showMenu(); };
    this.ui.onNext = () => {
      const next = Math.min(LEVELS.length, this.levelIndex + 1);
      this.startLevel(next);
    };
    this.ui.onBuy = (cat, id) => this._buy(cat, id);
    this.ui.onToggleProp = (id) => {
      this.save.toggleProp(id);
      this.ui.showShop("prop");
    };

    // 渲染主循环
    let last = performance.now();
    let firstFrame = true;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this._update(dt);
      this._render();
      if (firstFrame) {
        // 首帧渲染完成后再揭菜单：慢设备上避免黑窗一闪
        firstFrame = false;
        this.ui.showMenu();
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  _resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.vw = w;
    this.vh = h;
  }

  /** 当前相机变换：世界(米, y向上) → 屏幕(css px, y向下) */
  _cam() {
    const scale = this.vh / this.camH;
    return {
      scale,
      ox: this.vw / 2 - this.camX * scale + (this.shakeX || 0) * scale,
      oy: this.vh / 2 + this.camY * scale + (this.shakeY || 0) * scale,
      wx: this.camX
    };
  }

  // ==================== 关卡装载 ====================

  startLevel(index) {
    this.levelIndex = Math.max(1, Math.min(LEVELS.length, index));
    const def = LEVELS[this.levelIndex - 1];
    const world = GAME_CONFIG.worlds[def.world];

    this.runtime = new LevelRuntime(def, world);
    this.effects = new Effects();
    this.swarm = new Swarm(def.start.x, def.start.y + 0.02);

    // 玩家布娃娃（装备的皮肤/姿势）
    const skin = SKINS.find((s) => s.id === this.save.equipped("skin")) || SKINS[0];
    const pose = this.save.equipped("pose") || "classic";
    this.ragdoll = new Ragdoll(pose, 1);
    this.ragdoll.place(def.start.x, def.start.y + 0.03);
    this.view = new RagdollView({ body: skin.body, line: skin.line });
    this.view.setMood("idle", 0);
    // 断口渗血：断肢粒子低频滴血（engine 的 effects 接管）
    this.view.onBleed = (bx, by) => {
      if (GO.enabled) this.effects.blood(bx, by, 1, 0, 1);
    };

    this.bossDead = false;
    this.bossEndT = -1;
    this.endLockT = -1;
    this.dismemberCount = 0;
    this._bossCd = 0;
    this.finished = false;
    this.acc = 0;
    this.charge = 0;
    this.score = 0;
    this.runCoins = 0;
    this.flightT = 0;
    this.settleT = 0;
    this.killT = 0;
    this.timeScale = 1;
    this.slowMoT = 0;
    this.shake = 0;
    this.state = "ready";
    this.ads.resetRun();

    // 相机对准出发点
    this.camX = def.start.x + 5;
    this.camY = Math.max(def.start.y + 3, 3.5);
    this.camH = CAM.height;

    // UI
    this.ui.showPlay();
    this.ui.setStageLabel(this.levelIndex);
    this.ui.setCharge(0);
    this.ui.setHud({ score: 0, coins: this.save.coins, best: this._bestScore(), target: def.target });
    if (def.boss) {
      this.ui.showBossBar("boss." + def.boss.id, def.boss.hp);
      this.ui.setBossBar(def.boss.hp, def.boss.hp);
      if (this.audio) this.audio.play("boss_roar");
    } else {
      this.ui.hideBossBar();
    }
    this.audio.playMusic(world.bgm);

    if (this.sdk) this.sdk.trackStart({ level: this.levelIndex });
  }

  _bestScore() {
    const b = this.save.bestOf(this.levelIndex);
    return b ? b.score : 0;
  }

  // ==================== 输入 ====================

  _bindInput() {
    const startBtn = document.getElementById("btn-start");
    if (startBtn) {
      startBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.beginCharge();
      });
      const up = (e) => {
        e.preventDefault();
        this.releaseCharge();
      };
      startBtn.addEventListener("pointerup", up);
      startBtn.addEventListener("pointerleave", up);
      startBtn.addEventListener("pointercancel", up);
    }
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        this.beginCharge();
      } else if (e.code === "KeyA" || e.code === "ArrowLeft") this.keys.left = true;
      else if (e.code === "KeyD" || e.code === "ArrowRight") this.keys.right = true;
      else if (e.code === "Escape") {
        if (this.state === "flight" || this.state === "ready" || this.state === "charging") this.pause();
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        this.releaseCharge();
      } else if (e.code === "KeyA" || e.code === "ArrowLeft") this.keys.left = false;
      else if (e.code === "KeyD" || e.code === "ArrowRight") this.keys.right = false;
    });
    // 触屏空中姿态按钮
    document.querySelectorAll("[data-touch]").forEach((b) => {
      const key = b.getAttribute("data-touch");
      const on = (e) => { e.preventDefault(); this.keys[key === "leanL" ? "left" : "right"] = true; };
      const off = (e) => { e.preventDefault(); this.keys[key === "leanL" ? "left" : "right"] = false; };
      b.addEventListener("pointerdown", on);
      b.addEventListener("pointerup", off);
      b.addEventListener("pointercancel", off);
      b.addEventListener("pointerleave", off);
    });
  }

  beginCharge() {
    if (this.state !== "ready") return;
    this.state = "charging";
    this.ui.setPhase("charging");
    this.charge = 0;
    if (this.view) this.view.setMood("charge");
    this.audio.play("ui_click", { volume: 0.3 });
    this.audio.startCharge();
  }

  releaseCharge() {
    if (this.state !== "charging") return;
    this.audio.stopCharge();
    this._launch();
  }

  // ==================== 发射 ====================

  _launch() {
    const def = LEVELS[this.levelIndex - 1];
    const world = GAME_CONFIG.worlds[def.world];
    const pose = POSES.find((p) => p.id === this.save.equipped("pose")) || POSES[0];
    const veh = VEHICLES.find((v) => v.id === this.save.equipped("vehicle")) || VEHICLES[0];
    const charge = Math.max(0.12, this.charge);
    const power = (LC.powerMin + charge * (LC.powerMax - LC.powerMin)) * veh.speed;
    const ang = ((LC.angleDeg + veh.angle) * Math.PI) / 180;
    const vx = Math.cos(ang) * power;
    const vy = Math.sin(ang) * power;
    const spin = LC.spinCharge * (0.4 + 0.6 * charge) * pose.spin;
    this.ragdoll.launch(vx, vy, spin, FRAME / PC.substeps);

    if (this.view) { this.view.setMood("scared"); this.view.pop(1.25); }
    this.state = "flight";
    this.ui.setPhase("flight");
    this.flightT = 0;
    this.settleT = 0;
    this.killT = 0;
    this.acc = 0;
    this.ui.setCharge(0);
    this.audio.play("launch");
    this.audio.play("whoosh");
    this.effects.burst(def.start.x + 0.5, def.start.y + 1, world.accent, 10, 1.2);
    this.shake = Math.max(this.shake, 0.25);
  }

  // ==================== 主更新 ====================

  /** 是否处于菜单族界面（state=idle 或菜单/地图/商店屏幕可见） */
  _inMenu() {
    if (this.state === "idle") return true;
    return !!(this.ui && this.ui.isMenuScreen && this.ui.isMenuScreen());
  }

  _update(dt) {
    if (this._inMenu()) {
      // 菜单：背景动画 + 相机缓慢漂移（让首页"活"起来）
      if (this.backdrop) this.backdrop.update(dt);
      this._menuT += dt;
      const t = this._menuT;
      const M = GAME_CONFIG.menu;
      this.camX = M.camX + Math.sin(t * 0.12) * 1.6;
      this.camY = M.camY + Math.sin(t * 0.19 + 1.2) * 0.5;
      this.camH = CAM.height + M.camHAdd;
      return;
    }
    // 慢镜头恢复
    if (this.slowMoT > 0) {
      this.slowMoT -= dt;
      if (this.slowMoT <= 0) this.timeScale = 1;
    } else {
      this.timeScale += (1 - this.timeScale) * 0.12;
    }
    const vdt = dt * this.timeScale;

    if (this.state === "charging") {
      this.charge = Math.min(1, this.charge + dt / LC.chargeTime);
      this.ui.setCharge(this.charge);
      this.audio.setCharge(this.charge);
      if (this.view) this.view.setCharge(this.charge);
      if (this.swarm) this.swarm.update(vdt);
    } else if (this.state === "flight" || this.state === "roundend") {
      // 固定 60Hz 物理累加器（慢镜头 = 累加变慢）
      this.acc = Math.min(this.acc + dt * this.timeScale, 0.1);
      while (this.acc >= FRAME) {
        this.acc -= FRAME;
        this._physicsFrame(FRAME);
        if (this.state !== "flight" && this.state !== "roundend") break;
      }
      if (this.swarm) this.swarm.update(vdt);
    } else if (this.state === "ready") {
      if (this.swarm) this.swarm.update(vdt);
      // 待机时也让关卡动起来：BOSS 站姿定位（否则瞄准时 BOSS 骨骼堆在原点不可见）
      // + 场景环境动画（电锯旋转 / 金币浮动 / 摆锤摆动）
      if (this.runtime) this.runtime.update(vdt, this.camX);
    }

    if (this.effects) this.effects.update(vdt);
    if (this.view && this.ragdoll) this.view.update(this.ragdoll, vdt);
    this._updateCamera(dt);
  }

  _restitutionBoost() {
    return this.save.equippedProps().includes("springs") ? 1.6 : 1;
  }

  /** 固定步长物理帧（flight / roundend 共用） */
  _physicsFrame(dt) {
    const def = LEVELS[this.levelIndex - 1];

    if (this.state === "roundend") {
      // 结算定格：布娃娃继续翻滚但不再计分
      this.ragdoll.restitutionBoost = this._restitutionBoost();
      this.ragdoll.step(dt, PC.gravity, PC, this.runtime.colliders);
      this.runtime.update(dt, this.camX);
      if (this.endLockT > 0) {
        this.endLockT -= dt;
        if (this.endLockT <= 0 && this.bossEndT < 0) {
          this.endLockT = -1;
          this._finishRound(false);
        }
      }
      if (this.bossEndT >= 0) {
        this.bossEndT -= dt;
        if (this.bossEndT < 0) this._finishRound(true);
      }
      return;
    }

    this.flightT += dt;

    // 空中姿态控制
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (dir !== 0) {
      this.ragdoll.lean(dir, dt, LC.leanForce, LC.leanFuel);
    }

    this.ragdoll.restitutionBoost = this._restitutionBoost();
    const impacts = this.ragdoll.step(dt, PC.gravity, PC, this.runtime.colliders);
    this._processImpacts(impacts);

    // BOSS 身体碰撞（玩家粒子 vs BOSS 粒子）
    if (this.runtime.bossRagdoll && !this.bossDead) {
      this._bossContacts(dt);
    }
    this.runtime.update(dt, this.camX);

    // 金币拾取
    const magnet = this.save.equippedProps().includes("magnet");
    const radius = magnet ? 1.9 : 0.75;
    const got = this.runtime.scenery.takeCoins(this.ragdoll.particles, radius);
    for (const c of got) {
      this.runCoins += GAME_CONFIG.economy.coinValue;
      this.audio.play("coin");
      this.effects.coinSpark(c.x, c.y);
      this.ui.setHud({ score: this.score, coins: this.save.coins + this.runCoins, best: this._bestScore(), target: def.target });
    }

    // 出界坠落
    const c0 = this.ragdoll.center();
    if (c0.y < PC.killY) {
      this.killT += dt;
      if (this.killT > 0.6) return this._endRound();
    }

    // 静止判定
    if (this.flightT > 1.0) {
      const speed = this.ragdoll.avgSpeed();
      if (speed < PC.settleSpeed) this.settleT += dt;
      else this.settleT = 0;
      if (this.settleT > PC.settleDelay) return this._endRound();
    }
    if (this.flightT > PC.maxRoundTime) return this._endRound();

    // BOSS 倒下后的延迟结算
    if (this.bossDead && this.bossEndT < 0) {
      this.bossEndT = 2.6;
      this.state = "roundend";
      this.ui.setPhase("result");
      this.runtime.unpinBoss();
      // BOSS 尸爆：全身肢解 + 血浆 + 血块四溅
      if (GO.enabled) {
        const ports = this.runtime.bossRagdoll.dismemberAll();
        const bx = this.runtime.def.boss.x;
        const by = this.runtime.def.boss.y + this.runtime.def.boss.scale;
        this.effects.blood(bx, by, GO.maxBlood, 0, 1);
        this.effects.gib(bx, by, GO.bossGibs || 16, -0.4, 0.9);
        this.effects.gib(bx, by, GO.bossGibs || 16, 0.4, 0.9);
        for (const p of ports) this.effects.splat(p.x, p.y);
      }
      this.effects.confetti(this.runtime.def.boss.x, this.runtime.def.boss.y + 4);
      this.audio.play("boss_die");
      this.ui.hideBossBar();
    }
  }

  // ==================== 伤害计分 ====================

  _processImpacts(impacts) {
    const def = LEVELS[this.levelIndex - 1];
    const isBossLevel = !!def.boss;
    const props = this.save.equippedProps();
    for (const ev of impacts) {
      // 炸弹触发（不依赖撞击速度）
      if (ev.type === "bomb") {
        this._triggerBomb(ev);
        continue;
      }
      if (ev.speed < SC.speedThreshold) continue;

      // BOSS 关：只有撞 BOSS 计分（碰撞在 _bossContacts 单独处理）
      if (isBossLevel) {
        this._impactFeedback(ev, 0);
        continue;
      }

      const base = Math.pow(Math.max(0, ev.speed - 2.2), 1.35) * SC.basePower;
      let mult = ev.part === "head" ? SC.headMult : ev.part === "limb" ? SC.limbMult : 1;
      if (ev.part === "head" && props.includes("helmet")) mult *= 1.5;
      const dmg = Math.round(base * mult * (ev.mult || 1));
      if (dmg <= 0) continue;
      this._applyDamage(dmg, ev.x, ev.y, ev);
    }
  }

  _triggerBomb(ev) {
    // 从 scenery 找到被撞的炸弹（通过事件位置匹配）
    const pos = this.runtime.scenery.takeBombAt(ev.x, ev.y);
    if (!pos) return;
    this.audio.play("explosion");
    this.effects.explosion(pos.x, pos.y);
    this._gore(SC.bombDamage, pos.x, pos.y, { nx: 0, ny: 0.85 });
    this.shake = Math.max(this.shake, 0.9);
    this.ragdoll.blast(pos.x, pos.y, 5.2, 15);
    if (!LEVELS[this.levelIndex - 1].boss) {
      this._applyDamage(SC.bombDamage, pos.x, pos.y, { part: "body", type: "bomb", mult: 1 });
    }
  }

  _applyDamage(dmg, x, y, ev) {
    const def = LEVELS[this.levelIndex - 1];
    this.score += dmg;
    this.ui.setHud({ score: this.score, coins: this.save.coins + this.runCoins, best: this._bestScore(), target: def.target });
    this._impactFeedback(ev, dmg);
    // 挨揍表情：X 眼 + 张嘴 0.45s（之后回到吓惨）
    if (this.view) this.view.setMood("hurt", 0.45);

    const sx = this._worldToScreenX(x);
    const sy = this._worldToScreenY(y);
    this.ui.popup(sx, sy, "+" + dmg, dmg >= 500 ? "big" : dmg >= 220 ? "mid" : "");
    this._gore(dmg, x, y, ev);
    // 肢离破碎：超重击断肢（先判定，横幅与血浆以断口为准）
    this._dismember(dmg, x, y, ev);
    this.effects.burst(x, y, ev.type === "spike" ? 0xd8dee6 : 0xffc53d, Math.min(16, 4 + dmg / 90), Math.min(2, 0.6 + dmg / 420));
    this.effects.dust(x, y, 4);
    this.shake = Math.max(this.shake, Math.min(1, dmg / 900));

    if (dmg >= SC.bigHitSlowMo) {
      this.slowMoT = SC.slowMoTime;
      this.timeScale = SC.slowMoScale;
      this.audio.play("crack");
      this.ui.showBanner("", this.i18n.t("banner.devastation"), "");
    } else if (dmg >= SC.unstoppableAt) {
      this.ui.showBanner("", this.i18n.t("banner.unstoppable"), "");
    } else if (dmg >= SC.ouchAt) {
      this.ui.showBanner("", this.i18n.t("banner.ouch"), "");
    }
  }

  /**
   * 血腥效果：伤害够高/速度够快时喷血浆（血条+血滴+血雾+血点），
   * 重度撞击在地面留血渍，超重击触发肢离破碎。
   * 方向取撞击法线（血沿离开表面方向飞溅）
   */
  _gore(dmg, x, y, ev) {
    if (!GO.enabled) return;
    if (dmg < GO.minDamage && (!ev || ev.speed < GO.minSpeed)) return;
    const dx = ev && ev.nx !== undefined ? ev.nx : 0;
    const dy = ev && ev.ny !== undefined ? ev.ny : 0.6;
    const n = Math.min(GO.maxBlood, dmg * GO.bloodPerDamage + 3);
    this.effects.blood(x, y, n, dx, dy);
    if (dmg >= GO.splatAt) {
      this.effects.splat(x, y);
      if (dmg >= GO.splatAt * 2) this.effects.splat(x + 0.4, y); // 大伤害双重血渍
    }
  }

  /**
   * 肢离破碎：单次重击把对应肢体炸飞（约束断裂 + 血肉色 + 血块 + 血浆）
   * @returns 是否发生肢解
   */
  _dismember(dmg, x, y, ev) {
    if (!GO.enabled || dmg < GO.dismemberAt) return false;
    if (this.dismemberCount >= (GO.maxDismember || 2)) return false;
    // 按受击部位选肢体：四肢中击断四肢，头部重击断头，躯干重击随机断四肢
    let group = null;
    if (ev && ev.part === "head") group = "head";
    else if (ev && ev.part === "limb") group = Math.random() < 0.5 ? "armL" : "armR";
    else group = ["legL", "legR", "armL", "armR"][Math.floor(Math.random() * 4)];
    if (this.ragdoll.isBroken && this.ragdoll.isBroken(group)) return false;
    const port = this.ragdoll.dismember(group);
    if (!port) return false;
    this.dismemberCount++;
    this.view.applyDismember(group);
    // 断口：大量血浆 + 血块 + 慢镜头 + 横幅
    this.effects.blood(port.x, port.y, GO.maxBlood, x - port.x, y - port.y);
    this.effects.gib(port.x, port.y, GO.gibsPerDismember || 9, x - port.x, y - port.y);
    this.effects.splat(port.x, port.y);
    this.audio.play("crack");
    this.slowMoT = SC.slowMoTime;
    this.timeScale = SC.slowMoScale;
    this.shake = Math.max(this.shake, 1);
    this.ui.showBanner("", this.i18n.t("banner.dismember"), "");
    return true;
  }

  _impactFeedback(ev, dmg) {
    if (ev.type === "spike") this.audio.play("spike");
    else if (ev.type === "saw") this.audio.play("saw");
    else if (ev.type === "hammer" || ev.type === "ground") this.audio.play("thud");
    if (this.swarm) this.swarm.excite(Math.min(1, (dmg || ev.speed * 20) / 700));
  }

  // ==================== BOSS 接触 ====================

  _bossContacts(dt) {
    const bossRag = this.runtime.bossRagdoll;
    if (!bossRag) return;
    const def = LEVELS[this.levelIndex - 1];
    const props = this.save.equippedProps();
    // BOSS 命中盒：以 BOSS 所在列为中心的窄高立柱（覆盖 40° 弹道顶点区）
    const hw = 1.2;                          // 半宽（贴合可见 BOSS 身位）
    const y0 = def.boss.y - 1.0;             // 盒底（略低于地面）
    const y1 = def.boss.y + def.boss.scale * 1.8; // 盒顶（高于弹道顶点）
    this._bossCd -= dt;
    let best = null, bestReal = 0, bnx = 0, bny = 0;
    for (const p of this.ragdoll.particles) {
      // AABB 最近点 + 穿透深度（取最小穿透轴作为推出方向）
      const cx = Math.max(def.boss.x - hw, Math.min(p.x, def.boss.x + hw));
      const cy = Math.max(y0, Math.min(p.y, y1));
      const dx = p.x - cx, dy = p.y - cy;
      const inside = (p.x > def.boss.x - hw && p.x < def.boss.x + hw && p.y > y0 && p.y < y1);
      if (!inside) continue;
      // 在盒内：找最近边界作为推出面
      const dl = p.x - (def.boss.x - hw), dr = (def.boss.x + hw) - p.x;
      const db = p.y - y0, dt2 = y1 - p.y;
      const m = Math.min(dl, dr, db, dt2);
      let nx, ny, depth;
      if (m === dl) { nx = -1; ny = 0; depth = dl + p.r; }
      else if (m === dr) { nx = 1; ny = 0; depth = dr + p.r; }
      else if (m === db) { nx = 0; ny = -1; depth = db + p.r; }
      else { nx = 0; ny = 1; depth = dt2 + p.r; }
      // 接近速度必须用「推出前」的位移计算，否则大位移会把符号翻反
      const pvx = p.x - p.px, pvy = p.y - p.py;
      const vn = pvx * nx + pvy * ny;
      const realV = -vn / (this.ragdoll.sdt || (1 / 240));
      if (!p.pin) { p.x += nx * depth; p.y += ny * depth; }
      if (vn < 0 && realV > SC.speedThreshold && realV > bestReal) {
        bestReal = realV; best = p; bnx = nx; bny = ny;
      }
    }
    if (best && this._bossCd <= 0) {
      const base = Math.pow(Math.max(0, bestReal - 2.2), 1.35) * SC.basePower;
      let mult = best.part === "head" ? SC.headMult : best.part === "limb" ? SC.limbMult : 1.15;
      if (best.part === "head" && props.includes("helmet")) mult *= 1.5;
      const dmg = Math.round(base * mult);
      if (dmg > 0) {
        const real = this.runtime.bossView.hit(dmg);
        if (real > 0) {
          this.score += real;
          this.audio.play("boss_hurt");
          this.effects.burst(best.x, best.y, 0xff6a5c, 10, 1.4);
          this._gore(real, best.x, best.y, { nx: bnx, ny: bny, speed: bestReal });
          this.ui.popup(this._worldToScreenX(best.x), this._worldToScreenY(best.y), "+" + real, real >= 500 ? "big" : "mid");
          this.ui.setBossBar(this.runtime.bossView.hp, this.runtime.bossView.maxHp);
          this.ui.setHud({ score: this.score, coins: this.save.coins + this.runCoins, best: this._bestScore(), target: def.target });
          this.shake = Math.max(this.shake, Math.min(1, real / 900));
          this._bossCd = 0.14;
          if (this.view) this.view.setMood("hurt", 0.45);
          if (this.runtime.bossView.dead) this.bossDead = true;
        }
      }
    }
  }

  // ==================== 回合结束与结算 ====================

  _endRound() {
    if (this.state !== "flight") return;
    this.state = "roundend";
    // 躺平：晕眩表情（X 眼 + 吐舌 + 星星环绕）
    if (this.view) this.view.setMood("dizzy");
    this.ui.setPhase("result");
    this.endLockT = 0.7;
  }

  _finishRound(forceCleared) {
    if (this.finished) return;
    this.finished = true;
    const def = LEVELS[this.levelIndex - 1];
    const isBoss = !!def.boss;
    const cleared = forceCleared || this.score >= def.target;
    let stars = 0;
    if (cleared) {
      const ratio = this.score / def.target;
      const th = isBoss ? [1, 1.25, 1.5] : GAME_CONFIG.stars;
      stars = ratio >= th[2] ? 3 : ratio >= th[1] ? 2 : 1;
    }
    const eco = GAME_CONFIG.economy;
    const prevBest = this.save.bestOf(this.levelIndex);
    const firstClear = cleared && !(prevBest && prevBest.cleared);
    const coinsEarned = Math.floor(this.score * eco.perDamage) + this.runCoins + (firstClear ? eco.firstClearBonus : 0);
    const rec = this.save.recordRound(this.levelIndex, { cleared, stars, score: this.score, coins: coinsEarned });
    this.save.addCoins(coinsEarned);
    this.lastResult = {
      win: cleared,
      stars,
      score: this.score,
      coins: coinsEarned,
      best: this._bestScore(),
      newBest: rec.newBest && this.score > 0,
      hasNext: this.levelIndex < LEVELS.length,
      unlockedNew: rec.unlockedNew
    };

    if (cleared) {
      this.audio.play("win");
      this.effects.confetti(this.ragdoll.center().x, this.ragdoll.center().y + 2);
      this.ads.onLevelCleared();
    } else {
      this.audio.play("fail");
    }

    // SDK 埋点 + 结算
    if (this.sdk) {
      if (cleared) this.sdk.trackWin({ level: this.levelIndex, score: this.score, coins: coinsEarned });
      else this.sdk.trackFail({ level: this.levelIndex, score: this.score });
    }

    this._showResultWithAd();
  }

  async _showResultWithAd() {
    // 每 3 关一次插屏（若广告开启）
    try {
      if (this.ads.canShow("stageClear")) await this.ads.showInterstitial("stageClear");
    } catch (e) { /* 忽略广告失败 */ }
    if (!this.lastResult) return;
    this.ui.showResult(this.lastResult, this.ads.canShow("doubleCoins"));
  }

  /** 结算页"金币翻倍"激励视频 */
  async doubleCoins() {
    const granted = await this.ads.showRewarded("doubleCoins");
    if (granted && this.lastResult) {
      this.save.addCoins(this.lastResult.coins);
      this.lastResult.coins *= 2;
      this.ui.showResult({ ...this.lastResult, coins: this.lastResult.coins, doubled: true }, false);
      this.ui.toast(this.i18n.t("shop.bought"));
    }
    return granted;
  }

  // ==================== 购买 ====================

  _buy(cat, id) {
    const res = this.save.buy(cat, id);
    if (res.ok) {
      this.ui.toast(this.i18n.t(res.owned ? "shop.equipping" : "shop.bought"));
      if (cat === "skin" && this.view) {
        const skin = SKINS.find((s) => s.id === id);
        if (skin) this.view.setColors(skin.body, skin.line);
      }
    } else {
      this.ui.toast(this.i18n.t("shop.poor"));
    }
    this.ui.showShop(this.ui.activeTab || "pose");
    return res.ok;
  }

  // ==================== 相机 ====================

  _updateCamera(dt) {
    if (!this.ragdoll) return;
    const c = this.ragdoll.center();
    const head = this.ragdoll.particles[0];
    // 头部真实速度（米/秒）：最后一个子步位移 ÷ 子步时长
    const sdt = this.ragdoll.sdt || (1 / 240);
    const hvx = (head.x - head.px) / sdt;
    const hvy = (head.y - head.py) / sdt;
    // EMA 低通滤波：避免逐帧噪声导致相机目标点抖动（符号翻转/视口缩放抖）
    const k = 1 - Math.exp(-dt * 9);
    this._camVX += (hvx - this._camVX) * k;
    this._camVY += (hvy - this._camVY) * k;
    const speed = Math.min(1, Math.hypot(this._camVX, this._camVY) / 14);
    const targetH = CAM.height + speed * 3.6;
    this.camH += (targetH - this.camH) * 0.06;
    // 前伸方向：仅在有显著水平移动时启用，并用 EMA 方向（落地滚动时不再逐帧翻转）
    const vxSign = Math.abs(this._camVX) > 1.2 ? Math.sign(this._camVX) : 0;
    const look = CAM.lookAhead * (0.4 + speed) * vxSign;
    this.camX += (c.x + look - this.camX) * CAM.stiffness * 3;
    // 纵向跟随：EMA 质心高度 + 软下限（阈值附近不再跳变）
    this._camCY += (c.y - this._camCY) * k;
    const targetY = Math.max(this._camCY + 1.2, 3.2);
    this.camY += (targetY - this.camY) * CAM.stiffness * 3;
    // 震屏：指数衰减 + 幅度限幅（撞击冲击，不持续抖）
    if (this.shake > 0) this.shake = Math.max(0, this.shake * Math.exp(-CAM.shakeDecay * dt));
    const sh = Math.min(0.42, this.shake * this.shake * 0.5);
    this.shakeX = (Math.random() - 0.5) * sh;
    this.shakeY = (Math.random() - 0.5) * sh;
  }

  _worldToScreenX(x) {
    const scale = this.vh / this.camH;
    return this.vw / 2 + (x - this.camX) * scale;
  }

  _worldToScreenY(y) {
    const scale = this.vh / this.camH;
    return this.vh / 2 - (y - this.camY) * scale;
  }

  // ==================== 渲染 ====================

  _render() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const cam = this._cam();

    if (this._inMenu() && this.backdrop) {
      this.backdrop.draw(ctx, cam, this.vw, this.vh);
      return;
    }

    if (!this.runtime) {
      // 空场景兜底：天空色清屏
      ctx.fillStyle = "#" + (GAME_CONFIG.worlds[0].skyBottom | 0).toString(16).padStart(6, "0");
      ctx.fillRect(0, 0, this.vw, this.vh);
      return;
    }

    this.runtime.scenery.draw(ctx, cam, this.vw, this.vh);
    if (this.swarm) this.swarm.draw(ctx, cam);
    if (this.effects) this.effects.drawUnder(ctx, cam);
    if (this.runtime.bossView) this.runtime.bossView.view.draw(ctx, cam);
    if (this.view) this.view.draw(ctx, cam);
    if (this.effects) this.effects.drawOver(ctx, cam);
  }

  // ==================== 暂停 ====================

  pause() {
    if (this.state === "flight" || this.state === "ready" || this.state === "charging") {
      this._pausedFrom = this.state;
      if (this.state === "charging") this.audio.stopCharge();
      this.state = "paused";
      this.ui.showPause();
    }
  }

  resume() {
    if (this.state === "paused") {
      this.state = this._pausedFrom || "ready";
      this.ui.hidePause();
    }
  }

  // ==================== 调试接口（无头测试用） ====================

  getState() {
    return {
      state: this.state,
      level: this.levelIndex,
      score: this.score,
      charge: this.charge,
      coins: this.save.coins,
      bossHp: this.runtime && this.runtime.bossView ? this.runtime.bossView.hp : null
    };
  }
}
