import { RagdollView } from "./ragdoll.js";

/**
 * BOSS 视图（Canvas 2D）：大号火柴人 + 怒目表情 + 受击闪白 + 震屏晃动。
 * 血条由 DOM HUD 负责，这里只管形象与受击反馈。
 */
export class BossView {
  constructor(bossDef) {
    this.def = bossDef;
    this.hp = bossDef.hp;
    this.maxHp = bossDef.hp;
    this.dead = false;
    this.flash = 0;
    this.shakeT = 0;
    this.view = new RagdollView({
      body: 0x8c2f36,
      line: 0x2a0d10,
      angry: true
    });
  }

  setVisible(v) {
    this.view.setVisible(v);
  }

  /** 玩家撞击命中 BOSS：返回实际扣血 */
  hit(dmg) {
    if (this.dead) return 0;
    const real = Math.min(this.hp, Math.round(dmg));
    this.hp -= real;
    this.flash = 0.16;
    this.shakeT = 0.22;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
    }
    return real;
  }

  update(ragdoll, dt) {
    this.view.update(ragdoll, dt);
    if (this.flash > 0) {
      this.flash -= dt;
      const k = Math.max(0, this.flash / 0.16);
      this.view.flash = k;   // 受击闪白：主体色插值到白
    } else {
      this.view.flash = 0;
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / 0.22);
      this.view.offsetX = (Math.random() - 0.5) * 0.3 * k;
    } else {
      this.view.offsetX = 0;
    }
  }

  dispose() {
    /* Canvas 模式无需释放 */
  }
}
