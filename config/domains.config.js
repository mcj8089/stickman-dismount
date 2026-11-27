/**
 * 域名授权配置
 * 白名单内的域名正常运行；其他域名在资源加载完成后等待 redirectDelayMs
 * 毫秒，然后跳转到 redirectUrl（本站）。
 */
export const DOMAIN_CONFIG = {
  enabled: true,
  allowedHosts: ["localhost", "127.0.0.1", "::1", "pipygames.com", "www.pipygames.com"],
  redirectUrl: "https://pipygames.com",
  redirectDelayMs: 3000,
  allowFileProtocol: true, // 本地双击 file:// 放行，上线前可关
  allowIframe: true,
  debug: true
};
