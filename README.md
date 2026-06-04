# 微信文档下载器 · WeChat Doc Downloader

> 通过 Puppeteer 自动化下载**腾讯文档 / 微信文档**中禁止下载但允许预览的受限文件。

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-green)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)](https://github.com)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

---

## 🎯 解决什么问题？

微信文档（`drive.weixin.qq.com`）中的文件，分享者可以设置 **禁止下载、仅允许预览**。此时页面上没有下载按钮，所有下载 API 返回错误码 `-28010`。

本工具利用浏览器自动化技术，**逐页截图 + 合并 PDF**，帮你在合法授权下获取文档副本。

| 场景 | 传统方式 | 本工具 |
|------|---------|--------|
| 33页 PDF | 手动截图33次，逐张保存，合并 | 一键自动化 |
| 100页 PPT | 截图到手酸 | 全自动 |
| 受限 Word | 无解 | 自动导出 |

---

## 🏗️ 核心原理

微信文档使用 **WebOffice**（企业微信文档引擎）渲染文件：

```
drive.weixin.qq.com                    ← 外层 SPA 页面
  └─ iframe: diskpreview/preview      ← 预览外壳
      └─ iframe: weboffice.work.weixin.qq.com/office/
                                       ← 文档渲染引擎
          └─ .pdf-page-mount           ← 滚动容器（总高度极大）
              ├─ .pdf-page:nth-child(1) → canvas ✅ 已渲染
              ├─ .pdf-page:nth-child(2) → canvas ⏳ 懒加载
              └─ .pdf-page:nth-child(N) → canvas ⏳ 懒加载
```

**关键发现**：
- 每页 PDF 渲染为一个 `<canvas>` 元素（1026×596）
- 页面采用**虚拟滚动 + 懒加载**：只有滚动到视口内的页面才会渲染
- `body.drive_auth_noDownload` → 下载 API 被禁用
- 必须用 `scrollIntoView()` 而非手动 `scrollTop` 触发渲染
- 复用 Chrome 用户配置目录 → 保留微信/企业微信登录 Cookie

---

## 🚀 快速开始

### 前置条件

1. **Node.js >= 18**：[下载安装](https://nodejs.org/)
2. **Chrome 浏览器**：已安装
3. **在 Chrome 中登录微信文档**：先在 Chrome 中打开一次 `drive.weixin.qq.com` 并扫码登录

### 安装

```bash
git clone https://github.com/ayoowee/wechat-doc-downloader.git
cd wechat-doc-downloader
npm install
```

### 使用

#### 1. 修改 URL

编辑 `src/download.js`，将 `URL` 改为你的文档链接：

```javascript
const URL = 'https://drive.weixin.qq.com/s?k=YOUR_SHARE_CODE#/preview?fileId=YOUR_FILE_ID';
```

也可自定义输出文件名：

```javascript
const OUTPUT_FILENAME = 'my_document.pdf';
```

#### 2. 关闭 Chrome

**⚠️ 重要**：Puppeteer 需要独占 Chrome 的用户配置目录，运行前必须**完全退出 Chrome**：

```bash
# macOS
Cmd + Q

# Windows / Linux
# 完全关闭所有 Chrome 窗口和后台进程
```

#### 3. 运行

```bash
npm run download
```

Chrome 会自动打开，你将看到文档加载和逐页翻动的过程。完成后 PDF 保存在 `~/Downloads/`。

#### 4. 验证

建议快速翻阅 PDF 检查前、中、后几页的完整性。

---

## 📖 命令行参数

```bash
# 下载（默认）
npm run download

# 诊断模式：探索页面结构（适配未知文档类型时使用）
npm run diagnose
```

---

## 🔧 高级配置

`src/download.js` 中的可调参数：

```javascript
const WAIT_INITIAL = 20000;    // 初始加载等待 (ms)，网络慢可加大
const WAIT_RENDER = 500;       // 每页渲染轮询间隔 (ms)
const MAX_RENDER_RETRIES = 40; // 每页最大等待次数 (40 × 500ms = 20s)
```

---

## 🧪 诊断模式

当文档不是标准 PDF（PPT、Word 等），页面选择器可能不同。先运行诊断脚本：

```bash
# 先编辑 src/diagnose.js 中的 URL
npm run diagnose
```

诊断输出包括：
- 所有 iframe 及其 URL
- Weboffice 内部的 Canvas/Img 元素信息
- 滚动容器和页面容器候选
- 工具栏按钮列表
- 所有 XHR/Fetch API 请求

根据诊断结果调整 `src/download.js` 中的选择器（如 `.pdf-page` → `.slide`）。

---

## 📁 项目结构

```
wechat-doc-downloader/
├── README.md              ← 本文件
├── package.json           ← Node 项目配置
├── .gitignore             ← Git 忽略规则
├── LICENSE                ← MIT 许可证
└── src/
    ├── download.js        ← 主下载脚本（核心）
    └── diagnose.js        ← 诊断脚本（调试用）
```

---

## ❓ 常见问题

<details>
<summary><b>启动报错 "请先 Cmd+Q 关闭 Chrome"</b></summary>

Puppeteer 需要独占 Chrome 用户配置目录。完全退出 Chrome（不是只关窗口），确保 Dock 里没有小点。如果还是失败，运行 `ps aux | grep Chrome` 检查残留进程。
</details>

<details>
<summary><b>截图全是同一页 / 只有前几页有内容</b></summary>

懒加载未触发。检查是否正确使用了 `scrollIntoView({ block: 'center' })` 而非手动设置 `scrollTop`。也可能需要增加 `WAIT_RENDER` 等待时间。
</details>

<details>
<summary><b>截图文件太小（< 5KB），PDF 空白</b></summary>

Canvas 元素未能正确截图。尝试：
1. 增加 `WAIT_INITIAL`（初始等待时间）
2. 检查页面是否需要手动验证码
3. 使用诊断脚本查看 DOM 结构
</details>

<details>
<summary><b>能用于 PPT / Word / Excel 吗？</b></summary>

同一原理适用。但不同文档类型的 DOM 选择器可能不同（`.slide` / `.section` 等）。先用 `npm run diagnose` 探索，再修改下载脚本中的选择器。
</details>

<details>
<summary><b>Windows / Linux 能用吗？</b></summary>

能。需要修改 `download.js` 中的两处路径：

```javascript
// macOS
const CHROME_PROFILE = path.join(homedir(), 'Library/Application Support/Google/Chrome/Default');
executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',

// Windows
const CHROME_PROFILE = path.join(homedir(), 'AppData/Local/Google/Chrome/User Data/Default');
executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',

// Linux
const CHROME_PROFILE = path.join(homedir(), '.config/google-chrome/Default');
executablePath: '/usr/bin/google-chrome',
```
</details>

<details>
<summary><b>遇到了验证码怎么办？</b></summary>

脚本运行时会打开一个可见的 Chrome 窗口。在等待阶段（`WAIT_INITIAL` 秒内）手动完成验证码即可。
</details>

---

## ⚠️ 免责声明

本工具仅供**合法授权范围内**的个人使用：
- ✅ 下载你自己上传的文件
- ✅ 下载分享者授权你查看的文件
- ❌ 请勿用于未授权批量抓取
- ❌ 请勿分发受版权保护的内容
- ❌ 请遵守腾讯文档/微信文档的服务条款

---

## 📄 License

MIT © [WeChat Doc Downloader](https://github.com)
