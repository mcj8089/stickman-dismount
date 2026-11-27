/**
 * DOM 界面：开屏加载 / 主菜单 / 关卡地图 / 升级实验室 / HUD（蓄力环/飘分/BOSS血条）/ 暂停 / 结算 / 分享 / 域名锁
 * 全部界面通过 class "hidden" 切换；语言由 data-i18n 属性驱动。
 */
import { SKINS, POSES, VEHICLES, PROPS } from "../../config/game.config.js";
import { LEVELS } from "../../config/levels.js";

const $ = (sel) => document.querySelector(sel);

const RING_C = 339.3; // 蓄力环周长（r=54）

/** 各品类条目图标 */
const EMOJI = {
  pose: { classic: "🧍", cannon: "⚪", superman: "🦸", spread: "🫸", handstand: "🙃" },
  vehicle: { none: "👟", cart: "🛒", rocket: "🚀", cannon: "💣" },
  prop: { helmet: "⛑️", springs: "🦶", magnet: "🧲" }
};

/** 社媒分享链接（FB/Reddit 走分享意图；IG/YT/TikTok 复制文案后打开站点） */
const SHARE_URLS = {
  fb: (t, u) => "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(u) + "&quote=" + encodeURIComponent(t),
  rd: (t, u) => "https://www.reddit.com/submit?url=" + encodeURIComponent(u) + "&title=" + encodeURIComponent(t),
  ig: () => "https://www.instagram.com/",
  yt: () => "https://www.youtube.com/",
  tt: () => "https://www.tiktok.com/upload"
};

export class UI {
  constructor(ctx) {
    this.i18n = ctx.i18n;
    this.audio = ctx.audio;
    this.assets = ctx.assets;
    this.saveBinds = null;
    this._toastT = null;
    this._bannerT = null;
    this.levelIndex = 1;
    this.activeTab = "pose";

    // 回调（由 Game 绑定）
    this.onPlay = null;
    this.onLevels = null;
    this.onShop = null;
    this.onBack = null;
    this.onSound = null;
    this.onPause = null;
    this.onResume = null;
    this.onRestart = null;
    this.onMenu = null;
    this.onNext = null;
    this.onBuy = null;
    this.onToggleProp = null;

    this._bind();
  }

  _bind() {
    const on = (sel, fn) => {
      const el = $(sel);
      if (el) el.addEventListener("click", () => {
        if (this.audio) this.audio.play("ui_click");
        fn();
      });
    };

    on("#btn-play", () => {
      const next = this.saveBinds ? Math.min(LEVELS.length, this.saveBinds.statsFn().unlocked) : 1;
      if (this.onPlay) this.onPlay(next);
    });
    on("#btn-levels", () => this.onLevels && this.onLevels());
    on("#btn-shop", () => this.onShop && this.onShop("pose"));
    on("#btn-sound", () => this.onSound && this.onSound());
    on("#btn-levels-back", () => this.onBack && this.onBack());
    on("#btn-shop-back", () => this.onBack && this.onBack());
    on("#btn-pause", () => this.onPause && this.onPause());
    on("#btn-resume", () => this.onResume && this.onResume());
    on("#btn-pause-restart", () => this.onRestart && this.onRestart());
    on("#btn-pause-map", () => this.onMenu && this.onMenu());
    on("#btn-pause-sound", () => this.onSound && this.onSound());
    on("#btn-result-next", () => this.onNext && this.onNext());
    on("#btn-result-retry", () => this.onRestart && this.onRestart());
    on("#btn-result-map", () => this.onMenu && this.onMenu());
    on("#btn-copy-link", () => this._copyLink());
    on("#btn-double", () => this.onDouble && this.onDouble());

    // 分享按钮
    document.querySelectorAll("[data-share]").forEach((b) => {
      b.addEventListener("click", () => this._share(b.getAttribute("data-share")));
    });

    // 关卡地图格子
    const grid = $("#levels-grid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const tile = e.target.closest("[data-level]");
        if (!tile || tile.classList.contains("locked")) return;
        if (this.audio) this.audio.play("ui_click");
        if (this.onPlay) this.onPlay(Number(tile.getAttribute("data-level")));
      });
    }

    // 功能坞 → 升级实验室
    document.querySelectorAll("[data-shop]").forEach((b) => {
      b.addEventListener("click", () => {
        if (this.audio) this.audio.play("ui_click");
        if (this.onShop) this.onShop(b.getAttribute("data-shop"));
      });
    });

    // 升级实验室标签页 + 卡片按钮
    document.querySelectorAll(".shop-tab").forEach((b) => {
      b.addEventListener("click", () => {
        if (this.audio) this.audio.play("ui_click");
        this.showShop(b.getAttribute("data-tab"));
      });
    });
    const sg = $("#shop-grid");
    if (sg) {
      sg.addEventListener("click", (e) => {
        const card = e.target.closest("[data-item]");
        const btn = e.target.closest("button");
        if (!card || !btn) return;
        const cat = card.getAttribute("data-cat");
        const id = card.getAttribute("data-item");
        if (btn.classList.contains("buy")) this.onBuy && this.onBuy(cat, id);
        else if (btn.classList.contains("equip")) {
          if (cat === "prop") this.onToggleProp && this.onToggleProp(id);
          else if (this.onBuy) this.onBuy(cat, id);
        }
      });
    }
  }

  // ==================== 显示切换 ====================

  _show(sel) { $(sel).classList.remove("hidden"); }
  _hide(sel) { $(sel).classList.add("hidden"); }
  _hideAllScreens() {
    document.querySelectorAll(".screen").forEach((s) => s.classList.add("hidden"));
  }

  showLoading() {
    this._hideAllScreens();
    this._show("#screen-loading");
    this._hide("#hud");
  }

  setLoadingProgress(p) {
    const el = $("#load-fill");
    if (el) el.style.width = Math.round(Math.min(1, Math.max(0, p)) * 100) + "%";
  }

  showLock() {
    this._hideAllScreens();
    this._show("#screen-lock");
  }

  setLockCountdown(ms) {
    const el = $("#lock-count");
    if (el) el.textContent = Math.ceil(ms / 1000);
  }

  showMenu() {
    this._hideAllScreens();
    this._show("#screen-menu");
    this._hide("#hud");
    this.refreshMenuStats();
  }

  /** 当前是否处于菜单族界面（菜单/地图/商店）——引擎据此切换背景场景 */
  isMenuScreen() {
    for (const id of ["#screen-menu", "#screen-levels", "#screen-shop"]) {
      const el = document.querySelector(id);
      if (el && !el.classList.contains("hidden")) return true;
    }
    return false;
  }

  refreshMenuStats() {
    if (!this.saveBinds) return;
    const s = this.saveBinds.statsFn();
    let best = 0;
    for (let i = 1; i <= LEVELS.length; i++) {
      const b = this.saveBinds.bestOf(i);
      if (b && b.score > best) best = b.score;
    }
    $("#stat-best").textContent = best;
    $("#stat-coins").textContent = s.coins;
    $("#stat-cleared").textContent = s.cleared + "/" + LEVELS.length;
    const btn = $("#btn-play .btn-sub");
    if (btn) btn.textContent = this.i18n.t("menu.next", { n: Math.min(LEVELS.length, s.unlocked) });
  }

  showLevels() {
    this._hideAllScreens();
    this._show("#screen-levels");
    this._renderLevels();
  }

  showShop(tab) {
    this.activeTab = tab || this.activeTab;
    this._hideAllScreens();
    this._show("#screen-shop");
    this._renderShop();
  }

  showPlay() {
    this._hideAllScreens();
    this._show("#hud");
    this.setPhase("ready");
  }

  setPhase(phase) {
    this._phase = phase;
    const tap = $("#tap-hold");
    const air = $("#air-controls");
    if (tap) tap.classList.toggle("hidden", phase !== "ready");
    if (air) air.classList.toggle("hidden", phase !== "flight");
  }

  showPause() { this._show("#screen-pause"); }
  hidePause() { this._hide("#screen-pause"); }

  // ==================== HUD ====================

  setStageLabel(index) {
    this.levelIndex = index;
    const def = LEVELS[index - 1];
    const label = "#" + index + (def.boss ? " · " + this.i18n.t("boss." + def.boss.id) : "");
    $("#hud-level-name").textContent = label;
  }

  setHud(h) {
    $("#hud-score").textContent = h.score;
    $("#hud-coins").textContent = h.coins;
    $("#hud-best").textContent = h.best;
    const def = LEVELS[this.levelIndex - 1];
    const pct = def && def.target ? Math.min(100, (h.score / def.target) * 100) : 0;
    const fill = $("#hud-progress-fill");
    if (fill) fill.style.width = pct + "%";
  }

  /** 蓄力环 0~1 */
  setCharge(k) {
    const ring = $("#ring-fill");
    if (ring) ring.style.strokeDashoffset = String(RING_C * (1 - Math.min(1, Math.max(0, k))));
  }

  showBanner(_kicker, title, _sub) {
    $("#banner-title").textContent = title;
    const el = $("#banner");
    el.classList.remove("hidden");
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => el.classList.add("hidden"), 1700);
  }

  showBossBar(nameKey, total) {
    $("#boss-bar").classList.remove("hidden");
    $("#hud-progress").classList.add("hidden");
    $("#boss-name").textContent = this.i18n.t("hud.boss") + " · " + this.i18n.t(nameKey);
    this._bossTotal = total;
  }

  setBossBar(remain, total) {
    const pct = Math.max(0, Math.min(1, remain / (total || 1)));
    $("#boss-fill").style.width = Math.round(pct * 100) + "%";
  }

  hideBossBar() {
    $("#boss-bar").classList.add("hidden");
    $("#hud-progress").classList.remove("hidden");
  }

  /** 世界坐标飘分（engine 已投影为屏幕坐标） */
  popup(x, y, text, cls) {
    const wrap = $("#popups");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "score-pop" + (cls ? " " + cls : "");
    el.textContent = text;
    el.style.left = x + "px";
    el.style.top = y + "px";
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.add("hidden"), 1700);
  }

  setSoundLabel(muted) {
    const label = muted ? "🔇" : "🔊";
    for (const id of ["#btn-sound", "#btn-pause-sound"]) {
      const el = $(id + " .icon");
      if (el) el.textContent = label;
    }
  }

  // ==================== 关卡地图 ====================

  _renderLevels() {
    if (!this.saveBinds) return;
    const grid = $("#levels-grid");
    grid.innerHTML = "";
    for (let i = 1; i <= LEVELS.length; i++) {
      const def = LEVELS[i - 1];
      const best = this.saveBinds.bestOf(i);
      const cleared = best && best.cleared;
      const locked = i > this.saveBinds.statsFn().unlocked;
      const world = def.world;
      const tile = document.createElement("button");
      tile.className = "level-tile" + (locked ? " locked" : "") + (cleared ? " cleared" : "") + (def.boss ? " boss" : "");
      tile.setAttribute("data-level", i);
      const stars = cleared ? "★".repeat(best.stars) + "☆".repeat(3 - best.stars) : "";
      tile.innerHTML =
        '<div class="tile-world w' + (world + 1) + '"></div>' +
        '<div class="tile-num">' + (def.boss ? "👑" : i) + "</div>" +
        '<div class="tile-name">' + (def.boss ? this.i18n.t("boss." + def.boss.id) : "#" + i) + "</div>" +
        '<div class="tile-stars">' + (locked ? "🔒 " + this.i18n.t("levels.locked") : stars || "· · ·") + "</div>" +
        (cleared && best.score ? '<div class="tile-best">' + this.i18n.t("levels.best", { s: best.score }) + "</div>" : "");
      grid.appendChild(tile);
    }
  }

  // ==================== 升级实验室 ====================

  _renderShop() {
    if (!this.saveBinds) return;
    const cat = this.activeTab;
    const grid = $("#shop-grid");
    grid.innerHTML = "";
    document.querySelectorAll(".shop-tab").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === cat);
    });
    const s = this.saveBinds.statsFn();
    $("#shop-balance").textContent = s.coins;

    const catalog = cat === "character" ? SKINS : cat === "pose" ? POSES : cat === "vehicle" ? VEHICLES : PROPS;
    const owned = this.saveBinds.ownedFn ? this.saveBinds.ownedFn(cat) : [];
    const hex = (n) => "#" + n.toString(16).padStart(6, "0");

    for (const item of catalog) {
      const isOwned = owned.includes(item.id);
      const isEq = this.saveBinds.isEquippedFn(cat, item.id);
      const card = document.createElement("div");
      card.className = "item-card" + (isEq ? " equipped" : "");
      card.setAttribute("data-cat", cat);
      card.setAttribute("data-item", item.id);

      let visual;
      if (cat === "character") {
        visual = '<span class="swatch" style="background:' + hex(item.body) + '"></span>';
      } else {
        visual = (EMOJI[cat] && EMOJI[cat][item.id]) || "✨";
      }

      const nameKey =
        (cat === "vehicle" ? "vehicle." : cat === "prop" ? "prop." : cat === "character" ? "skin." : "pose.") + item.id;

      let btnHtml;
      if (isEq && cat !== "prop") {
        btnHtml = '<button class="equipped" disabled>' + this.i18n.t("shop.equipped") + "</button>";
      } else if (isOwned) {
        btnHtml = '<button class="equip">' + (cat === "prop" ? this.i18n.t("shop.equip") : this.i18n.t("shop.equip")) + "</button>";
      } else {
        btnHtml = '<button class="buy"><span>' + this.i18n.t("shop.buy") + '</span><span class="price">🪙 ' + item.price + "</span></button>";
      }

      card.innerHTML =
        '<div class="item-emoji">' + visual + "</div>" +
        '<div class="item-name">' + this.i18n.t(nameKey) + "</div>" +
        (cat === "prop" ? '<div class="item-desc">' + this.i18n.t(item.desc) + "</div>" : '<div class="item-desc"></div>') +
        btnHtml;
      grid.appendChild(card);
    }
  }

  // ==================== 结算 ====================

  showResult(r, canDouble) {
    this._hideAllScreens();
    this._show("#screen-result");
    this._show("#hud");
    this.setPhase("result");
    $("#result-title").textContent = r.win ? this.i18n.t("result.cleared") : this.i18n.t("result.failed");
    $("#result-title").className = r.win ? "result-title win" : "result-title lose";

    const starsEl = $("#result-stars");
    starsEl.innerHTML = "";
    for (let i = 1; i <= 3; i++) {
      const s = document.createElement("span");
      s.className = "star" + (i <= r.stars ? " on" : "");
      s.textContent = "★";
      starsEl.appendChild(s);
    }
    starsEl.classList.toggle("hidden", !r.win);

    $("#result-score").textContent = r.score;
    $("#result-best").textContent = r.best;
    $("#result-coins").textContent = "+" + r.coins;
    $("#result-newbest").classList.toggle("hidden", !r.newBest);
    $("#btn-result-next").classList.toggle("hidden", !r.win || !r.hasNext);
    $("#btn-double").classList.toggle("hidden", !(canDouble && !r.doubled));

    // 分享区预填
    $("#share-name").value = this._shareName();
    this._lastResult = r;
  }

  _shareName() {
    try {
      return localStorage.getItem("stickmandismount.name") || "";
    } catch (e) {
      return "";
    }
  }

  _shareText() {
    const r = this._lastResult;
    if (!r) return "";
    const name = ($("#share-name").value || "").trim();
    try {
      localStorage.setItem("stickmandismount.name", name);
      if (this._setName) this._setName(name);
    } catch (e) {
      /* ignore */
    }
    const key = name ? "share.text" : "share.textPlain";
    return this.i18n.t(key, {
      name: name ? name : "",
      n: this.levelIndex,
      score: r.score
    });
  }

  _shareUrl() {
    return location.origin + location.pathname;
  }

  _share(platform) {
    const url = this._shareUrl();
    const text = this._shareText();
    const fn = SHARE_URLS[platform];
    if (!fn) return;
    // IG/YT/TikTok 无网页分享意图：先把炫耀文案复制到剪贴板再打开站点
    if (platform === "ig" || platform === "yt" || platform === "tt") {
      this._copyText(text, () => this.toast(this.i18n.t("share." + platform)));
    }
    window.open(fn(text, url), "_blank", "noopener,width=680,height=560");
  }

  _copyLink() {
    const url = this._shareUrl();
    this._copyText(url, () => this.toast(this.i18n.t("share.copied")));
  }

  _copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => this._fallbackCopy(text, done));
    } else {
      this._fallbackCopy(text, done);
    }
  }

  _fallbackCopy(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (e) {
      /* ignore */
    }
    document.body.removeChild(ta);
  }

  // ==================== 广告遮罩 ====================

  get overlay() {
    const self = this;
    return {
      show(text) {
        $("#ad-overlay").classList.remove("hidden");
        $("#ad-text").textContent = text || "";
        $("#ad-sub").textContent = self.i18n.t("ads.placeholder");
      },
      hide() {
        $("#ad-overlay").classList.add("hidden");
      }
    };
  }

  // ==================== 存档绑定 ====================

  bindSave(binds) {
    this.saveBinds = binds;
    this.refreshMenuStats();
  }
}
