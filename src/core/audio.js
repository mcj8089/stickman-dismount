import { GAME_CONFIG } from "../../config/game.config.js";

/** 音效音量表（键名与 assets/audio 一致） */
const VOLUMES = {
  ui_click: 0.5,
  ui_back: 0.45,
  charge: 0.4,
  launch: 0.8,
  whoosh: 0.5,
  thud: 0.6,
  crack: 0.8,
  spike: 0.7,
  saw: 0.55,
  explosion: 0.85,
  coin: 0.5,
  win: 0.8,
  fail: 0.7,
  boss_roar: 0.75,
  boss_hurt: 0.65,
  boss_die: 0.85
};

/** 高频触发的音效做节流（毫秒） */
const THROTTLE = {
  thud: 90,
  crack: 160,
  spike: 120,
  saw: 200,
  coin: 60,
  ui_click: 40
};

const MUSIC_VOLUME = 0.24;

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.muted = false;
    this.master = null;
    this.ready = false;
    this.gestured = false;
    this.lastPlay = {};
    this.musicSource = null;
    this.musicGain = null;
    this.musicName = null;
    this.musicWanted = null;
    // 蓄力上升音（程序合成，不依赖音频文件）
    this.chargeOsc = null;
    this.chargeGain = null;
  }

  async init(urlMap, onProgress) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.92;
    this.master.connect(this.ctx.destination);

    const names = Object.keys(urlMap || {});
    let done = 0;
    await Promise.all(
      names.map(async (name) => {
        try {
          const res = await fetch(urlMap[name]);
          const arr = await res.arrayBuffer();
          this.buffers[name] = await this.ctx.decodeAudioData(arr);
        } catch (e) {
          console.warn("[Audio] load failed:", name, e);
        } finally {
          done += 1;
          if (onProgress) onProgress(done / Math.max(1, names.length));
        }
      })
    );
    this.ready = true;

    // 首次交互解锁音频（浏览器自动播放策略）
    const unlock = () => {
      this.gestured = true;
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
      if (this.musicWanted) this.playMusic(this.musicWanted, { instant: true });
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
  }

  restoreMuted() {
    try {
      if (localStorage.getItem(GAME_CONFIG.mutedKey) === "1") this.setMuted(true, true);
    } catch (e) {
      /* storage 可能不可用 */
    }
  }

  setMuted(m, silent) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ctx.currentTime, 0.03);
    }
    if (this.muted) this.stopCharge();
    if (!silent) {
      try {
        localStorage.setItem(GAME_CONFIG.mutedKey, this.muted ? "1" : "0");
      } catch (e) {
        /* ignore */
      }
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  play(name, opts) {
    if (!this.ctx || !this.buffers[name] || this.muted) return;
    const o = opts || {};
    const now = performance.now();
    const gap = THROTTLE[name] || 0;
    if (gap && this.lastPlay[name] && now - this.lastPlay[name] < gap) return;
    this.lastPlay[name] = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.randomPitch || 0.06));
    const gain = this.ctx.createGain();
    gain.gain.value = o.volume != null ? o.volume : VOLUMES[name] != null ? VOLUMES[name] : 0.6;
    src.connect(gain);
    gain.connect(this.master);
    src.start(0);
    src.onended = () => {
      try {
        gain.disconnect();
      } catch (e) {
        /* ignore */
      }
    };
  }

  playMusic(name, opts) {
    this.musicWanted = name;
    const o = opts || {};
    if (!this.ctx || !this.buffers[name] || !this.gestured) return;
    if (this.musicName === name && this.musicSource) return;

    const fade = o.instant ? 0.05 : o.fade != null ? o.fade : 0.7;
    const now = this.ctx.currentTime;
    if (this.musicSource) {
      const oldSrc = this.musicSource;
      const oldGain = this.musicGain;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setTargetAtTime(0.0001, now, fade / 3);
      setTimeout(() => {
        try {
          oldSrc.stop();
        } catch (e) {
          /* ignore */
        }
      }, fade * 1000 + 100);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(gain);
    gain.connect(this.master);
    gain.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + fade);
    src.start(0);

    this.musicSource = src;
    this.musicGain = gain;
    this.musicName = name;
  }

  stopMusic(fade) {
    this.musicWanted = null;
    if (!this.musicSource) return;
    const src = this.musicSource;
    const gain = this.musicGain;
    this.musicSource = null;
    this.musicGain = null;
    this.musicName = null;
    if (!this.ctx) return;
    const t = fade != null ? fade : 0.5;
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, t / 3);
    setTimeout(() => {
      try {
        src.stop();
      } catch (e) {
        /* ignore */
      }
    }, t * 1000 + 100);
  }

  // ==================== 蓄力上升音（程序合成） ====================

  startCharge() {
    if (!this.ctx || this.muted || this.chargeOsc) return;
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.1);

    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(120, now);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(now);

    this.chargeOsc = osc;
    this.chargeGain = gain;
  }

  /** 随蓄力进度抬升音高（0~1） */
  setCharge(k) {
    if (!this.ctx || !this.chargeOsc) return;
    this.chargeOsc.frequency.setTargetAtTime(120 + k * 620, this.ctx.currentTime, 0.05);
  }

  stopCharge() {
    if (!this.ctx || !this.chargeOsc) return;
    const now = this.ctx.currentTime;
    const osc = this.chargeOsc;
    const gain = this.chargeGain;
    this.chargeOsc = null;
    this.chargeGain = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.04);
    setTimeout(() => {
      try {
        osc.stop();
      } catch (e) {
        /* ignore */
      }
    }, 200);
  }
}
