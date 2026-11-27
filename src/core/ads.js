/**
 * Ad manager. Game code only knows these calls:
 *   ads.canShow('revive')
 *   await ads.showRewarded('revive')
 *   await ads.showInterstitial('stageClear')
 * Swapping networks is a config change only.
 */
export class Ads {
  constructor(config, i18n) {
    this.cfg = config;
    this.i18n = i18n;
    this.provider = null;
    this.ready = false;
    this.overlay = null;
    this.onAdStart = null;
    this.onAdEnd = null;
    this.usage = {};
    this.lastShown = {};
    this.playCount = 0;
    this.levelCount = 0;
  }

  bindOverlay(overlay) {
    this.overlay = overlay;
  }

  get enabled() {
    return !!this.cfg.enabled && this.cfg.provider !== "none";
  }

  async init() {
    if (!this.enabled) {
      this.ready = false;
      console.log("[Ads] disabled (config/ads.config.js)");
      return;
    }
    try {
      this.provider = await this._createProvider(this.cfg.provider);
      this.ready = !!this.provider;
      console.log("[Ads] provider =", this.cfg.provider, "ready =", this.ready);
    } catch (e) {
      console.warn("[Ads] init failed, running ad-free:", e);
      this.ready = false;
    }
  }

  resetRun() {
    this.usage = {};
    this.playCount += 1;
    this.levelCount = 0;
  }

  /** New attempt on the same stage: per-run limits reset, session counters keep going. */
  resetAttempt() {
    this.usage = {};
  }

  onLevelCleared() {
    this.levelCount += 1;
  }

  canShow(name) {
    if (!this.enabled || !this.ready) return false;
    const p = this.cfg.placements[name];
    if (!p || p.enabled === false) return false;
    if (p.maxPerRun != null && (this.usage[name] || 0) >= p.maxPerRun) return false;
    const last = this.lastShown[name] || 0;
    if (p.cooldownMs && Date.now() - last < p.cooldownMs) return false;
    if (p.format === "interstitial" && p.everyNLevels) {
      if (this.levelCount === 0 || this.levelCount % p.everyNLevels !== 0) return false;
    }
    if (p.format === "interstitial" && p.everyNPlays) {
      if (this.playCount === 0 || this.playCount % p.everyNPlays !== 0) return false;
    }
    return true;
  }

  async showRewarded(name) {
    if (!this.canShow(name)) return false;
    this.usage[name] = (this.usage[name] || 0) + 1;
    this.lastShown[name] = Date.now();
    this._fireStart();
    let granted = false;
    try {
      const res = await this._withTimeout(this.provider.rewarded(name), this.cfg.global.fillTimeoutMs);
      granted = res === true || res === "granted";
    } catch (e) {
      console.warn("[Ads] rewarded failed:", e);
    }
    this._fireEnd();
    return granted;
  }

  async showInterstitial(name) {
    if (!this.canShow(name)) return false;
    this.usage[name] = (this.usage[name] || 0) + 1;
    this.lastShown[name] = Date.now();
    this._fireStart();
    try {
      await this._withTimeout(this.provider.interstitial(name), this.cfg.global.fillTimeoutMs);
    } catch (e) {
      console.warn("[Ads] interstitial failed:", e);
    }
    this._fireEnd();
    return true;
  }

  _fireStart() {
    if (this.onAdStart) this.onAdStart();
  }

  _fireEnd() {
    if (this.onAdEnd) this.onAdEnd();
  }

  _withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error("ad-timeout"));
        }
      }, ms);
      Promise.resolve(promise).then(
        (v) => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(v);
          }
        },
        (e) => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(e);
          }
        }
      );
    });
  }

  async _createProvider(kind) {
    if (kind === "mock") return this._mockProvider();
    if (kind === "poki") {
      await this._loadScript(this.cfg.providerConfig.poki.sdkUrl);
      if (!window.PokiSDK) throw new Error("PokiSDK not loaded");
      if (window.PokiSDK.init) await window.PokiSDK.init();
      return {
        rewarded: async () => (await window.PokiSDK.rewardedBreak()) !== false,
        interstitial: async () => {
          if (window.PokiSDK.commercialBreak) await window.PokiSDK.commercialBreak();
        }
      };
    }
    if (kind === "crazygames") {
      await this._loadScript(this.cfg.providerConfig.crazygames.sdkUrl);
      const sdk = window.CrazyGames && window.CrazyGames.SDK;
      if (!sdk) throw new Error("CrazyGames SDK not loaded");
      if (sdk.game && sdk.game.loadingStart) sdk.game.loadingStart();
      return {
        rewarded: async () => {
          await sdk.ad.requestAd("rewarded");
          return true;
        },
        interstitial: async () => {
          await sdk.ad.requestAd("midgame");
        }
      };
    }
    if (kind === "custom") {
      const c = this.cfg.providerConfig.custom;
      if (c.scriptUrl) await this._loadScript(c.scriptUrl);
      const adapter = window[c.adapterGlobal];
      if (!adapter) throw new Error("Custom ad adapter missing: " + c.adapterGlobal);
      return {
        rewarded: async (name) => adapter.showRewarded(this.cfg.placements[name] && this.cfg.placements[name].id),
        interstitial: async (name) =>
          adapter.showInterstitial(this.cfg.placements[name] && this.cfg.placements[name].id)
      };
    }
    throw new Error("Unknown ad provider: " + kind);
  }

  _mockProvider() {
    const self = this;
    const run = () =>
      new Promise((resolve) => {
        if (self.overlay) self.overlay.show(self.i18n.t("ads.playing"));
        setTimeout(() => {
          if (self.overlay) self.overlay.hide();
          resolve(true);
        }, self.cfg.global.simulateMs);
      });
    return {
      rewarded: () => run(),
      interstitial: () => run().then(() => true)
    };
  }

  _loadScript(url) {
    return new Promise((resolve, reject) => {
      if (!url) return resolve();
      const s = document.createElement("script");
      s.src = url;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load: " + url));
      document.head.appendChild(s);
    });
  }
}
