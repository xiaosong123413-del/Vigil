# Vigil 自习模式（克隆 innook / 专注一隅）实施计划

## 背景
把 innook.cn（专注一隅，沉浸式 AI 自习室）的体验克隆进 Vigil，作为**第二个模式**。
- **工作模式**（现有）：AI 看屏判专注，需要用电脑。不动。
- **自习模式**（本期新建）：全屏实景氛围 + 番茄钟 + 今日目标 + 音乐打卡。**不看屏**（用户明确），你对着它学习/看书。

innook 实测：动态背景 = 全屏 `<video loop muted>`（cinemagraph）+ 1 张 poster 兜底；声音 = `<audio>` 音乐 + 环境音双路；素材挂腾讯云 COS（**版权，不可扒**）。

## 架构
- 自习模式**纯渲染层 + 番茄计时器**，不走 captureLoop / AI / 胶囊 / 遮罩（因此无点击拦截风险）。
- 每个场景 = 静态图/渐变(必备) + 循环视频(可选)；视频没好用静态图 + 缓慢 Ken Burns 兜底，引擎永远能跑。
- 进自习室 → 主窗 `setFullScreen(true)`（用户选全屏氛围）；退出 → 还原。
- 完成 → 更新 streak（连续打卡含自习日）+ 轻复盘（完成几段番茄/总时长/目标），**不掺 AI 专注比例**。

## 分期
- **P1 引擎（本期）**：模式选择(home 加自习入口) + 自习配置页(场景网格 + 今日目标 + 时长 + 番茄) + 沉浸室骨架(全屏渐变场景 + 底部玻璃番茄条 + 右上历史/设置 + 设置面板场景快切) + 番茄 work/break 分段 + 轻复盘 + studyCheckin 更新 streak。**场景用静态渐变兜底，先跑通**。
- **P2 素材**：fal.ai 生成专属「专注一隅」风格循环视频 + 环境音/轻音乐（独立验收）；双路音量音乐系统。
- **P3 收尾**：场景真实图/视频铺开 + 自习历史进 DB + 离线打包。

## P1 文件
- `src/renderer/src/scenes.ts`：SCENES 列表(id/name/tag/gradient)。
- `src/renderer/src/StudyMode.tsx`：config→room→review 全流程 + 番茄计时器。
- `App.tsx`：home 加「自习模式」入口 + `study` view 路由到 StudyMode。
- `types.ts`/`preload`：`enterStudy(on)`(全屏切换)、`studyCheckin(seconds)`(更新打卡)。
- `ipc.ts`：`enter-study`→mainWindow setStudyFullscreen；`study-checkin`→saveStreak(applySession)。
- `mainWindow.ts`：`setStudyFullscreen(on)`。

## 状态
P1 进行中。
