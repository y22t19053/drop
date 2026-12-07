(() => {
  "use strict";

  const THEME_KEY = "drop_theme_v2";
  const WORKER_KEY = "drop_worker_endpoint_v1";
  const ASCII_URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/;
  const TRAILING_PUNCT_RE = /[.,;:!?)\]}'"`>]+$/;

  const parseForm = document.getElementById("parse-form");
  const urlInput = document.getElementById("url-input");
  const clearBtn = document.getElementById("clear-btn");
  const submitBtn = document.getElementById("submit-btn");
  const submitLabel = document.getElementById("submit-label");
  const noticeBar = document.getElementById("notice-bar");

  const mediaCard = document.getElementById("media-card");
  const mediaViewport = document.getElementById("media-viewport");
  const coverImg = document.getElementById("cover-img");
  const platformBadge = document.getElementById("platform-badge");
  const durationBadge = document.getElementById("duration-badge");
  const mediaTitle = document.getElementById("media-title");
  const mediaAuthor = document.getElementById("media-author");

  const singleControls = document.getElementById("single-controls");
  const variantSegments = document.getElementById("variant-segments");
  const ctaStack = document.getElementById("cta-stack");
  const downloadBtn = document.getElementById("download-btn");
  const shareBtn = document.getElementById("share-btn");

  const galleryControls = document.getElementById("gallery-controls");
  const galleryGrid = document.getElementById("gallery-grid");

  const progressBox = document.getElementById("progress-box");
  const progressBar = document.getElementById("progress-bar");
  const progressText = document.getElementById("progress-text");
  const progressPct = document.getElementById("progress-pct");

  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const metaThemeColor = document.getElementById("meta-theme-color");

  const openSettingsBtn = document.getElementById("open-settings-btn");
  const closeSettingsBtn = document.getElementById("close-settings-btn");
  const settingsBackdrop = document.getElementById("settings-backdrop");
  const workerUrlInput = document.getElementById("worker-url-input");
  const saveSettingsBtn = document.getElementById("save-settings-btn");
  const dlAnchor = document.getElementById("dl-anchor");

  let currentMedia = null;
  let selectedVariantIdx = 0;
  let cachedShareFile = null;
  let isBusy = false;
  let prevWasEmpty = true;
  let imeDebounce = null;

  /* ---------------- Theme (Smear-free swap per jakub_skills/better-motion) ---------------- */
  function resolveInitialTheme() {
    const qTheme = new URLSearchParams(window.location.search).get("theme");
    if (qTheme === "dark" || qTheme === "light") return qTheme;
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme(mode, suppressTransition = false) {
    if (suppressTransition) {
      document.documentElement.classList.add("no-transitions");
    }
    const isDark = mode === "dark";
    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
      if (metaThemeColor) metaThemeColor.setAttribute("content", "#000000");
    } else {
      document.documentElement.removeAttribute("data-theme");
      if (metaThemeColor) metaThemeColor.setAttribute("content", "#f5f5f7");
    }
    if (suppressTransition) {
      void document.documentElement.offsetHeight;
      requestAnimationFrame(() => {
        document.documentElement.classList.remove("no-transitions");
      });
    }
  }

  applyTheme(resolveInitialTheme(), false);

  themeToggleBtn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next, true);
  });

  /* ---------------- Settings Sheet ---------------- */
  function getCustomEndpoint() {
    return (localStorage.getItem(WORKER_KEY) || "").trim().replace(/\/+$/, "");
  }

  openSettingsBtn.addEventListener("click", () => {
    workerUrlInput.value = getCustomEndpoint();
    settingsBackdrop.hidden = false;
    workerUrlInput.focus();
  });

  function closeSettings() {
    settingsBackdrop.hidden = true;
  }

  closeSettingsBtn.addEventListener("click", closeSettings);
  settingsBackdrop.addEventListener("click", (ev) => {
    if (ev.target === settingsBackdrop) closeSettings();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !settingsBackdrop.hidden) closeSettings();
  });

  saveSettingsBtn.addEventListener("click", () => {
    const val = workerUrlInput.value.trim().replace(/\/+$/, "");
    if (val) {
      localStorage.setItem(WORKER_KEY, val);
    } else {
      localStorage.removeItem(WORKER_KEY);
    }
    closeSettings();
  });

  /* ---------------- URL & Platform Utilities ---------------- */
  function toHttps(url) {
    if (!url || typeof url !== "string") return "";
    const trimmed = url.trim();
    if (trimmed.startsWith("//")) return "https:" + trimmed;
    if (trimmed.startsWith("http://")) return "https://" + trimmed.slice(7);
    return trimmed;
  }

  function extractCleanUrl(rawText) {
    if (!rawText || !rawText.trim()) {
      throw new Error("请先粘贴包含链接的分享文案或网址。");
    }
    const text = rawText.trim();
    const match = ASCII_URL_RE.exec(text);
    if (match) {
      return match[0].replace(TRAILING_PUNCT_RE, "");
    }
    const bare = /\b((?:v\.douyin\.com|b23\.tv|xhslink\.(?:com|cn)|youtu\.be|vm\.tiktok\.com|vt\.tiktok\.com|x\.com|www\.bilibili\.com)\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+)/i.exec(
      text
    );
    if (bare) {
      return "https://" + bare[1].replace(TRAILING_PUNCT_RE, "");
    }
    throw new Error("未识别到有效网页链接，请复制完整的分享链接。");
  }

  function detectPlatform(urlStr) {
    let host = "";
    try {
      host = new URL(urlStr).hostname.toLowerCase();
    } catch {
      return { key: "generic", label: "网页视频" };
    }
    if (host.includes("douyin.com") || host.includes("iesdouyin.com")) return { key: "douyin", label: "抖音" };
    if (host.includes("xiaohongshu.com") || host.includes("xhslink.")) return { key: "xiaohongshu", label: "小红书" };
    if (host.includes("bilibili.com") || host.includes("b23.tv")) return { key: "bilibili", label: "Bilibili" };
    if (host.includes("tiktok.com")) return { key: "tiktok", label: "TikTok" };
    if (host === "x.com" || host.endsWith(".x.com") || host.includes("twitter.com") || host === "t.co") {
      return { key: "twitter", label: "X" };
    }
    if (host.includes("kuaishou.com") || host.includes("chenzhongtech.com")) return { key: "kuaishou", label: "快手" };
    if (host.includes("weibo.com") || host.includes("weibo.cn")) return { key: "weibo", label: "微博" };
    if (host.includes("youtube.com") || host.includes("youtu.be")) return { key: "youtube", label: "YouTube" };
    if (host.includes("instagram.com")) return { key: "instagram", label: "Instagram" };
    return { key: "generic", label: "媒体" };
  }

  function sanitizeFilename(title, ext = "mp4") {
    const clean = String(title || "drop_media")
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 68);
    return `${clean || "drop_media"}.${ext}`;
  }

  function formatDuration(sec) {
    const s = Math.round(Number(sec) || 0);
    if (s <= 0) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 14000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...options, signal: ctrl.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- Serverless Multi-Node Platform Adapters ---------------- */

  async function parseTwitter(urlStr) {
    const u = new URL(urlStr);
    const m = /(?:\/([^/]+))?\/status(?:es)?\/(\d+)/i.exec(u.pathname);
    if (!m) throw new Error("请粘贴具体的推文详情链接（包含 /status/ 数字 ID）。");
    const user = m[1] && m[1].toLowerCase() !== "i" ? m[1] : "Twitter";
    const id = m[2];

    // Node 1: vxTwitter (ACAO: *)
    try {
      const vx = await fetchJsonWithTimeout(`https://api.vxtwitter.com/${user}/status/${id}`);
      const media = vx.media_extended || [];
      if (media.length > 0) {
        const title = vx.text ? vx.text.replace(/https?:\/\/\S+/g, "").trim() || `X_${id}` : `X_${id}`;
        const author = vx.user_name ? `${vx.user_name} (@${vx.user_screen_name || user})` : `@${user}`;
        const videos = media.filter((x) => x.type === "video" || x.type === "gif");
        if (videos.length === 1 && media.length === 1) {
          return {
            platformLabel: "X",
            title,
            author,
            cover: toHttps(videos[0].thumbnail_url || ""),
            duration: videos[0].duration_millis ? videos[0].duration_millis / 1000 : 0,
            type: "single",
            variants: [{ label: "原画视频 MP4", url: toHttps(videos[0].url), ext: "mp4" }],
          };
        }
        return {
          platformLabel: "X · 多媒体",
          title,
          author,
          cover: toHttps(media[0].thumbnail_url || media[0].url || ""),
          duration: 0,
          type: "gallery",
          items: media.map((item, idx) => {
            const isVid = item.type === "video" || item.type === "gif";
            return {
              label: isVid ? `视频 ${idx + 1}` : `原图 ${idx + 1}`,
              thumb: toHttps(item.thumbnail_url || item.url),
              url: toHttps(item.url),
              ext: isVid ? "mp4" : "jpg",
            };
          }),
        };
      }
    } catch {
      // Fall through to fxTwitter
    }

    // Node 2: fxTwitter (ACAO: *)
    const fx = await fetchJsonWithTimeout(`https://api.fxtwitter.com/${user}/status/${id}`);
    const tweet = fx.tweet;
    if (!tweet || !tweet.media) throw new Error("该推文未包含可提取的视频或原图。");
    const all = tweet.media.all || [];
    if (!all.length) throw new Error("该推文未包含媒体附件。");
    const title = (tweet.text || "").trim() || `X_${id}`;
    const author = tweet.author ? `${tweet.author.name} (@${tweet.author.screen_name})` : `@${user}`;

    if (all.length === 1 && (all[0].type === "video" || all[0].type === "gif")) {
      return {
        platformLabel: "X",
        title,
        author,
        cover: toHttps(all[0].thumbnail_url || ""),
        duration: all[0].duration || 0,
        type: "single",
        variants: [{ label: "原画视频 MP4", url: toHttps(all[0].url), ext: "mp4" }],
      };
    }

    return {
      platformLabel: "X · 多媒体",
      title,
      author,
      cover: toHttps(all[0].thumbnail_url || all[0].url || ""),
      duration: 0,
      type: "gallery",
      items: all.map((item, idx) => {
        const isVid = item.type === "video" || item.type === "gif";
        return {
          label: isVid ? `视频 ${idx + 1}` : `原图 ${idx + 1}`,
          thumb: toHttps(item.thumbnail_url || item.url),
          url: toHttps(item.url),
          ext: isVid ? "mp4" : "jpg",
        };
      }),
    };
  }

  async function parseTikWm(urlStr, fallbackLabel = "TikTok") {
    const body = new URLSearchParams({ url: urlStr, hd: "1" });
    const res = await fetchJsonWithTimeout("https://www.tikwm.com/api/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body,
    });
    if (res.code !== 0 || !res.data) {
      throw new Error(res.msg || "解析未返回媒体信息");
    }
    const d = res.data;
    const title = d.title || `${fallbackLabel} 作品`;
    const author = d.author ? d.author.nickname || d.author.unique_id || "" : "";
    const cover = toHttps(d.origin_cover || d.cover || "");

    if (Array.isArray(d.images) && d.images.length > 0) {
      return {
        platformLabel: `${fallbackLabel} · 图集`,
        title,
        author,
        cover: toHttps(d.images[0]) || cover,
        duration: 0,
        type: "gallery",
        items: d.images.map((imgUrl, i) => ({
          label: `原图 ${i + 1}`,
          thumb: toHttps(imgUrl),
          url: toHttps(imgUrl),
          ext: "jpg",
        })),
      };
    }

    const variants = [];
    if (d.hdplay) variants.push({ label: "超清无水印", url: toHttps(d.hdplay), ext: "mp4" });
    if (d.play && d.play !== d.hdplay) variants.push({ label: "标准无水印", url: toHttps(d.play), ext: "mp4" });
    if (d.music) variants.push({ label: "原声配乐", url: toHttps(d.music), ext: "mp3" });

    if (!variants.length) throw new Error("未找到无水印视频流");
    return {
      platformLabel: fallbackLabel,
      title,
      author,
      cover,
      duration: d.duration || 0,
      type: "single",
      variants,
    };
  }

  function normalizeBugPkData(json, platformLabel) {
    if (!json || (json.code !== 200 && json.code !== 0) || !json.data) {
      throw new Error((json && json.msg) || "节点未返回有效媒体数据");
    }
    const d = json.data;
    const title = d.title || d.desc || `${platformLabel}作品`;
    const author = d.auther || d.author || (d.user && (d.user.name || d.user.nickname)) || "";
    const cover = toHttps(d.cover || d.imgurl || d.pic || "");

    // Multi-image / LivePhoto gallery check
    const images = Array.isArray(d.images) ? d.images : Array.isArray(d.pics) ? d.pics : [];
    if (images.length > 0 && !d.url && !d.video_url) {
      return {
        platformLabel: `${platformLabel} · 图集`,
        title,
        author,
        cover: toHttps(typeof images[0] === "string" ? images[0] : images[0].url) || cover,
        duration: 0,
        type: "gallery",
        items: images.map((entry, idx) => {
          if (typeof entry === "string") {
            return { label: `原图 ${idx + 1}`, thumb: toHttps(entry), url: toHttps(entry), ext: "jpg" };
          }
          const isLive = Boolean(entry.live_photo || entry.video_url);
          const mediaUrl = toHttps(entry.live_photo || entry.video_url || entry.url);
          return {
            label: isLive ? `实况 ${idx + 1}` : `原图 ${idx + 1}`,
            thumb: toHttps(entry.url || mediaUrl),
            url: mediaUrl,
            ext: isLive ? "mp4" : "jpg",
          };
        }),
      };
    }

    // Multi-part video list (e.g. Bilibili multi-P)
    if (Array.isArray(d.videos) && d.videos.length > 1) {
      return {
        platformLabel: `${platformLabel} · 合集`,
        title,
        author,
        cover,
        duration: 0,
        type: "gallery",
        items: d.videos.map((v, idx) => ({
          label: v.title || `片段 P${idx + 1}`,
          thumb: cover,
          url: toHttps(v.url || v.video_url),
          ext: "mp4",
        })),
      };
    }

    const singleVideoObj = Array.isArray(d.videos) && d.videos[0] ? d.videos[0] : null;
    const videoUrl = toHttps(d.url || d.video_url || (singleVideoObj && singleVideoObj.url) || "");
    if (!videoUrl) {
      if (images.length > 0) {
        return {
          platformLabel: `${platformLabel} · 图集`,
          title,
          author,
          cover: toHttps(typeof images[0] === "string" ? images[0] : images[0].url) || cover,
          duration: 0,
          type: "gallery",
          items: images.map((entry, idx) => {
            const u = toHttps(typeof entry === "string" ? entry : entry.url);
            return { label: `原图 ${idx + 1}`, thumb: u, url: u, ext: "jpg" };
          }),
        };
      }
      throw new Error("未提取到视频直链");
    }

    const variants = [{ label: "无水印视频", url: videoUrl, ext: "mp4" }];
    const musicUrl = toHttps(d.music_url || (typeof d.music === "string" ? d.music : d.music && d.music.url) || "");
    if (musicUrl) {
      variants.push({ label: "仅音频", url: musicUrl, ext: "mp3" });
    }

    return {
      platformLabel,
      title,
      author,
      cover,
      duration: (singleVideoObj && singleVideoObj.duration) || d.duration || 0,
      type: "single",
      variants,
    };
  }

  async function parseBilibili(urlStr) {
    // Clean tracking params on bilibili.com while keeping ?p=
    let cleanTarget = urlStr;
    try {
      const u = new URL(urlStr);
      if (u.hostname.endsWith("bilibili.com")) {
        const p = u.searchParams.get("p");
        u.search = p ? `?p=${encodeURIComponent(p)}` : "";
        cleanTarget = u.toString();
      }
    } catch {
      // keep raw
    }

    // Node 1: BugPK Bilibili (ACAO: *)
    try {
      const j1 = await fetchJsonWithTimeout(
        `https://api.bugpk.com/api/bilibili?url=${encodeURIComponent(cleanTarget)}`
      );
      return normalizeBugPkData(j1, "Bilibili");
    } catch {
      // Fall through to Node 2
    }

    // Node 2: Mir6 Bilibili (ACAO: *)
    const j2 = await fetchJsonWithTimeout(
      `https://api.mir6.com/api/bzjiexi?url=${encodeURIComponent(cleanTarget)}&type=json`
    );
    if (!j2 || j2.code !== 200 || !Array.isArray(j2.data) || !j2.data.length) {
      throw new Error((j2 && j2.msg) || "B站链接解析未返回结果");
    }
    const first = j2.data[0];
    return {
      platformLabel: "Bilibili",
      title: j2.title || first.title || "B站视频",
      author: (j2.user && j2.user.name) || "",
      cover: toHttps(j2.imgurl || ""),
      duration: first.duration || 0,
      type: "single",
      variants: [{ label: "高清 MP4", url: toHttps(first.video_url), ext: "mp4" }],
    };
  }

  async function parseDouyin(urlStr) {
    const endpoints = [
      `https://api.bugpk.com/api/douyin?url=${encodeURIComponent(urlStr)}`,
      `https://api.bugpk.com/api/short_videos?url=${encodeURIComponent(urlStr)}`,
    ];
    let lastErr = null;
    for (const ep of endpoints) {
      try {
        const j = await fetchJsonWithTimeout(ep);
        return normalizeBugPkData(j, "抖音");
      } catch (e) {
        lastErr = e;
      }
    }
    try {
      return await parseTikWm(urlStr, "抖音");
    } catch {
      throw new Error((lastErr && lastErr.message) || "抖音作品解析失败，请确认分享链接有效。");
    }
  }

  async function parseXiaohongshu(urlStr) {
    const endpoints = [
      `https://api.bugpk.com/api/xhs?url=${encodeURIComponent(urlStr)}`,
      `https://api.bugpk.com/api/short_videos?url=${encodeURIComponent(urlStr)}`,
    ];
    let lastErr = null;
    for (const ep of endpoints) {
      try {
        const j = await fetchJsonWithTimeout(ep);
        return normalizeBugPkData(j, "小红书");
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(
      (lastErr && lastErr.message) || "小红书解析失败（请从手机小红书点击「分享 → 复制链接」以携带访问令牌）。"
    );
  }

  async function parseViaCustomEndpoint(endpointBase, urlStr, platformLabel) {
    const resp = await fetchJsonWithTimeout(`${endpointBase}/`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: urlStr,
        videoQuality: "1080",
        filenameStyle: "basic",
      }),
    });

    // Compatible with both our included Cloudflare Worker schema and standard Cobalt v10 schema
    if (resp.ok && resp.data) {
      return resp.data;
    }
    if (resp.status === "redirect" || resp.status === "tunnel" || resp.status === "stream") {
      return {
        platformLabel,
        title: resp.filename ? resp.filename.replace(/\.\w+$/, "") : `${platformLabel} 媒体`,
        author: "",
        cover: "",
        duration: 0,
        type: "single",
        variants: [{ label: "原画视频", url: resp.url, ext: "mp4" }],
      };
    }
    if (resp.status === "picker" && Array.isArray(resp.picker)) {
      return {
        platformLabel: `${platformLabel} · 多媒体`,
        title: `${platformLabel} 图集`,
        author: "",
        cover: toHttps(resp.picker[0].thumb || resp.picker[0].url || ""),
        duration: 0,
        type: "gallery",
        items: resp.picker.map((p, i) => ({
          label: p.type === "video" ? `视频 ${i + 1}` : `原图 ${i + 1}`,
          thumb: toHttps(p.thumb || p.url),
          url: p.url,
          ext: p.type === "video" ? "mp4" : "jpg",
        })),
      };
    }
    throw new Error(resp.error || (resp.text ? String(resp.text) : "自定义节点未返回可下载链接"));
  }

  async function resolveAnyMedia(rawInput) {
    const cleanUrl = extractCleanUrl(rawInput);
    const platform = detectPlatform(cleanUrl);
    const customEndpoint = getCustomEndpoint();

    if (customEndpoint) {
      try {
        return await parseViaCustomEndpoint(customEndpoint, cleanUrl, platform.label);
      } catch (customErr) {
        if (platform.key === "youtube" || platform.key === "instagram") {
          throw customErr;
        }
      }
    }

    switch (platform.key) {
      case "twitter":
        return parseTwitter(cleanUrl);
      case "tiktok":
        return parseTikWm(cleanUrl, "TikTok");
      case "bilibili":
        return parseBilibili(cleanUrl);
      case "douyin":
        return parseDouyin(cleanUrl);
      case "xiaohongshu":
        return parseXiaohongshu(cleanUrl);
      case "kuaishou": {
        const j = await fetchJsonWithTimeout(`https://api.bugpk.com/api/ksjx?url=${encodeURIComponent(cleanUrl)}`);
        return normalizeBugPkData(j, "快手");
      }
      case "weibo": {
        const j = await fetchJsonWithTimeout(`https://api.bugpk.com/api/weibo?url=${encodeURIComponent(cleanUrl)}`);
        return normalizeBugPkData(j, "微博");
      }
      case "youtube":
      case "instagram":
        throw new Error(
          `${platform.label} 受跨站风控限制，请点击右上角齿轮填入仓库附带的免费 Cloudflare Worker 或 Cobalt 节点地址后解析。`
        );
      default: {
        const j = await fetchJsonWithTimeout(
          `https://api.bugpk.com/api/short_videos?url=${encodeURIComponent(cleanUrl)}`
        );
        return normalizeBugPkData(j, platform.label);
      }
    }
  }

  /* ---------------- UI State & Rendering ---------------- */
  function showNotice(msg) {
    if (!msg) {
      noticeBar.hidden = true;
      noticeBar.textContent = "";
      return;
    }
    noticeBar.textContent = msg;
    noticeBar.hidden = false;
  }

  function syncInputActions() {
    const hasVal = urlInput.value.trim().length > 0;
    clearBtn.hidden = !hasVal;
    if (!isBusy) {
      submitLabel.textContent = hasVal ? "解析" : "粘贴";
    }
  }

  function renderMediaCard(data) {
    currentMedia = data;
    selectedVariantIdx = 0;
    cachedShareFile = null;
    progressBox.hidden = true;
    shareBtn.hidden = true;
    ctaStack.classList.remove("is-split");

    platformBadge.textContent = data.platformLabel || "媒体";
    const durStr = formatDuration(data.duration);
    if (durStr) {
      durationBadge.textContent = durStr;
      durationBadge.hidden = false;
    } else {
      durationBadge.hidden = true;
    }

    coverImg.removeAttribute("src");
    if (data.cover) {
      mediaViewport.hidden = false;
      coverImg.onerror = () => {
        mediaViewport.hidden = true;
      };
      coverImg.src = data.cover;
    } else {
      mediaViewport.hidden = true;
    }

    mediaTitle.textContent = data.title || "未命名媒体";
    mediaAuthor.textContent = data.author || "";
    mediaAuthor.hidden = !data.author;

    if (data.type === "gallery" && Array.isArray(data.items) && data.items.length > 0) {
      singleControls.hidden = true;
      galleryControls.hidden = false;
      galleryGrid.innerHTML = "";

      data.items.forEach((item, idx) => {
        const tile = document.createElement("div");
        tile.className = "gallery-tile";

        const thumbBox = document.createElement("div");
        thumbBox.className = "gallery-thumb-box";
        if (item.thumb) {
          const img = document.createElement("img");
          img.alt = item.label;
          img.referrerPolicy = "no-referrer";
          img.onerror = () => {
            img.style.visibility = "hidden";
          };
          img.src = item.thumb;
          thumbBox.appendChild(img);
        }

        const badge = document.createElement("span");
        badge.className = "floating-badge";
        badge.textContent = item.label;
        thumbBox.appendChild(badge);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tile-save-btn";
        btn.textContent = "保存";
        btn.addEventListener("click", () => {
          downloadDirectOrBlob(item.url, sanitizeFilename(`${data.title}_${idx + 1}`, item.ext || "jpg"), btn);
        });

        tile.append(thumbBox, btn);
        galleryGrid.appendChild(tile);
      });
    } else {
      galleryControls.hidden = true;
      singleControls.hidden = false;
      const variants = data.variants || [];

      if (variants.length > 1) {
        variantSegments.innerHTML = "";
        variantSegments.hidden = false;
        variants.forEach((v, idx) => {
          const seg = document.createElement("button");
          seg.type = "button";
          seg.className = "segment-btn";
          seg.setAttribute("role", "radio");
          seg.setAttribute("aria-checked", idx === 0 ? "true" : "false");
          seg.textContent = v.label;
          seg.addEventListener("click", () => {
            selectedVariantIdx = idx;
            cachedShareFile = null;
            shareBtn.hidden = true;
            ctaStack.classList.remove("is-split");
            Array.from(variantSegments.children).forEach((el) => el.setAttribute("aria-checked", "false"));
            seg.setAttribute("aria-checked", "true");
            downloadBtn.textContent = v.ext === "mp3" || v.ext === "m4a" ? "下载音频" : "下载视频";
          });
          variantSegments.appendChild(seg);
        });
      } else {
        variantSegments.hidden = true;
      }

      const firstVar = variants[0] || { ext: "mp4" };
      downloadBtn.textContent = firstVar.ext === "mp3" || firstVar.ext === "m4a" ? "下载音频" : "下载视频";
    }

    mediaCard.hidden = false;
  }

  /* ---------------- Stream Blob Download & Native Camera Roll Share ---------------- */
  function canShareFiles() {
    return Boolean(window.isSecureContext && navigator.share && navigator.canShare && typeof File === "function");
  }

  function openFallbackDirectLink(url, filename) {
    const customWorker = getCustomEndpoint();
    // If user configured our Cloudflare Worker, route cross-origin blocked streams through `/stream` attachment relay
    if (customWorker && customWorker.includes("workers.dev")) {
      dlAnchor.href = `${customWorker}/stream?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`;
      dlAnchor.removeAttribute("target");
      dlAnchor.setAttribute("download", filename);
      dlAnchor.click();
      return;
    }
    dlAnchor.href = url;
    dlAnchor.setAttribute("target", "_blank");
    dlAnchor.setAttribute("download", filename);
    dlAnchor.click();
  }

  async function downloadDirectOrBlob(rawMediaUrl, filename, triggerBtn) {
    if (!rawMediaUrl || isBusy) return;
    const mediaUrl = toHttps(rawMediaUrl);
    isBusy = true;
    showNotice("");
    if (triggerBtn) triggerBtn.disabled = true;

    progressBox.hidden = false;
    progressBar.style.transform = "scaleX(0.05)";
    progressText.textContent = "正在拉取无水印文件…";
    progressPct.textContent = "0%";

    try {
      const resp = await fetch(mediaUrl, { referrerPolicy: "no-referrer" });
      if (!resp.ok || !resp.body) {
        throw new Error(`Stream HTTP ${resp.status}`);
      }

      const total = Number(resp.headers.get("content-length")) || 0;
      const ctype = resp.headers.get("content-type") || (filename.endsWith(".jpg") ? "image/jpeg" : "video/mp4");
      const reader = resp.body.getReader();
      const chunks = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (total > 0) {
          const pct = Math.min(99, Math.round((received / total) * 100));
          progressBar.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
          progressPct.textContent = `${pct}%`;
        } else {
          const mb = (received / (1024 * 1024)).toFixed(1);
          progressBar.style.transform = "scaleX(0.65)";
          progressPct.textContent = `${mb} MB`;
        }
      }

      const blob = new Blob(chunks, { type: ctype });
      const blobUrl = URL.createObjectURL(blob);

      progressBar.style.transform = "scaleX(1)";
      progressText.textContent = "已触发浏览器默认保存";
      progressPct.textContent = "100%";

      dlAnchor.removeAttribute("target");
      dlAnchor.href = blobUrl;
      dlAnchor.setAttribute("download", filename);
      dlAnchor.click();

      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);

      if (canShareFiles() && !filename.endsWith(".mp3") && blob.size <= 100 * 1024 * 1024) {
        const shareCandidate = new File([blob], filename, { type: ctype });
        if (navigator.canShare({ files: [shareCandidate] })) {
          cachedShareFile = shareCandidate;
          shareBtn.hidden = false;
          ctaStack.classList.add("is-split");
        }
      }
    } catch {
      // Cross-origin CDN without ACAO header: open direct no-referrer stream seamlessly
      progressBar.style.transform = "scaleX(1)";
      progressText.textContent = "已唤起原片直链下载（长按视频或浏览器菜单即可保存）";
      progressPct.textContent = "就绪";
      openFallbackDirectLink(mediaUrl, filename);
    } finally {
      isBusy = false;
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  downloadBtn.addEventListener("click", () => {
    if (!currentMedia || !currentMedia.variants) return;
    const chosen = currentMedia.variants[selectedVariantIdx] || currentMedia.variants[0];
    if (!chosen) return;
    downloadDirectOrBlob(chosen.url, sanitizeFilename(currentMedia.title, chosen.ext || "mp4"), downloadBtn);
  });

  shareBtn.addEventListener("click", async () => {
    if (!cachedShareFile) return;
    try {
      await navigator.share({ files: [cachedShareFile], title: cachedShareFile.name });
    } catch {
      // User dismissed share sheet
    }
  });

  /* ---------------- Parse Submission & One-Tap Paste ---------------- */
  async function executeParse(rawText) {
    const trimmed = (rawText || "").trim();
    if (!trimmed || isBusy) return;

    isBusy = true;
    showNotice("");
    mediaCard.hidden = true;
    submitBtn.disabled = true;
    submitLabel.textContent = "解析中…";

    try {
      const parsed = await resolveAnyMedia(trimmed);
      renderMediaCard(parsed);
    } catch (err) {
      showNotice(err.message || "无法解析该链接，请检查分享链接是否完整有效。");
    } finally {
      isBusy = false;
      submitBtn.disabled = false;
      syncInputActions();
    }
  }

  parseForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const existing = urlInput.value.trim();
    if (existing) {
      executeParse(existing);
      return;
    }

    if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.readText === "function") {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          urlInput.value = clip.trim();
          prevWasEmpty = false;
          syncInputActions();
          executeParse(clip);
          return;
        }
      } catch {
        // Fall through to input focus
      }
    }

    urlInput.focus();
  });

  clearBtn.addEventListener("click", () => {
    urlInput.value = "";
    prevWasEmpty = true;
    showNotice("");
    mediaCard.hidden = true;
    currentMedia = null;
    syncInputActions();
    urlInput.focus();
  });

  urlInput.addEventListener("input", () => {
    const val = urlInput.value.trim();
    syncInputActions();
    if (imeDebounce) {
      clearTimeout(imeDebounce);
      imeDebounce = null;
    }
    if (prevWasEmpty && val.length >= 12 && ASCII_URL_RE.test(val)) {
      imeDebounce = setTimeout(() => executeParse(urlInput.value), 280);
    }
    prevWasEmpty = val.length === 0;
  });

  urlInput.addEventListener("paste", (ev) => {
    const pasted = (ev.clipboardData || window.clipboardData)?.getData("text") || "";
    if (pasted.trim()) {
      prevWasEmpty = false;
      setTimeout(() => {
        syncInputActions();
        executeParse(urlInput.value || pasted);
      }, 25);
    }
  });

  document.addEventListener("paste", (ev) => {
    if (document.activeElement === urlInput || !settingsBackdrop.hidden) return;
    const pasted = (ev.clipboardData || window.clipboardData)?.getData("text") || "";
    if (pasted.trim()) {
      urlInput.value = pasted.trim();
      prevWasEmpty = false;
      syncInputActions();
      executeParse(pasted);
    }
  });

  /* ---------------- URL Query Shortcut (`?q=...`) ---------------- */
  syncInputActions();
  const qParam = new URLSearchParams(window.location.search).get("q") || new URLSearchParams(window.location.search).get("url");
  if (qParam && qParam.trim()) {
    urlInput.value = qParam.trim();
    prevWasEmpty = false;
    syncInputActions();
    executeParse(qParam.trim());
  }
})();
