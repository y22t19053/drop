# Drop

> **Zero-build static multi-platform video & LivePhoto extractor running directly on GitHub Pages, with an optional single-file Cloudflare Worker edge relay.**

**Live Web App:** [https://y22t19053.github.io/drop/](https://y22t19053.github.io/drop/) · **License:** [MIT](./LICENSE)

### English Summary

- **100% Static & Instant:** Runs directly on GitHub Pages with zero build step or persistent backend server; installable as a mobile/desktop PWA.
- **Share-Text URL Extraction:** Paste raw share text from X (Twitter), TikTok, Xiaohongshu, Douyin, or Bilibili and automatically strip tracking text to resolve clean media streams (MP4, LivePhoto motion photos, multi-image galleries).
- **Resilient Multi-Node Fallback + Private Edge Worker:** Built-in client-side fallback mesh paired with an optional single-file [`worker/worker.js`](./worker/worker.js) deployable to Cloudflare Workers (supports private high-concurrency parsing and self-hosted Cobalt bridging).

---

零构建依赖、纯静态托管的多平台无水印视频与实况图集提取网页。直接挂载于 **GitHub Pages**，手机与桌面浏览器随时打开即用。

## 特性

- **纯静态即开即用**：无需开机挂后台服务器，无需扫码配局域网，手机在 5G 或 Wi-Fi 下打开网址即可提取保存。
- **口令自动剥离**：直接粘贴整段带文案的分享口令（抖音、小红书、B站、TikTok、X 等），自动识别真实链接。
- **多节点容灾网格**：内置跨域直连解析链路（支持无水印 MP4、实况 LivePhoto、多图合集、多视频推文），支持浏览器流式进度保存与 iOS 系统分享入相册。
- **光学磨砂玻璃界面**：遵循 Apple Liquid Glass 材质与同心圆角规范，原生适配浅色与深色模式，支持 PWA 添加至手机主屏幕。
- **可选私有边缘加速**：仓库附带单文件 [`worker/worker.js`](./worker/worker.js)，可免费一键部署至 Cloudflare Workers 解锁私有高并发解析与 Cobalt 实例桥接。

## 部署到 GitHub Pages（1 分钟上线）

1. 将本仓库推送到你的 GitHub 公开仓库。
2. 进入仓库 **Settings → Pages → Build and deployment**。
3. 将 **Source** 设为 **GitHub Actions**（本仓库已内置 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)），或直接选择 `Deploy from a branch` → `main / (root)`。
4. 等待约 30 秒，访问生成的 `https://<你的用户名>.github.io/<仓库名>/`，在手机浏览器中选择「添加到主屏幕」即可日常随手取用。

## 可选：部署私有 Cloudflare Worker

若希望拥有独立免限频的抖音/小红书解析节点，或桥接自建 Cobalt 实例以支持 YouTube：

1. 登录 Cloudflare Dashboard → **Workers & Pages** → 创建新 Worker。
2. 将 [`worker/worker.js`](./worker/worker.js) 的内容粘贴并点击 **Deploy**。
3. 打开 Drop 页面右上角齿轮图标，填入你的 `https://xxx.workers.dev` 地址保存即可。

## 开源协议

[MIT License](./LICENSE)
