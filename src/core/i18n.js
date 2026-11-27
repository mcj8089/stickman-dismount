import { LOCALES } from "../../config/locales.js";

/**
 * 多语言：默认英文，通过 URL 参数切换（?lang=zh / ?lang=en）
 * 兼容 zh-CN / zh-TW / cn / chinese 等写法，最终只归到 en | zh 两套文案。
 * 游戏内不提供语言切换按钮。
 */
const ALIASES = {
  zh: "zh",
  "zh-cn": "zh",
  "zh-hans": "zh",
  "zh-sg": "zh",
  cn: "zh",
  chinese: "zh",
  "中文": "zh",
  en: "en",
  "en-us": "en",
  "en-gb": "en",
  english: "en"
};

function detectLang() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get("lang") || params.get("locale") || "").trim().toLowerCase();
    if (raw && ALIASES[raw]) return ALIASES[raw];
    if (raw) {
      const base = raw.split(/[-_]/)[0];
      if (ALIASES[base]) return ALIASES[base];
    }
  } catch (e) {
    /* 参数解析失败时回落英文 */
  }
  return "en";
}

export class I18n {
  constructor() {
    this.lang = detectLang();
    this.dict = LOCALES[this.lang] || LOCALES.en;
    this.fallback = LOCALES.en;
  }

  /** 取文案，支持 {name} 占位 */
  t(key, vars) {
    let s = this.dict[key] != null ? this.dict[key] : this.fallback[key];
    if (s == null) return key;
    if (vars) {
      for (const k in vars) {
        s = s.split("{" + k + "}").join(String(vars[k]));
      }
    }
    return s;
  }

  /** 把 data-i18n 属性批量套用到 DOM 上 */
  applyToDom(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = this.t(el.getAttribute("data-i18n"));
    });
    scope.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.setAttribute("title", this.t(el.getAttribute("data-i18n-title")));
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", this.t(el.getAttribute("data-i18n-placeholder")));
    });
    document.documentElement.lang = this.t("html.lang");
  }
}

export const i18n = new I18n();
