export const IMAGE_LIST = {
  keyart: "assets/images/keyart.jpg",
  emblem: "assets/images/emblem.png"
};

export const AUDIO_LIST = {
  ui_click: "assets/audio/ui_click.wav",
  ui_back: "assets/audio/ui_back.wav",
  charge: "assets/audio/charge.wav",
  launch: "assets/audio/launch.wav",
  whoosh: "assets/audio/whoosh.wav",
  thud: "assets/audio/thud.wav",
  crack: "assets/audio/crack.wav",
  spike: "assets/audio/spike.wav",
  saw: "assets/audio/saw.wav",
  explosion: "assets/audio/explosion.wav",
  coin: "assets/audio/coin.wav",
  win: "assets/audio/win.wav",
  fail: "assets/audio/fail.wav",
  boss_roar: "assets/audio/boss_roar.wav",
  boss_hurt: "assets/audio/boss_hurt.wav",
  boss_die: "assets/audio/boss_die.wav",
  bgm_backyard: "assets/audio/bgm_backyard.wav",
  bgm_desert: "assets/audio/bgm_desert.wav",
  bgm_factory: "assets/audio/bgm_factory.wav",
  bgm_inferno: "assets/audio/bgm_inferno.wav"
};

/**
 * 素材定位：同时兼容源码目录与单文件构建（资源以 base64 注入 window.__ASSETS__）。
 */
export class Assets {
  constructor() {
    this.images = {};
    this.inline = (typeof window !== "undefined" && window.__ASSETS__) || null;
  }

  url(path) {
    if (this.inline && this.inline[path]) return this.inline[path];
    return new URL(path, document.baseURI).href;
  }

  audioUrls() {
    const out = {};
    for (const key in AUDIO_LIST) out[key] = this.url(AUDIO_LIST[key]);
    return out;
  }

  async load(onProgress) {
    const keys = Object.keys(IMAGE_LIST);
    let done = 0;
    await Promise.all(
      keys.map(
        (key) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.images[key] = img;
              done += 1;
              if (onProgress) onProgress(done / keys.length);
              resolve();
            };
            img.onerror = () => {
              console.warn("[Assets] 图片加载失败:", key);
              done += 1;
              if (onProgress) onProgress(done / keys.length);
              resolve();
            };
            img.src = this.url(IMAGE_LIST[key]);
          })
      )
    );
    return this.images;
  }
}
