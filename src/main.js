import { i18n } from "./core/i18n.js";
import { Assets } from "./core/assets.js";
import { AudioManager } from "./core/audio.js";
import { Ads } from "./core/ads.js";
import { DomainGate } from "./core/domain-lock.js";
import { SaveData } from "./core/save.js";
import { UI } from "./ui/ui.js";
import { Game } from "./game/engine.js";
import { ADS_CONFIG } from "../config/ads.config.js";
import { DOMAIN_CONFIG } from "../config/domains.config.js";
import { LEVELS } from "../config/levels.js";

async function boot() {
  i18n.applyToDom();

  // ---- 公共 SDK 初始化（域名授权 / 防破解 / 事件监控 / 广告渠道）----
  const SDK = (typeof window !== "undefined" && window.GameSDK) || null;
  if (SDK) {
    try {
      SDK.init({ appId: "stickman-dismount", appName: "Stickman Dismount", version: "1.0.0" });
    } catch (e) {
      console.warn("[Stickman Dismount] SDK init failed", e);
    }
  }

  const canvas = document.getElementById("game-canvas");
  const assets = new Assets();
  const audio = new AudioManager();
  const ui = new UI({ i18n, audio, assets });
  ui.showLoading();

  // ---- 域名授权：未授权域名加载完成后 3 秒跳转 pipygames.com ----
  const domain = new DomainGate(DOMAIN_CONFIG);
  const domainState = domain.inspect();

  ui.setLoadingProgress(0.06);
  await assets.load((p) => ui.setLoadingProgress(0.08 + p * 0.3));

  if (!domainState.allowed) {
    ui.setLoadingProgress(1);
    ui.showLock();
    domain.enforce({
      onLock: (delay) => ui.setLockCountdown(delay),
      onTick: (left) => ui.setLockCountdown(left)
    });
    return;
  }

  ui.setLoadingProgress(0.4);
  await audio.init(assets.audioUrls(), (p) => ui.setLoadingProgress(0.4 + p * 0.55));
  ui.setLoadingProgress(0.98);

  const ads = new Ads(ADS_CONFIG, i18n);
  await ads.init();
  ads.bindOverlay(ui.overlay);

  const save = new SaveData(LEVELS.length);
  const game = new Game(canvas, { ui, audio, ads, assets, i18n, save, sdk: SDK });

  ui.setLoadingProgress(1);
  game.boot();

  // SDK：反调试触发时暂停游戏；加载完成埋点
  if (SDK) {
    SDK.protect.onPauseRequest(() => {
      if (game && game.state === "flight" && typeof game.pause === "function") game.pause();
    });
    SDK.trackLoad({ levels: LEVELS.length });
  }

  if (DOMAIN_CONFIG.debug) {
    window.__stick = { game, ui, audio, ads, save, i18n, SDK };
  }
}

boot().catch((err) => {
  console.error("[Stickman Dismount] boot failed", err);
  const hint = document.querySelector("#screen-loading .loading-hint");
  if (hint) hint.textContent = "Unable to start the game. Please refresh.";
});
