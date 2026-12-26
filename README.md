# LTC Controller Input

<p align="center">
  <strong>基于双拼两步轮盘的 Windows 手柄中文输入工具</strong><br/>
  直驱本机输入法 · 零独立词库 · 原生适配 PlayStation 5 与 Xbox 手柄
</p>

<p align="center">
  <a href="https://github.com/LemonTeaCHE/ltc-controller-input/releases/latest">
    <img src="https://img.shields.io/github/v/release/LemonTeaCHE/ltc-controller-input?style=flat-square&label=Release" alt="Release"/>
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-0078D6?style=flat-square&logo=windows" alt="Windows"/>
  <img src="https://img.shields.io/badge/Controllers-Xbox%20%7C%20DualSense%20%7C%20DS4-107C10?style=flat-square" alt="Controllers"/>
  <img src="https://img.shields.io/badge/Driver-Zero%20Driver%20Required-2ea44f?style=flat-square" alt="Zero Driver"/>
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License"/>
</p>

---

## 界面预览

| PlayStation 5 风格（声母轮盘） | Xbox 风格（韵母轮盘 · 自动隐藏非法项） |
| :---: | :---: |
| <img src="docs/screenshots/ps5-wheel.png" width="360" alt="PS5 Radial Wheel"/> | <img src="docs/screenshots/xbox-wheel.png" width="360" alt="Xbox Radial Wheel"/> |
| <img src="docs/screenshots/ps5-dock.png" width="360" alt="PS5 Shoulder Dock"/> | <img src="docs/screenshots/xbox-dock.png" width="360" alt="Xbox Shoulder Dock"/> |

<p align="center">
  <img src="docs/screenshots/settings-win11.png" width="740" alt="Windows 11 Mica Settings"/>
</p>

---

## 简介

**LTC Controller Input** 将双拼的「声母 + 韵母」两步拼合机制引入手柄轮盘，无需自建输入法底层，直接通过 Win32 `SendInput` 驱动你本机已有的中文输入法（微软拼音、小狼毫 Rime、搜狗、微信输入法等）。

你只需按普通拼音直觉选出声母和韵母，软件自动按照你的本机输入习惯派发**全拼**或对应**双拼**按键（例如小鹤双拼输出 `ul` + `pb`，全拼输出 `shuang` + `pin`），完整保留原有的个人词库、造词习惯与云同步。

## 同类产品对比

| 对比维度 | **LTC Controller Input（本项目）** | Steam 大屏幕虚拟键盘 | 开源双轮盘键盘（如 `steam-wheel-keyboard`） | Controller Companion + 系统软键盘 | 传统主机 QWERTY 虚拟键盘 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **中文输入步数** | **2 步/音节**（声母 → 韵母，非法韵母自动隐藏） | 4–8 步/音节（逐字母点选） | 2–3 步/音节（摇杆组选） | 极慢（摇杆当鼠标逐字点软键盘） | 6–10 步/音节（十字键逐格移动） |
| **复用本机输入法与词库** | **原生复用**（直接驱动微软 / Rime / 搜狗等本机 IME） | 不支持（独立弱词库） | 不支持（需单独维护内置词库） | 依赖系统软键盘 | 不支持 |
| **全拼 / 双拼无缝兼容** | **全拼 + 7 套主流双拼 + 自定义 JSON** | 仅基础全拼 | 偏全拼 / 特定方案 | 取决于软键盘 | 仅全拼 |
| **Xbox / PS5 原生识别** | **免驱原生支持**（XInput + Sony HID USB / 蓝牙） | 依赖 Steam 运行 | 偏 XInput / Steam 控制器 | PS5 需额外借助 DS4Windows | 仅限对应主机系统 |
| **主机视觉与硬件反馈** | **自动切换 PS5 / Xbox 设计语言、图标、震动与灯条** | 仅 Steam 统一样式 | 通用界面 | 无 | 仅限对应主机 |
| **脱离平台 & 不抢焦点** | **独立运行、`WS_EX_NOACTIVATE` 不抢焦点、光标跟随** | 强绑定 Steam 进程 | 独立运行、不抢焦点 | 独立运行，容易误抢窗口焦点 | 仅主机内可用 |
| **上手门槛** | **提供绿色便携 EXE，零内核驱动，双击即用** | 需后台常驻 Steam | 需额外配置词库与方案 | 需配合虚拟键盘与映射工具 | — |

## 核心特性

- **两步轮盘选音，非法项自动隐藏**
  - 按发音部位组织 24 个声母与 33 个打字实用韵母（已按输入习惯合并 `ün → un`、`üan → uan`）。
  - 选定声母后，合法韵母保持固定角度形成肌肉记忆，不可拼合的韵母直接隐藏且不可误选。
  - 非零声母逐键即时派发，零声母延迟至选定韵母后按所选方案规则完整派发；第二步按 `B / ○` 自动按已发字符数退格撤回。
- **镜像手柄物理结构的肩 / 扳机布局**
  - 待机条严格对应手柄左右手位置：左上 `LT / L2`、左下 `LB / L1`、右上 `RT / R2`、右下 `RB / R1`；按住任意肩 / 扳机键即原地展开纯圆形轮盘。
- **全拼 + 7 套主流双拼 + 自定义 JSON**
  - 内置：全拼、小鹤双拼、微软双拼、自然码、搜狗双拼、智能 ABC、紫光双拼、拼音加加，并支持导入自定义双拼 JSON。
- **PlayStation 5 & Xbox 双主机设计语言**
  - 免驱自动识别 Xbox（XInput）与 DualSense / DualShock 4（原生 Windows HID，支持 USB 与蓝牙）。
  - **PS5 风格**：深石墨哑光磨砂底、选中项纯白高亮反色、暗底彩色 `✕ ○ □ △` 符号、灯条状态色与轻震动。
  - **Xbox 风格**：Fluent 深色亚克力底、Xbox 绿焦点高亮、标准 `A B X Y` 键帽与 XInput 震动。
- **Windows 11 原生 Mica 设置 & 统一简洁快捷键**
  - 设置页采用 Windows 11 原生 Mica 材质，自动适配系统浅色 / 深色主题。
  - 十字键默认直接映射上下左右方向键，全部快捷键与防游戏冲突唤醒组合键均支持自定义及手柄一键录制。

## 快速开始

### 玩家直接运行（推荐）

前往 [Releases](https://github.com/LemonTeaCHE/ltc-controller-input/releases/latest) 页面下载最新版本，无需安装 Node.js 或任何驱动：

- **`LTC-Controller-Input-x.x.x-Portable.exe`**：绿色便携版，双击即用。
- **`LTC-Controller-Input-x.x.x-Setup.exe`**：标准安装版，支持创建桌面与开始菜单快捷方式。

系统要求：Windows 10 / Windows 11（64 位，Windows 11 下自动启用原生 Mica 材质）。

### 从源码运行（开发者）

环境要求：Node.js 20+（无需安装 Rust 或 C++ 编译工具链）。

```bash
git clone https://github.com/LemonTeaCHE/ltc-controller-input.git
cd ltc-controller-input
npm install
npm start
```

```bash
npm run dev        # Vite 热更新 + Electron 开发模式
npm run typecheck  # TypeScript 类型检查
npm test           # 运行核心引擎单元测试
npm run build      # 编译主进程与前端生产包
npm run dist       # 打包 Windows 便携版与安装版 EXE（输出至 release/）
```

## 操作说明

### 悬浮窗唤起与关闭（防游戏冲突）

默认支持以下任意组合键（可在「按键」设置中修改或直接用手柄录制）：

- **`LB + LT + R3`**（PlayStation：`L1 + L2 + R3`）
- **`RB + RT + L3`**（PlayStation：`R1 + R2 + L3`）

### 常用按键

| 手柄按键（Xbox / PS） | 默认功能 | 默认键盘映射 |
| :--- | :--- | :--- |
| 按住 `LB / LT / RB / RT`（`L1 / L2 / R1 / R2`） | 展开对应轮盘（松开取消） | — |
| `左摇杆` + `A / ✕` | 指向扇区并确认选定 | 派发拼音 / 双拼键或符号 |
| `B / ○` | 退格（第二步时自动撤回已发声母） | `Backspace` |
| `X / □` | 候选词上屏 | `Space` |
| `Y / △` | 切换「拼音轮盘 ↔ 标点 / 数字轮盘」 | — |
| `十字键 ↑ ↓ ← →` | 候选词移动 / 翻页（可自定义） | `ArrowUp / Down / Left / Right` |
| `Menu / Options` | 回车发送 | `Enter` |
| `View / Create` | 切换本机输入法中英文 | `Shift` |

## 自定义双拼方案 (JSON)

在「常规 → 导入 JSON」中粘贴符合以下格式的 JSON 即可启用自定义双拼方案：

```json
{
  "id": "my_scheme",
  "name": "我的双拼",
  "description": "自定义方案",
  "initials": { "zh": "v", "ch": "i", "sh": "u" },
  "finals": {
    "a": "a", "o": "o", "e": "e", "i": "i", "u": "u", "v": "v", "er": "r",
    "ai": "d", "ei": "w", "ui": "v", "ao": "c", "ou": "z", "iu": "q", "ie": "p", "ue": "t",
    "an": "j", "en": "f", "in": "b", "un": "y", "ang": "h", "eng": "g", "ing": "k", "ong": "s",
    "ia": "x", "iao": "n", "ian": "m", "iang": "l", "iong": "s",
    "ua": "x", "uo": "o", "uai": "k", "uan": "r", "uang": "l"
  },
  "zeroInitial": {
    "a": "aa", "o": "oo", "e": "ee", "er": "er",
    "ai": "ai", "ei": "ei", "ao": "ao", "ou": "ou",
    "an": "an", "en": "en", "ang": "ah", "eng": "eg"
  }
}
```

## 常见问题

### 在管理员权限窗口（如 Listary、任务管理器、提权游戏）中无法输入字符？

这是 Windows **UIPI（用户界面特权隔离）** 安全机制的正常限制：普通权限进程无法向管理员权限窗口注入键盘输入（即使悬浮窗能够正常跟随光标）。可通过以下任一方式解决：

- **方式一（推荐）**：右键系统托盘图标或在「设置 → 常规 → 系统权限」中点击 **「以管理员身份重启」**，使本应用与目标窗口处于同等权限级别。
- **方式二**：若目标工具（例如 Listary）不需要管理员权限，在其自身设置中关闭「以管理员身份运行」，使双方同为普通权限即可正常输入。

## 项目结构

```text
src/
├── main/
│   ├── main.ts               # Electron 主进程、双窗口与系统托盘
│   ├── controllerService.ts  # XInput & Sony DualSense / DS4 原生 HID 服务
│   ├── win32Input.ts         # Win32 SendInput、不抢焦点样式与光标定位
│   └── configStore.ts        # 本地配置持久化
├── preload/
│   └── preload.ts            # IPC 桥接
├── shared/
│   ├── pinyinData.ts         # 声母 / 韵母发音部位分组与合法音节表
│   ├── shuangpinSchemes.ts   # 全拼、7 套双拼方案与 JSON 校验
│   ├── imePresets.ts         # 统一键盘映射与默认配置
│   ├── inputStateMachine.ts  # 轮盘输入与组合键状态机
│   └── types.ts              # 共享类型定义
└── renderer/
    ├── App.tsx
    ├── styles.css            # Windows 11 Mica 与 PS5 / Xbox 主题样式
    └── components/
        ├── RadialWheel.tsx
        ├── ControllerGlyphs.tsx
        ├── DashboardView.tsx
        ├── OnboardingWizard.tsx
        └── OverlayView.tsx
```

## License

MIT
