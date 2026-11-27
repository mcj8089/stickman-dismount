import { Scenery } from "../art/scenery.js";
import { Ragdoll } from "./physics.js";
import { BossView } from "../art/enemy.js";

/**
 * 关卡运行时：场景数据 + BOSS 布娃娃（钉死双脚，受击会晃，倒下时解除固定）
 */
export class LevelRuntime {
  constructor(def, world) {
    this.def = def;
    this.scenery = new Scenery(def, world);
    this.bossRagdoll = null;
    this.bossView = null;
    if (def.boss) {
      const b = def.boss;
      this.bossRagdoll = new Ragdoll("classic", b.scale);
      this.bossRagdoll.place(b.x, b.y + 0.05);
      // 钉住头/胸/胯/双脚：躯干刚性站立，仅四肢可晃；死亡时全部解除
      this.bossRagdoll.particles[0].pin = true;
      this.bossRagdoll.particles[1].pin = true;
      this.bossRagdoll.particles[2].pin = true;
      this.bossRagdoll.particles[8].pin = true;
      this.bossRagdoll.particles[10].pin = true;
      this.bossView = new BossView(b);
    }
  }

  get colliders() {
    return this.scenery.colliders;
  }

  get coins() {
    return this.scenery.coins;
  }

  unpinBoss() {
    if (!this.bossRagdoll) return;
    for (const p of this.bossRagdoll.particles) p.pin = false;
    this.bossRagdoll.blast(this.def.boss.x, this.def.boss.y + 2, 8, 10);
  }

  update(dt, camX) {
    this.scenery.update(dt, camX);
    if (this.bossRagdoll && this.bossView) {
      this.bossRagdoll.step(dt, 30, { substeps: 3, iterations: 5, drag: 0.996, groundFriction: 0.6, restitution: 0.1, recordSpeed: 1e9 }, this.scenery.colliders);
      this.bossView.update(this.bossRagdoll, dt);
    }
  }

  dispose() {
    this.bossView && this.bossView.dispose();
    this.scenery.dispose();
  }
}
