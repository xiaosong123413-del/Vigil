# Vigil for Windows

让 AI 帮你专注 —— 实时分析屏幕，走神就把你拉回来。Windows 版（Electron + React）。

> 本项目是 macOS 应用 [ccmilu/Vigil](https://github.com/ccmilu/Vigil) 的 Windows 移植，遵循 **GPL-3.0**，原作者 Jason / ccmilu。行为、提示词、阈值尽量 1:1 还原，平台能力换成 Windows 等价实现。

## 它做什么

写一句目标 → 选时长 → AI 每 5 秒看一眼你的屏幕，判断你处于哪一档 →

| 档 | 提醒 |
|---|---|
| 专注 | 安静陪着（顶部胶囊收起，绿色）|
| 走神（持续）| 顶部悬浮胶囊展开黄色轻提示 |
| 分心 | 系统通知 + 全屏遮罩「回来一下」+ 声音 + 胶囊红色 |
| 闲置（人离开）| 胶囊橙色 + 声音反复，直到你回来动鼠标键盘 |

结束给 AI 复盘（专注/走神/分心/闲置占比 + 一段反思）+ 历史时间轴（每帧截图）+ 连续天数 streak。

## 演示

🎥 录屏见 PR 描述（开始专注 → 走神被胶囊拉回 → 分心全屏遮罩 → 结束复盘）。

<!-- 截图/录屏待补：可放 docs/shots/ 或直接附在 PR 里 -->

## 隐私

截图只在本机处理，Vigil 本身不收集数据。接本地模型（LM Studio / Ollama）可让画面完全不离开电脑。API key 用 Windows DPAPI（`safeStorage`）加密落盘。

## 配置 AI 服务

首启会引导你加一个 Provider，常用：

| Provider | Base URL | Model |
|---|---|---|
| LM Studio（本地）| `http://127.0.0.1:1234/v1` | 加载的多模态模型 |
| Ollama（本地）| `http://127.0.0.1:11434/v1` | 加载的多模态模型 |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |

任何 OpenAI 兼容厂商（Kimi / 豆包 / 智谱 / 千问 / OpenRouter / SiliconFlow 等）同理，填 Base URL + API key + 视觉模型。

## 开发

```bash
npm install
npm test          # 运行单元测试（vitest，纯逻辑层）
npm run dev       # 开发模式启动（需为 Electron 重建原生模块，见下）
npm run build     # 编译 main / preload / renderer
npm run pack      # 打包 Windows 安装包到 dist/
```

### 原生模块说明

`better-sqlite3` / `get-windows` 是原生模块，有两套 ABI：
- `npm test` 在 Node 下跑，需要 **Node ABI**（`npm install` 默认就是）。
- `npm run dev` 在 Electron 下跑，需要 **Electron ABI**：`npx @electron/rebuild -f -w better-sqlite3,get-windows`。
- `npm run pack` 由 electron-builder 自动为 Electron 重建，安装包无需手动处理。

## 技术栈

Electron 33 · electron-vite · React 18 · TypeScript · better-sqlite3 · electron-store · get-windows · vitest · electron-builder。

- 截屏：`desktopCapturer`（抓活动窗口所在显示器，长边 1660，JPEG 0.75）
- 去重：256 位 dHash（汉明距离 < 30 且距上次 AI < 30s 则跳过）
- 空闲：`powerMonitor.getSystemIdleTime()`
- 前台应用：`get-windows`
- 灵动岛对应物：顶部居中悬浮黑药丸（独立置顶窗口）

## 与原版的差异（macOS 原版 → Windows 移植）

本项目从零用 Electron/React/TS 重写，不复用原版任何 Swift 代码；沿用原版的**行为设计**（专注分档、阈值、提示词、节奏、声/光反馈模型），把所有 macOS 专有能力换成 Windows 等价实现。

**平台能力替换**

| 能力 | 原版 macOS | 本移植 Windows |
|---|---|---|
| 语言 / 框架 | Swift（AppKit / SwiftUI）| Electron 33 + React 18 + TypeScript |
| 截屏 | ScreenCaptureKit / CGWindow | Electron `desktopCapturer`（活动窗口所在显示器）|
| 前台应用识别 | NSWorkspace / Accessibility | `get-windows` |
| 空闲检测 | IOKit / CGEventSource idle | `powerMonitor.getSystemIdleTime()` |
| 灵动岛 | Dynamic Island / 刘海 | 顶部居中悬浮黑药丸（独立置顶窗口）|
| 全屏遮罩 | macOS 置顶窗口 | 无边框置顶 `BrowserWindow` |
| 密钥存储 | Keychain | Windows DPAPI（`safeStorage`）|
| 本地数据 | 原版本地存储 | `better-sqlite3` + `electron-store` |
| 提示音 | 原版音效 | 自合成 3 音（设置可换）|

**1:1 还原的行为常量**：5 秒抓一帧；dHash 16×16、汉明距离阈值 30；idle 60s 判离开、软提醒 120s 后每 30s 重复；走神 120s 后每 60s 重复；分心间隔 30s、第 3 次可 suppress；分类 temp 0.3 / 复盘 temp 0.7。图标复用原版。

**本移植新增（原版没有）**

- 上下文感知收集箱：热键 / 胶囊 ⊕ 速记小窗 + 识图（视觉模型）+ 直读 Obsidian 任务清单，AI 判断归属项目 / 新建 / 追记，确认后写入 TaskNote。
- 专注条时间进度条（胶囊静息底线 + 展开面板）。

数据全部存在本机（`better-sqlite3` + `electron-store`），不联任何云。

## License

[GPL-3.0](LICENSE) · 衍生自 [ccmilu/Vigil](https://github.com/ccmilu/Vigil)。修改声明见 [NOTICE](NOTICE)。
