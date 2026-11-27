import { GAME_CONFIG, SKINS, POSES, VEHICLES, PROPS } from "../../config/game.config.js";

const CATALOGS = { skin: SKINS, pose: POSES, vehicle: VEHICLES, prop: PROPS };

function freshData() {
  return {
    v: 1,
    unlocked: 1,
    coins: 0,
    owned: { skin: ["classic"], pose: ["classic"], vehicle: ["none"], prop: [] },
    equipped: { skin: "classic", pose: "classic", vehicle: "none", prop: [] },
    best: {},
    name: ""
  };
}

/**
 * 本地进度存档（一个 localStorage key 管全部）：
 *   best[levelId] = { cleared, stars, score, coins }
 *   owned/equipped 按品类（skin/pose/vehicle/prop）管理
 */
export class SaveData {
  constructor(totalLevels) {
    this.totalLevels = totalLevels || 16;
    this.data = freshData();
    this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(GAME_CONFIG.storageKey);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (!p || typeof p !== "object") return;
      const d = freshData();
      d.unlocked = Math.max(1, Math.min(this.totalLevels, Number(p.unlocked) || 1));
      d.coins = Math.max(0, Math.min(1e9, Math.floor(Number(p.coins) || 0)));
      d.name = String(p.name || "").slice(0, 24);
      for (const cat of Object.keys(CATALOGS)) {
        const list = CATALOGS[cat];
        if (Array.isArray(p.owned && p.owned[cat])) {
          d.owned[cat] = p.owned[cat].filter((id) => list.some((it) => it.id === id));
        }
        if (!d.owned[cat].length) d.owned[cat] = freshData().owned[cat];
        if (cat !== "prop") {
          const eq = p.equipped && p.equipped[cat];
          d.equipped[cat] = d.owned[cat].includes(eq) ? eq : d.owned[cat][0];
        }
      }
      if (Array.isArray(p.equipped && p.equipped.prop)) {
        d.equipped.prop = p.equipped.prop.filter((id) => PROPS.some((x) => x.id === id));
      }
      if (p.best && typeof p.best === "object") {
        for (const key of Object.keys(p.best)) {
          const b = p.best[key];
          if (!b || typeof b !== "object") continue;
          d.best[key] = {
            cleared: !!b.cleared,
            stars: Math.max(0, Math.min(3, Number(b.stars) || 0)),
            score: Math.max(0, Number(b.score) || 0),
            coins: Math.max(0, Number(b.coins) || 0)
          };
        }
      }
      this.data = d;
    } catch (e) {
      console.warn("[Save] 存档读取失败，使用全新存档", e);
    }
  }

  persist() {
    try {
      localStorage.setItem(GAME_CONFIG.storageKey, JSON.stringify(this.data));
    } catch (e) {
      console.warn("[Save] 存档写入失败", e);
    }
  }

  get unlocked() { return this.data.unlocked; }
  get coins() { return this.data.coins; }
  get name() { return this.data.name; }
  setName(n) { this.data.name = String(n || "").slice(0, 24); this.persist(); }

  owned(cat) { return this.data.owned[cat] || []; }
  equipped(cat) { return this.data.equipped[cat]; }
  equippedProps() { return this.data.equipped.prop || []; }
  isEquipped(cat, id) {
    return cat === "prop" ? this.equippedProps().includes(id) : this.equipped(cat) === id;
  }

  addCoins(amount) {
    const n = Math.floor(amount);
    if (n <= 0) return this.data.coins;
    this.data.coins = Math.min(1e9, this.data.coins + n);
    this.persist();
    return this.data.coins;
  }

  /** 购买任意品类物品；prop 类买完自动装备（互斥单件） */
  buy(cat, id) {
    const item = CATALOGS[cat].find((it) => it.id === id);
    if (!item) return { ok: false, reason: "unknown" };
    if (this.owned(cat).includes(id)) return { ok: true, owned: true };
    if (this.data.coins < item.price) return { ok: false, reason: "poor" };
    this.data.coins -= item.price;
    this.data.owned[cat].push(id);
    if (cat !== "prop") this.data.equipped[cat] = id;
    else this.data.equipped.prop = [id];
    this.persist();
    return { ok: true, owned: false };
  }

  toggleProp(id) {
    const list = this.data.equipped.prop;
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
    this.persist();
    return i < 0;
  }

  bestOf(levelId) { return this.data.best[levelId] || null; }

  recordRound(levelId, result) {
    const prev = this.data.best[levelId];
    const entry = {
      cleared: (prev && prev.cleared) || !!result.cleared,
      stars: Math.max(prev ? prev.stars : 0, result.stars || 0),
      score: Math.max(prev ? prev.score : 0, result.score || 0),
      coins: Math.max(prev ? prev.coins : 0, result.coins || 0)
    };
    this.data.best[levelId] = entry;
    let unlockedNew = false;
    if (result.cleared) {
      const next = Math.min(this.totalLevels, levelId + 1);
      if (next > this.data.unlocked && levelId < this.totalLevels) unlockedNew = true;
      this.data.unlocked = Math.max(this.data.unlocked, next);
    }
    this.persist();
    return { unlockedNew, newBest: !prev || result.score > prev.score };
  }

  stats() {
    let stars = 0, cleared = 0;
    for (const key of Object.keys(this.data.best)) {
      const b = this.data.best[key];
      if (!b.cleared) continue;
      cleared += 1;
      stars += b.stars || 0;
    }
    return { stars, cleared, unlocked: this.data.unlocked, coins: this.data.coins, maxStars: this.totalLevels * 3 };
  }
}
