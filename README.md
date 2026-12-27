# 随我听 · 无损音乐空间 (SuiWoTing)

基于开放音乐资源（`flac.music.hi.cn`）打造的**品牌化赛博科技风个人无损音乐网站**，首页内置八大音乐分类频道（经典老歌、红歌精选、流行音乐、DJ 热曲、影视金曲、一人一首成名曲、治愈民谣、纯音乐），手机端提供类原生 App 交互体验，零服务器部署。

## 核心特性

- **赛博玻璃科技 UI**：深空暗色磨砂界面、霓虹青/紫频谱可视化、全息旋转唱片、响应式桌面三栏工作台 + 移动端原生底部导航。
- **在线试听 + 实时同步歌词**：
  - 自动拉取并本地缓存标准 LRC 时间轴歌词（支持双语翻译合并）。
  - 桌面端右侧实时滚动歌词 + 一键全屏沉浸声场；手机端迷你播放器实时歌词条 + 全屏唱片/歌词切换。
  - 点击任意歌词行跳转进度、支持 `-0.5s / +0.5s` 歌词微调、一键复制与下载 `.lrc`。
- **收藏歌单 & 歌曲管理中心**：
  - 我喜欢的音乐、无限新建/编辑/排序/删除自建歌单。
  - 跨天签名自动刷新：收藏很久的歌再次点击播放也能自动重新解析有效播放链接。
  - 完整歌曲管理：按标签/备注/无损/收藏/本地筛选排序、批量加入歌单/收藏/删除、支持直接导入本地 MP3/FLAC/WAV + `.lrc` 歌词播放。
- **多音质无损下载**：支持 `FLAC (2000K)`、`MP3 (320K / 128K)` 音频下载及 `LRC` 歌词下载。
- **零服务器跨设备云同步**：支持 **GitHub Gist** 私有云同步（仅需 GitHub 账号 Token）+ 本地 JSON 备份导入导出。

---

## 本地立即体验（无需安装 Node.js）

只需系统自带的 Python 3：

```bash
python3 dev_server.py
```

然后在浏览器打开：`http://localhost:8787`（手机连接同一 Wi-Fi 可通过电脑局域网 IP 访问）。

---

## 0 元免服务器公网部署方案（仅需 GitHub 账号）

> 为什么不能只把静态 HTML 扔到 GitHub Pages 就直接请求 `flac.music.hi.cn`？  
> 因为源站没有开放浏览器跨域头（CORS），纯浏览器直连会被拦截。本项目已内置 **Vercel / Cloudflare 无服务器转发函数**，无需买服务器，用你的 GitHub 账号即可免费上线！

### 方案一：GitHub + Vercel 一键部署（最推荐，20 秒全功能永久 HTTPS）

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fzhounengshan%2Faether-music)

1. 点击上方按钮（或访问 [vercel.com](https://vercel.com) 用 GitHub 登录导入 `zhounengshan/aether-music`）。
2. 保持默认配置直接点 **Deploy**。
3. 等待 20 秒即可获得专属域名（如 `https://aether-music-xxx.vercel.app`），内置的 `api/proxy.js` 会自动生效，手机和电脑直接打开即可搜歌、在线听无损和看实时歌词！

### 方案二：GitHub + Cloudflare Pages（国内访问更稳定，支持代理流式重命名下载）

1. 用 GitHub 登录 [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**。
2. 选择 `aether-music` 仓库，Build command 留空，Output directory 填 `.`，点击部署。
3. 内置的 `functions/api/proxy.js` 自动启用，支持无损 FLAC 流式重命名下载。

### 方案三：纯 GitHub Pages + Cloudflare Worker

1. 本仓库已开启 GitHub Pages（`main` 分支根目录），静态地址为 `https://zhounengshan.github.io/aether-music/`。
2. 在 Cloudflare 创建一个免费 Worker，粘贴本项目中的 `cloudflare-worker.js` 并部署。
3. 打开你的 GitHub Pages 音乐网站 → 进入「**引擎与云同步**」→ 填入 Worker 地址保存即可。

---

## 手机端与电脑端歌单云同步（GitHub Gist）

1. 登录 GitHub → **Settings → Developer settings → Personal access tokens → Tokens (classic)** → 新建 Token，**仅勾选 `gist` 权限**。
2. 在本网站「**引擎与云同步**」中填入 Token：
   - 电脑端点击「**推送到 GitHub 云端**」；
   - 手机端填入同一 Token 后点击「**从 GitHub 云端拉取合并**」即可完成同步！

## 桌面端快捷键

- `Space`：播放 / 暂停
- `L`：打开 / 关闭沉浸全屏歌词界面
- `/`：快速聚焦搜索框
- `←` / `→`：快退 / 快进 5 秒
- `Cmd/Ctrl + ←` / `→`：上一曲 / 下一曲
