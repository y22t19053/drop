/**
 * Drop Edge Worker — Optional Zero-Cost Serverless Parser & Stream Relay
 * Deploy free on Cloudflare Workers to unlock private Douyin / Xiaohongshu / Bilibili / Cobalt parsing
 * and attachment-forced MP4 streaming with zero server maintenance.
 */

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

function isPublicHttpUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)
    ) {
      return false;
    }
    return h.includes(".");
  } catch {
    return false;
  }
}

function extractBalancedJson(html, marker) {
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = html.indexOf("{", idx + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let out = "";
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
    } else if (ch === "{") {
      depth++;
      out += ch;
    } else if (ch === "}") {
      depth--;
      out += ch;
      if (depth === 0) return JSON.parse(out);
    } else if (ch === "u" && html.startsWith("undefined", i)) {
      const prev = html[i - 1] || " ";
      const next = html[i + 9] || " ";
      if (!/[A-Za-z0-9_]/.test(prev) && !/[A-Za-z0-9_]/.test(next)) {
        out += "null";
        i += 8;
        continue;
      }
      out += ch;
    } else {
      out += ch;
    }
  }
  return null;
}

async function parseDouyinEdge(targetUrl) {
  const r1 = await fetch(targetUrl, { headers: { "User-Agent": MOBILE_UA }, redirect: "follow" });
  const finalUrl = r1.url;
  let html = await r1.text();
  const idMatch = /\/(?:video|note|slides)\/(\d+)/.exec(finalUrl) || /[?&]modal_id=(\d+)/.exec(finalUrl);
  if (idMatch && !html.includes("window._ROUTER_DATA")) {
    const r2 = await fetch(`https://www.iesdouyin.com/share/video/${idMatch[1]}/`, {
      headers: { "User-Agent": MOBILE_UA },
    });
    html = await r2.text();
  }
  const router = extractBalancedJson(html, "window._ROUTER_DATA");
  if (!router || !router.loaderData) throw new Error("抖音页面未返回路由数据");
  let item = null;
  for (const val of Object.values(router.loaderData)) {
    const list = val?.videoInfoRes?.item_list;
    if (Array.isArray(list) && list[0]) {
      item = list[0];
      break;
    }
  }
  if (!item) throw new Error("未找到抖音作品详情");
  const title = item.desc || "抖音作品";
  const author = item.author?.nickname || "";
  const cover = (item.video?.cover?.url_list?.[0] || "").replace(/^http:\/\//, "https://");

  if (Array.isArray(item.images) && item.images.length > 0) {
    return {
      platformLabel: "抖音 · 图集",
      title,
      author,
      cover,
      duration: 0,
      type: "gallery",
      items: item.images.map((img, i) => {
        const liveUrl = img.video?.play_addr?.url_list?.[0]?.replace("playwm", "play")?.replace(/^http:\/\//, "https://");
        const picUrl = (img.url_list?.find((u) => !u.includes(".webp")) || img.url_list?.[0] || "").replace(
          /^http:\/\//,
          "https://"
        );
        return {
          label: liveUrl ? `实况 ${i + 1}` : `原图 ${i + 1}`,
          thumb: picUrl,
          url: liveUrl || picUrl,
          ext: liveUrl ? "mp4" : "jpg",
        };
      }),
    };
  }

  const rawPlay = item.video?.play_addr?.url_list?.[0];
  if (!rawPlay) throw new Error("未提取到抖音无水印流");
  return {
    platformLabel: "抖音",
    title,
    author,
    cover,
    duration: item.video?.duration ? item.video.duration / 1000 : 0,
    type: "single",
    variants: [{ label: "无水印原画", url: rawPlay.replace("playwm", "play").replace(/^http:\/\//, "https://"), ext: "mp4" }],
  };
}

async function parseXhsEdge(targetUrl) {
  const resp = await fetch(targetUrl, { headers: { "User-Agent": DESKTOP_UA }, redirect: "follow" });
  const html = await resp.text();
  const state = extractBalancedJson(html, "window.__INITIAL_STATE__");
  if (!state) throw new Error("小红书未返回初始状态数据");
  let note = state?.noteData?.data?.noteData || null;
  if (!note && state?.note?.noteDetailMap) {
    for (const entry of Object.values(state.note.noteDetailMap)) {
      if (entry?.note) {
        note = entry.note;
        break;
      }
    }
  }
  if (!note) throw new Error("请从手机小红书复制带访问令牌的分享链接");
  const title = note.title || note.desc || "小红书笔记";
  const author = note.user?.nickname || "";
  const cover = (note.imageList?.[0]?.urlDefault || "").replace(/^http:\/\//, "https://");
  const h264 = note.video?.media?.stream?.h264;
  if (Array.isArray(h264) && h264[0]?.masterUrl) {
    return {
      platformLabel: "小红书",
      title,
      author,
      cover,
      duration: 0,
      type: "single",
      variants: [{ label: "无水印原画", url: h264[0].masterUrl.replace(/^http:\/\//, "https://"), ext: "mp4" }],
    };
  }
  const imgs = note.imageList || [];
  if (!imgs.length) throw new Error("小红书笔记不含可提取媒体");
  return {
    platformLabel: "小红书 · 图集",
    title,
    author,
    cover,
    duration: 0,
    type: "gallery",
    items: imgs.map((im, idx) => {
      const lp = im.livePhoto && im.stream?.h264?.[0]?.masterUrl;
      const pic = (im.urlDefault || im.url || "").replace(/^http:\/\//, "https://");
      return {
        label: lp ? `实况 ${idx + 1}` : `原图 ${idx + 1}`,
        thumb: pic,
        url: (lp || pic).replace(/^http:\/\//, "https://"),
        ext: lp ? "mp4" : "jpg",
      };
    }),
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);

    // Attachment stream relay for mobile browsers
    if (request.method === "GET" && reqUrl.pathname === "/stream") {
      const target = reqUrl.searchParams.get("url") || "";
      const filename = reqUrl.searchParams.get("filename") || "drop_media.mp4";
      if (!isPublicHttpUrl(target)) {
        return Response.json({ ok: false, error: "Invalid target URL" }, { status: 400, headers: CORS_HEADERS });
      }
      const upstream = await fetch(target, {
        headers: { "User-Agent": MOBILE_UA },
        redirect: "follow",
      });
      const headers = new Headers(CORS_HEADERS);
      headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/octet-stream");
      if (upstream.headers.get("Content-Length")) {
        headers.set("Content-Length", upstream.headers.get("Content-Length"));
      }
      headers.set("Content-Disposition", `attachment; filename="media.mp4"; filename*=UTF-8''${encodeURIComponent(filename)}`);
      return new Response(upstream.body, { status: upstream.status, headers });
    }

    if (request.method !== "POST") {
      return Response.json({ ok: true, service: "drop-edge-worker" }, { headers: CORS_HEADERS });
    }

    try {
      const { url } = await request.json();
      if (!isPublicHttpUrl(url)) {
        return Response.json({ ok: false, error: "请提供有效的公开视频链接" }, { status: 400, headers: CORS_HEADERS });
      }
      const host = new URL(url).hostname.toLowerCase();
      if (host.includes("douyin.com") || host.includes("iesdouyin.com")) {
        const data = await parseDouyinEdge(url);
        return Response.json({ ok: true, data }, { headers: CORS_HEADERS });
      }
      if (host.includes("xiaohongshu.com") || host.includes("xhslink.")) {
        const data = await parseXhsEdge(url);
        return Response.json({ ok: true, data }, { headers: CORS_HEADERS });
      }
      if (env && env.COBALT_API_URL) {
        const cobaltHeaders = { Accept: "application/json", "Content-Type": "application/json" };
        if (env.COBALT_API_KEY) cobaltHeaders.Authorization = `Api-Key ${env.COBALT_API_KEY}`;
        const cResp = await fetch(env.COBALT_API_URL, {
          method: "POST",
          headers: cobaltHeaders,
          body: JSON.stringify({ url, videoQuality: "1080", filenameStyle: "basic" }),
        });
        const cJson = await cResp.json();
        return Response.json(cJson, { status: cResp.status, headers: CORS_HEADERS });
      }
      return Response.json({ ok: false, error: "未配置上游 Cobalt 实例" }, { status: 422, headers: CORS_HEADERS });
    } catch (err) {
      return Response.json({ ok: false, error: err.message || "Edge parse failed" }, { status: 500, headers: CORS_HEADERS });
    }
  },
};
