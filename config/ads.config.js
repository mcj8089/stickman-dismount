/**
 * 广告位与渠道配置
 * ------------------------------------------------------------------
 * 当前没有广告账号：enabled = false，游戏内不会出现任何广告按钮，
 * 复活等流程自动降级为隐藏。
 *
 * 拿到账号后只需：
 *   1) enabled 改 true；
 *   2) provider 选渠道（poki / crazygames / custom / mock）；
 *   3) 把各广告位的 id 填上。
 * 游戏代码只调用 ads.canShow / showRewarded / showInterstitial，零改动。
 */
export const ADS_CONFIG = {
  enabled: false,
  provider: "mock", // none | mock | poki | crazygames | custom
  testMode: true,
  global: {
    pauseGameDuringAd: true,
    muteAudioDuringAd: true,
    fillTimeoutMs: 9000,
    simulateMs: 1200
  },
  placements: {
    revive: { format: "rewarded", id: "", enabled: true, maxPerRun: 1, cooldownMs: 0, sdk: "" },
    stageClear: { format: "interstitial", id: "", enabled: true, everyNLevels: 3, cooldownMs: 45000, sdk: "" },
    gameOver: { format: "interstitial", id: "", enabled: false, everyNPlays: 2, cooldownMs: 60000, sdk: "" }
  },
  providerConfig: {
    poki: { sdkUrl: "https://game-cdn.poki.com/scripts/v2/poki-sdk.js", gameId: "" },
    crazygames: { sdkUrl: "https://sdk.crazygames.com/crazygames-sdk-v3.js" },
    custom: { scriptUrl: "", adapterGlobal: "GameAdAdapter" }
  },
  mockText: "广告播放中…"
};
