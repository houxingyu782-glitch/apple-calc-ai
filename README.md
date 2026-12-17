# Apple Calculator + AI 助手

一个外观高度还原 **iOS 18 苹果计算器** 的纯前端网页应用，内置隐蔽的双入口多模态 **AI 聊天与照片识图** 功能，支持 **Google Gemini** 与 **DeepSeek** 官方 API 直连以及免 Key 演示模式。

## 功能特性

- **iOS 18 计算器外观与完整运算**
  - 支持加减乘除、百分比、`+/−`、小数、连按 `=`、历史记录抽屉、左滑或退格键删除，以及标准键盘输入。
- **双入口进入 & 一键伪装返回**
  - **图标入口**：点击左下角计算器模式图标直接进入 AI 聊天。
  - **暗号入口**：在计算器中输入暗号（默认 `1314`）后按 `=` 解锁进入，且不会写入计算历史。
  - **快速切回**：在 AI 聊天页点击左上角 **「计算器」** 按钮或按 `Esc` 键随时回到计算器界面。
- **多模态照片上传与识图**
  - 支持点击相机按钮选图、聊天框 `Ctrl/Cmd + V` 粘贴图片或直接拖拽上传（单条最多 4 张，自动压缩至最长边 1400px）。
- **支持模型接口**
  - **演示模式**：无需 API Key 即可本地体验流式对话与图片上传流程。
  - **Google Gemini API**：默认 `https://generativelanguage.googleapis.com`，支持 `gemini-2.5-flash` / `gemini-2.5-pro` / `gemini-2.0-flash` 原生识图。
  - **DeepSeek API**：默认 `https://api.deepseek.com/v1`，支持 `deepseek-flash`（原生识图）、`deepseek-chat`、`deepseek-reasoner`。

## 隐私说明

所有 API Key、暗号密码、计算历史与聊天记录均仅保存在你当前浏览器的 `localStorage` 中，纯静态前端运行，不会上传至任何第三方中转服务器。
