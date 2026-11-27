/**
 * 域名授权校验
 * 未授权域名：资源加载完成后等待 N 毫秒 → 跳转到指定域名
 */
export class DomainGate {
  constructor(config) {
    this.config = config;
    this.result = null;
  }

  /** 规范化域名，去掉 www. 方便比对 */
  static normalize(host) {
    return String(host || "").toLowerCase().replace(/\.$/, "");
  }

  static matchHost(host, pattern) {
    const h = DomainGate.normalize(host);
    let p = DomainGate.normalize(pattern);
    if (!h || !p) return false;
    if (p.startsWith("*.")) p = p.slice(2);
    return h === p || h.endsWith("." + p);
  }

  /** 立即检查，返回 { allowed, host, protocol, reason } */
  inspect() {
    const proto = location.protocol;
    const host = location.hostname;

    if (proto === "file:" && !this.config.allowFileProtocol) {
      this.result = { allowed: false, host, protocol: proto, reason: "file-protocol" };
      return this.result;
    }

    // 本地双击打开（file://）默认放行，方便离线测试
    let allowed;
    if (proto === "file:" && this.config.allowFileProtocol) {
      allowed = true;
    } else {
      allowed = (this.config.allowedHosts || []).some((p) => DomainGate.matchHost(host, p));
    }
    this.result = {
      allowed,
      host,
      protocol: proto,
      reason: allowed ? "ok" : "host-not-allowed"
    };

    if (this.config.debug) {
      const tag = allowed ? "✔ 授权域名" : "✘ 未授权域名";
      console.log("[DomainGate]", tag, "host=" + (host || "(file)"), "protocol=" + proto);
    }
    return this.result;
  }

  /**
   * 未授权时执行锁定流程
   * @param {object} cb { onLock(delayMs), onTick(remainMs) }
   * @returns {boolean} 是否被锁定
   */
  enforce(cb) {
    const r = this.result || this.inspect();
    if (r.allowed) return false;

    const delay = Math.max(0, this.config.redirectDelayMs || 0);
    if (cb && typeof cb.onLock === "function") cb.onLock(delay);

    const started = Date.now();
    const timer = setInterval(() => {
      const left = Math.max(0, delay - (Date.now() - started));
      if (cb && typeof cb.onTick === "function") cb.onTick(left);
      if (left <= 0) {
        clearInterval(timer);
        this.redirect();
      }
    }, 200);

    // 兜底：即使 setInterval 被节流也保证跳转
    setTimeout(() => this.redirect(), delay + 400);
    return true;
  }

  redirect() {
    const url = this.config.redirectUrl;
    if (!url) return;
    try {
      if (window.top && window.top !== window.self && !this.config.allowIframe) {
        window.top.location.href = url;
        return;
      }
    } catch (e) {
      /* 跨域 iframe 无法访问 top，直接跳当前窗口 */
    }
    location.replace(url);
  }
}
