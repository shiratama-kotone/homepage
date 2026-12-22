(() => {
  "use strict";

  const STORAGE_PREFIX = "homepageAds:";
  const CONFIG_URL = "/ads.json";

  function getLocalDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function readState(key) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch {
      return null;
    }
  }

  function saveState(key, state) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // ストレージが使えない場合も、現在のページ内では表示を続ける
    }
  }

  function isExcluded(path, excludedPaths) {
    return excludedPaths.some(excluded => {
      const normalized = excluded.endsWith("/") ? excluded : excluded + "/";
      return path === normalized.slice(0, -1) || path.startsWith(normalized);
    });
  }

  function isLocalEnvironment() {
    const host = location.hostname;
    return host === "localhost"
      || host === "127.0.0.1"
      || host === "::1"
      || host.endsWith(".local")
      || /^10\./.test(host)
      || /^192\.168\./.test(host)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  }

  function isReloadNavigation() {
    try {
      const navigation = performance.getEntriesByType("navigation")[0];
      return navigation?.type === "reload";
    } catch {
      return false;
    }
  }

  function getAdvertiserLabel(ad) {
    if (ad.advertiserType === "official") return "公式広告";
    if (ad.advertiserType === "unofficial") return "非公式の紹介広告";
    return "広告";
  }

  function chooseAd(ads, lastAdId) {
    const enabled = ads
      .filter(ad => ad && ad.enabled && ad.type === "text" && ad.url && ad.headline)
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

    if (!enabled.length) return null;
    if (enabled.length === 1) return enabled[0];

    const next = enabled.find(ad => ad.id !== lastAdId);
    return next || enabled[0];
  }

  function createBanner(ad, onClose) {
    const banner = document.createElement("aside");
    banner.className = "site-ad-banner";
    banner.setAttribute("aria-label", "広告");

    const close = document.createElement("button");
    close.className = "site-ad-close";
    close.type = "button";
    close.setAttribute("aria-label", "広告を閉じる");
    close.textContent = "×";
    close.addEventListener("click", onClose);

    const content = document.createElement("div");
    content.className = "site-ad-content";

    const disclaimer = document.createElement("span");
    disclaimer.className = "site-ad-disclaimer";
    disclaimer.textContent = getAdvertiserLabel(ad);

    const headline = document.createElement("p");
    headline.className = "site-ad-headline";
    headline.textContent = ad.headline;

    const link = document.createElement("a");
    link.className = "site-ad-link";
    link.href = ad.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = ad.title || ad.linkText || "詳しく見る";
    link.setAttribute("aria-label", `${link.textContent}（新しいタブで開く）`);

    const cta = document.createElement("span");
    cta.className = "site-ad-cta";
    cta.textContent = ad.linkText || "公式サイトを見る";

    content.append(disclaimer, headline, link, cta);
    banner.append(content, close);
    document.body.appendChild(banner);

    return banner;
  }

  async function init() {
    if (location.pathname === "/wiki" || location.pathname.startsWith("/wiki/")) return;

    if (!document.querySelector('link[data-site-ad-styles]')) {
      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "/style/ads.css?v=20261223b";
      stylesheet.dataset.siteAdStyles = "true";
      document.head.appendChild(stylesheet);
    }

    let config;
    try {
      const response = await fetch(CONFIG_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("広告設定を読み込めませんでした");
      config = await response.json();
    } catch (error) {
      console.warn("[site ads]", error);
      return;
    }

    const settings = config.settings || {};
    const excludedPaths = Array.isArray(settings.excludePaths) ? settings.excludePaths : ["/wiki/"];
    if (isExcluded(location.pathname, excludedPaths)) return;

    const dailyLimit = Math.max(0, Number(settings.dailyLimit) || 0);
    const minInterval = Math.max(0, Number(settings.minIntervalMs) || 300000);
    const maxInterval = Math.max(minInterval, Number(settings.maxIntervalMs) || 600000);
    if (!dailyLimit) return;

    const date = getLocalDate();
    const storageKey = STORAGE_PREFIX + date;

    // ローカル開発環境では、ブラウザの更新（リロード）ごとに表示上限をリセットする。
    if (settings.localResetOnReload && isLocalEnvironment() && isReloadNavigation()) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // localStorage が使えない場合は通常の状態管理にフォールバック
      }
    }

    const state = readState(storageKey) || {
      impressions: 0,
      active: false,
      activeAdId: null,
      lastAdId: null,
      nextAt: null
    };

    const ads = Array.isArray(config.ads) ? config.ads : [];
    let timer = null;

    function persist() {
      saveState(storageKey, state);
    }

    function scheduleNextAd() {
      if (state.impressions < dailyLimit) {
        const delay = minInterval + Math.random() * (maxInterval - minInterval);
        state.nextAt = Date.now() + Math.round(delay);
      } else {
        state.nextAt = null;
      }
    }

    function closeCurrentAd() {
      state.active = false;
      state.activeAdId = null;
      scheduleNextAd();
      persist();
      document.querySelector(".site-ad-banner")?.remove();
      if (state.nextAt) {
        const wait = Math.max(0, state.nextAt - Date.now());
        timer = window.setTimeout(showAd, wait);
      }
    }

    function showAd() {
      if (state.active || state.impressions >= dailyLimit) return;

      const ad = ads.find(item => item.id === state.activeAdId && item.enabled)
        || chooseAd(ads, state.lastAdId);
      if (!ad) return;

      state.impressions += 1;
      state.active = true;
      state.activeAdId = ad.id || null;
      state.lastAdId = ad.id || null;
      state.nextAt = null;
      persist();

      createBanner(ad, closeCurrentAd);
    }

    if (state.active) {
      const activeAd = ads.find(item => item.id === state.activeAdId && item.enabled);
      if (activeAd) {
        createBanner(activeAd, closeCurrentAd);
      } else {
        state.active = false;
        state.activeAdId = null;
        persist();
      }
    }

    if (!state.active && state.impressions === 0) {
      showAd();
      return;
    }

    if (!state.active && state.impressions < dailyLimit && state.nextAt) {
      const wait = Math.max(0, state.nextAt - Date.now());
      timer = window.setTimeout(showAd, wait);
    }

    window.addEventListener("pagehide", () => {
      if (timer !== null) window.clearTimeout(timer);
    }, { once: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
