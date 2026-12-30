# <img src="docs/images/icon.png" alt="" width="40"> Levlo Boost

<p align="center"><img src="docs/images/banner.png" alt="Levlo Boost: console-style game launcher for Windows. Tunes your PC before every game." width="100%"></p>

**English** · [中文](#中文)

A console-style game launcher for Windows, part of the Levlo family (Levlo Boost · Levlo Screen · Levlo Connect). Motto: **Level up your setup**.

It brings your Steam, Epic, HoYoPlay, Wuthering Waves and shortcut games into one screen, and gives your PC a quick "refresh" before each game so it runs smoother.

App languages: **English, Bahasa Melayu, 中文**. It follows your Windows display language by default; you can change it in Settings → Language.

## English

### Download

Get the latest version from [Releases](https://github.com/CPerdYong/levlo-boost/releases). The app isn't code-signed yet, so Windows may show "Windows protected your PC" the first time: click **More info → Run anyway**. Code signing is planned: see the [code signing policy](CODE_SIGNING_POLICY.md).

### Screenshots

| Your library | While you play |
| --- | --- |
| ![Game library with Steam, Epic and HoYoPlay games](docs/images/library.png) | ![Launch panel with the optimisation steps and live CPU, GPU, temperature and memory cards](docs/images/in-game.png) |
| **In-game overlay** | **Settings: language and themes** |
| ![Small always-on-top overlay in the corner of a game](docs/images/overlay.png) | ![Settings with the language picker and six themes](docs/images/settings.png) |

After each game you get a summary you can copy or save as an image:

<img src="docs/images/session-summary.png" alt="Shareable session summary: playtime, average CPU and GPU, peak GPU temperature, peak game memory" width="600">

### Features

**All your games in one place**
- **Steam**: reads every Steam library folder, with cover, background and logo art (local cache first, then the Steam CDN)
- **Epic Games**: reads the Epic launcher's install manifests
- **HoYoPlay / official launchers**: Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Honkai Impact 3rd, Wuthering Waves (found in common install folders and the Windows uninstall list)
- **Desktop and Start menu shortcuts**: shortcuts that point into game folders are picked up automatically; you can also tick them by hand with **+ → Pick from desktop shortcuts**
- **Add manually**: any `.exe`, `.lnk` or `.url`
- A game found by more than one source shows up only once

**Before each game** (every step can be switched off in Settings, and any game can skip optimisation)
1. Close background apps (off by default): closes apps from your list, such as OneDrive or Teams, and reopens them when the game ends. System processes, game platforms and GPU drivers are never closed. Turning on force-close shows a warning first, because unsaved work in those apps is lost
2. High-performance power: switches to the High or Ultimate performance plan plus the Windows 11 "Best performance" power mode. Your original setting is saved to disk first, so it comes back even if the app or the PC crashes
3. Clear standby memory (needs admin). "Trim background apps' memory" is a separate option, off by default, and only touches background apps
4. Clean temp files (off by default): only items older than 24 hours; a folder with anything newer inside (such as a running installer) is left alone
5. Flush DNS
6. Use the dedicated GPU: writes a Windows graphics setting so dual-GPU laptops don't run games on integrated graphics. One click in Settings undoes it

**Live performance while you play**
- Six cards in the launch panel: CPU, GPU usage, GPU temperature and power, RAM, VRAM, and the game's own memory and CPU, each with a 3-minute graph
- **In-game overlay**: the same numbers in a corner of the screen, always on top, and clicks pass through it. Pick any corner; `Ctrl+Shift+H` turns it on or off (you can change or disable the shortcut). Visible in borderless and windowed games; in exclusive fullscreen Windows doesn't let any window cover the game
- A summary when the game ends: average CPU and GPU, peak GPU temperature, peak game memory. Copy it or save it as an image to share
- GPU temperature, power and VRAM need an NVIDIA GPU (read from the driver's own nvidia-smi); other GPUs show usage only
- Light: CPU and RAM are measured by the app itself, and a session adds only one or two small background processes, which stop as soon as the game ends

**Themes**: Levlo Night, Violet, Deep Teal, Ember, Pure Black OLED and Daylight (light), in Settings → Appearance. They apply straight away

**Game sessions**
- The game process is detected automatically. When the game exits, **your original power plan is restored** and the playtime is added up
- Levlo Boost minimises while you play. In Settings → Window you choose what the close button does: Quit or Keep in tray. With Quit, it asks first if a game is still running
- If the game can't be detected (some anti-cheat games), Levlo Boost shows a notification and keeps looking in the background. After 3 hours (you can change this) it asks "Still playing?" and ends the session by itself if nobody answers within 15 minutes. You can also press **End session and restore settings** at any time

**Controls**
- Keyboard: ← → to choose a game, Enter to play, start typing to search
- Controller: D-pad or left stick to choose, A to play, B to go back, Start for Settings (any connected controller works)
- A game's **···** menu: rename, change cover or background, open its folder, hide the game

### What's new in 0.6.2

- **Security update**: Levlo Boost now runs on Electron 45. Electron 33, which it used before, no longer gets security fixes. The build tools are updated too
- The local image reader opens only the game covers in your library, nothing else on your PC
- **Categories**: every game can have one (Gacha, RPG, Racing… or a name you type). Levlo fills them in automatically from the game's publisher and its genre on the Steam store; you can change any of them in the game's options, or turn **Sort games into categories automatically** off in Settings → Game sources. The filter buttons follow the categories in your library
- Each game shows its real launcher: Wuthering Waves → Kuro Games, Arknights: Endfield → GRYPHLINK
- **Screen to play on** (Graphics, with two or more screens): choose which screen a game opens on
- Graphics: a tip to keep DLSS on, a warning when Windows' Hardware-accelerated GPU scheduling is off for a game with Frame Generation, and a note that RTX 30 cards can use AMD FSR Frame Generation where a game offers it
- A tip before a game when a second screen is connected
- The mouse wheel scrolls the game row, and typing to search no longer types the first letter twice
- The PC scan ignores screens Windows remembers but that aren't connected
- **A short tutorial** after the welcome screen shows where everything is. Skip it any time, or watch it again from Settings → Window
- **A startup animation** (about 3.5 seconds). Click or press any key to skip it, or turn it off in Settings → Window

### What's new in 0.6.1

- Your PC shows the RAM that's installed (24 GB), not the slightly lower amount left after built-in graphics takes its share
- Adding games from desktop shortcuts skips Steam tools like Wallpaper Engine and SteamVR, same as the Steam scan
- **Graphics** in each game's options: shows whether the game has DLSS (and Frame Generation) from its files, and what your graphics card can use
- **Start in DirectX 12** for games Levlo Boost starts itself. Zenless Zone Zero only shows DLSS, ray tracing and Frame Generation in DirectX 12, so Levlo adds its `-use-d3d12` option for you
- **Launch options** per game, and a warning before a DLSS game if it would run on the built-in graphics (DLSS needs the NVIDIA card)

### What's new in 0.6.0

- **Your PC** (Settings): Levlo Boost checks whether this is a laptop or desktop, plus RAM, graphics cards, display and drives, and sets the tweaks that suit it, each with a one-line reason. Switches you change yourself stay the way you set them; **Use recommended settings** applies all suggestions
- **Tips before you play**: laptop on battery, display running below its top refresh rate, game installed on a hard drive. Levlo only points these out and never changes them
- On battery, the high-performance power plan is skipped (it mostly adds heat and drains the battery)
- Crash recovery only puts the power plan back if it's still the one Levlo picked, and no longer reopens apps from a crash more than 12 hours old
- "Reopened N apps" counts only apps that really started again; Store apps like Teams reopen through the Start menu, and Widgets / Phone Link are left to Windows
- Safer overlay shortcut: it needs Ctrl or Alt, letters need two modifier keys, and Alt+F4 and NVIDIA overlay keys are refused
- Only standard controllers (Xbox, PlayStation…) move the library, so a racing wheel or flight stick no longer scrolls it on its own
- HoYoverse and Kuro games show their name in your language (Genshin Impact / 原神); search finds either name

### What's new in 0.5.0 (fixes from the Levlo Boost bug tracker)

- Crash protection: the original power plan is saved first and restored the next time the app opens after a crash
- Undetected games: a notification, a background search, and a "Still playing?" question after a set time
- Stricter game-folder matching: `D:\Games\Foo` no longer matches `D:\Games\FooBar`, and Desktop, Downloads and similar folders never count as game folders
- PowerShell no longer writes temp scripts or uses `-ExecutionPolicy Bypass`; the memory-cleanup code is only compiled when it actually runs
- English, Malay and Chinese interface; buttons and game cards have accessible names
- Apps closed before a game reopen afterwards; safer temp cleanup; memory trimming is optional and only touches background apps
- Changeable overlay shortcut; choice of close-button behaviour; undo for GPU settings; a warning before force-close
- Rescanning the library no longer freezes the window (async with a cache); non-NVIDIA GPU data is read every 6 seconds instead of 2
- Designed placeholder covers for games without art (such as Epic); shareable session summary; a "Type to search" hint; any connected controller works

### Build it yourself (Windows)

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
npm install
npm run dev        # run in development mode
npm run dist       # build the installer + portable .exe into dist/
npm run build:store  # Microsoft Store package (.appx) into dist/; needs Windows
npm run store:test   # install that package on this PC to test it (Developer Mode)
```

> Use the built version and press **Restart as administrator** in Settings, so clearing standby memory and closing apps that run as admin work fully. Everything else works without admin.

### Project structure

```
src/main/
  index.js          window, tray, in-game overlay, IPC, local image protocol
  sys.js            command / PowerShell helpers (scripts go through stdin, no temp files)
  dirs.js           is a process inside a game folder? (skips Desktop, Downloads and similar)
  metrics.js        live performance data while a game runs
  library.js        merging, de-duplicating and your edits (names, covers, hidden, playtime)
  optimizer.js      the steps before a game, and restoring afterwards
  session.js        launch → detect the process → wait for exit → restore
  specs.js          what kind of PC this is, the settings that suit it, and tips
  graphics.js       DLSS detection, DirectX 12 and launch options per game
  autocat.js        automatic categories: the game's publisher and its Steam store genre
  screens.js        which screen a game opens on (Unity's -monitor, or moving the window)
  scanners/         steam.js / epic.js / hoyo.js / shortcuts.js / util.js
src/shared/         used by both sides: i18n.js + locales/ (en / ms / zh), hotkey.js (shortcut rules), names.js (game names per language)
src/preload/        the safe API the interface uses
src/renderer/       React interface (App.jsx / Settings.jsx / components.jsx / metrics.jsx)
  src/brand.jsx     the Levlo mark (L with an arrow + EV) and the XP bar
  src/themes.js     interface themes
docs/images/        icon, banner and screenshots used in this README
```

Data is stored in `%APPDATA%\Levlo Boost\` (`settings.json`, `library.json`, and `state.json` for crash protection, the GPU-setting record and the last PC scan). The Microsoft Store version keeps its own copy in `%APPDATA%\Levlo Boost Store\` and copies your library and settings from the GitHub version the first time it opens. Upgrading from Levlo Play or FlowPlay moves your library and settings over the first time it opens.

### Adding more known games

Add a line to `KNOWN_GAMES` in `src/main/scanners/hoyo.js` with the game's name, its program file name, its launcher (shown on the tile) and its default category.

### Safety and privacy

- **No data is collected**: no analytics, no account, no auto-update. Levlo goes online for two things only: loading game covers from Steam's image servers, and (if **Sort games into categories automatically** is on) looking up a game's genre on the Steam store, sending only the game's Steam number or name.
- **Drivers and game files are never changed.** The only system changes are: the power plan (restored when the game ends), the "high-performance GPU" entry in Windows graphics settings (undo in Settings), clearing memory and the DNS cache, and, only if you turn them on, closing apps from your list and deleting temp files older than 24 hours.
- PowerShell scripts are passed to `powershell -Command -` through stdin: no temp .ps1 files and no `-ExecutionPolicy Bypass`.
- The first launch explains every step, and each one can be turned off in Settings.
- Full details: [privacy policy](docs/PRIVACY.md).

### License

MIT, see [LICENSE](LICENSE).

The display font [Bungee](https://github.com/djrrb/Bungee), which the Levlo mark is also based on, is used under the SIL Open Font License 1.1; see `resources/licenses/Bungee-OFL.txt`.

---

## 中文

### 下载

在 [Releases](https://github.com/CPerdYong/levlo-boost/releases) 下载最新版本。安装包还没有数字签名，第一次运行时 Windows 可能提示“Windows 已保护你的电脑”，点 **更多信息 → 仍要运行**。代码签名还在计划中，详见 [代码签名政策](CODE_SIGNING_POLICY.md)。

### 截图

| 游戏库 | 游戏中 |
| --- | --- |
| ![游戏库：Steam、Epic、HoYoPlay 的游戏](docs/images/library.png) | ![启动面板：优化步骤和实时 CPU、显卡、温度、内存](docs/images/in-game.png) |
| **游戏内小窗** | **设置：语言和主题** |
| ![屏幕角落置顶的游戏内小窗](docs/images/overlay.png) | ![设置：语言选择和六个主题](docs/images/settings.png) |

每次游戏结束都有一张可以复制或保存的概况图片：

<img src="docs/images/session-summary.png" alt="可分享的本次概况：游玩时长、平均 CPU 和 GPU、显卡最高温度、游戏最高内存" width="600">

### 功能

主机风格的 PC 游戏启动器：把 Steam、Epic、HoYoPlay、鸣潮、桌面快捷方式里的游戏整合到同一个界面。启动游戏前，它会先帮电脑“刷新”一遍，让游戏跑得更顺。界面语言：English、Bahasa Melayu、中文（默认跟随 Windows 显示语言，可在 设置 → 语言 里切换）。

**自动整合游戏**
- **Steam**：读取所有 Steam 库文件夹，自动带封面、背景大图和 Logo（先用本地缓存，没有再从 Steam CDN 下载）
- **Epic Games**：读取 Epic 启动器的安装清单
- **HoYoPlay / 官方启动器**：原神、崩坏：星穹铁道、绝区零、崩坏3、鸣潮（在常见安装目录和“卸载程序”注册表里找）
- **桌面 / 开始菜单快捷方式**：自动识别指向游戏目录的快捷方式；也可以用「+ → 从桌面快捷方式挑选」手动勾选
- **手动添加**：任意 `.exe` / `.lnk` / `.url`
- 同一款游戏从多个来源扫到时会自动去重

**启动前优化**（每一项都能在设置里开关；单个游戏也能设置“跳过优化”）
1. 关闭后台程序（默认关闭）：按清单结束 OneDrive、Teams 等，游戏结束后自动重新打开。系统进程、游戏平台、显卡驱动永远不会被结束。打开“强制结束”前会提示可能丢失没保存的内容
2. 高性能电源：切到高性能或卓越性能计划，再加上 Windows 11 的“最佳性能”电源模式。原来的设置会先存到磁盘，就算程序或电脑崩溃，下次打开也会恢复
3. 清空待机内存（需要管理员）；“压缩后台程序的内存”是单独的选项，默认关闭，只处理后台程序
4. 清理临时文件（默认关闭）：只删 24 小时前的；文件夹里只要有较新的文件（例如正在运行的安装程序）就整个不动
5. 刷新 DNS
6. 强制使用独立显卡：写入 Windows“图形设置”，双显卡笔记本上游戏不会跑在核显上。设置里可以一键撤销

**游戏中的实时性能数据**
- 游戏运行时，启动面板显示 6 张大卡片：CPU、显卡占用、显卡温度和功耗、内存、显存、游戏本身占用的内存和 CPU，带最近 3 分钟的曲线
- **游戏内小窗**：屏幕角落置顶显示同样的数字，鼠标可以穿透，不影响操作；位置可选四个角，`Ctrl+Shift+H` 随时开关（快捷键可以改，也可以关掉）。无边框 / 窗口化模式的游戏中可见（独占全屏时 Windows 不允许其他窗口盖在游戏上）
- 游戏结束后显示本次概况：平均 CPU / GPU、显卡最高温度、游戏最高内存；可以“复制为图片”或“保存图片”分享
- 显卡温度、功耗和显存需要 NVIDIA 显卡（读取驱动自带的 nvidia-smi）；其他显卡只显示占用率
- 很轻量：CPU 和内存直接由程序计算，整个会话只多 1~2 个后台小进程，游戏结束立即关闭

**主题**：Levlo 夜色、星紫、深海青、余烬橙、纯黑 OLED、白昼（浅色），在 设置 → 外观 里切换，马上生效

**游戏会话**
- 自动检测游戏进程。游戏退出后**自动恢复原来的电源计划**，并累计游玩时长
- 游戏运行时 Levlo Boost 会最小化。关窗口的行为可以在 设置 → 窗口 里选“退出”或“留在托盘”；选“退出”时如果游戏还在进行，会先问你
- 检测不到进程时（少数反作弊游戏会这样），Levlo Boost 会发通知，并在后台继续寻找游戏；默认 3 小时后问“还在玩吗？”，15 分钟没人回答就自动结束并恢复设置。也可以随时点「结束会话并恢复设置」

**操作**
- 键盘：← → 选择游戏，Enter 启动，直接打字就能搜索
- 手柄：方向键或左摇杆选择，A 启动，B 返回，Start 打开设置（任何一个已连接的手柄都可以）
- 游戏的「···」菜单：改名、换封面或背景、打开所在文件夹、隐藏游戏

### 0.6.2 更新

- **安全更新**：Levlo Boost 改用 Electron 45。之前用的 Electron 33 已经不再有安全修复。打包工具也一起更新了
- 本地图片读取只会打开游戏库里的封面图，不会打开电脑里的其他图片
- **类别**：每个游戏都可以有一个类别（抽卡游戏、角色扮演、竞速……或者你自己输入的名字）。Levlo 会根据游戏的发行商和它在 Steam 商店里的类型自动分类；你可以在游戏选项里改，也可以在 设置 → 游戏来源 里关掉「自动给游戏分类」。顶部的筛选按钮会跟着库里的类别变
- 每个游戏显示它真正的启动器：鸣潮 → Kuro Games，明日方舟：终末地 → GRYPHLINK
- **在哪个屏幕玩**（图形，接了两个以上屏幕时出现）：选择游戏开在哪个屏幕
- 图形：提示保持 DLSS 开启；游戏有帧生成但 Windows 的“硬件加速 GPU 计划”关着时会提醒；说明 RTX 30 系列可以用游戏提供的 AMD FSR 帧生成
- 接了第二个屏幕时，开始游戏前会提示
- 鼠标滚轮可以滚动游戏列表；打字搜索不会再把第一个字输入两次
- 电脑扫描会忽略 Windows 记得、但现在没有连接的屏幕
- **新手教程**：欢迎页之后会有简短导览，告诉你每个地方怎么用。随时可以跳过，也可以在 设置 → 窗口 里再看一次
- **启动动画**（大约 3.5 秒）。点一下或按任意键跳过，也可以在 设置 → 窗口 里关掉

### 0.6.1 更新

- “这台电脑”显示实际安装的内存（如 24 GB），而不是核显占用一部分后剩下的数字
- 从桌面快捷方式添加游戏时，会跳过 Wallpaper Engine、SteamVR 等 Steam 工具，和 Steam 扫描一致
- 游戏选项里新增 **图形**：根据游戏文件显示是否支持 DLSS（和帧生成），以及你的显卡能用什么
- 由 Levlo Boost 启动的游戏可以 **用 DirectX 12 启动**。绝区零只有在 DirectX 12 下才有 DLSS、光线追踪和帧生成，Levlo 会自动加上 `-use-d3d12`
- 每个游戏可设置 **启动参数**；DLSS 游戏如果会在核显上运行，开始前会提醒（DLSS 需要 NVIDIA 显卡）

### 0.6.0 更新

- **这台电脑**（设置）：检查是笔记本还是台式机、内存、显卡、显示器和硬盘，自动设置适合它的优化项，每项都写明原因。你自己改过的开关保持不变；点 **使用推荐设置** 一次套用全部建议
- **开始前的提示**：笔记本没插电、显示器没开到最高刷新率、游戏装在机械硬盘上。只提示，不会自动修改
- 用电池时跳过高性能电源计划（只会更热、更耗电）
- 崩溃恢复只在当前仍是 Levlo 切换的计划时才改回去；超过 12 小时的崩溃记录不再重新打开当时关掉的程序
- “已重新打开 N 个程序”只算真正打开了的；Teams 等商店应用通过开始菜单打开，小组件 / 手机连接交给 Windows 自己处理
- 小窗快捷键更安全：必须有 Ctrl 或 Alt，字母需要两个修饰键，Alt+F4 和 NVIDIA 叠加层的快捷键不能用
- 只有标准手柄（Xbox、PlayStation 等）能操作游戏库，方向盘和飞行摇杆不会再让它自己滚动
- 米哈游和库洛的游戏按界面语言显示名字（Genshin Impact / 原神），两种名字都能搜到

### 0.5.0 更新（按 Levlo Boost bug tracker 修复）

- 崩溃保护：原来的电源计划先存盘，程序或电脑崩溃后下次打开自动恢复
- 检测不到游戏时会通知、继续寻找，并在设定时间后问“还在玩吗？”
- 游戏文件夹匹配更严格：`D:\Games\Foo` 不再误配 `D:\Games\FooBar`；桌面、下载等文件夹不算游戏文件夹
- PowerShell 不再写临时脚本、不再用 `-ExecutionPolicy Bypass`；只有真的要清理内存时才编译内存清理代码
- 英文、马来文、中文界面；按钮和游戏卡片都有无障碍名称
- 关掉的程序游戏结束后自动重新打开；临时文件清理更安全；内存压缩改为可选并只处理后台程序
- 小窗快捷键可改可关；关窗口行为可选；显卡设置可撤销；强制结束前会提示
- 扫描游戏库不再卡住界面（异步 + 缓存）；GPU 数据（非 NVIDIA）改为每 6 秒读一次
- Epic 等没有封面的游戏有设计过的占位封面；会话概况可以分享为图片；“直接打字即可搜索”提示；支持任何已连接的手柄

### 自己打包（Windows）

需要先安装 [Node.js](https://nodejs.org) 22.12 或以上版本。

```bash
npm install
npm run dev        # 开发模式运行
npm run dist       # 打包成安装版 + 便携版 .exe，输出到 dist/
npm run build:store  # Microsoft Store 安装包（.appx），输出到 dist/；需要在 Windows 上运行
npm run store:test   # 在这台电脑上安装这个包来测试（需要开发者模式）
```

> 建议用打包版，并在设置里点「以管理员身份重启」，这样清空待机内存、结束以管理员身份运行的程序这两项才能完全生效。不用管理员也能用，只是这两项效果会打折扣。

### 结构

```
src/main/
  index.js          窗口、托盘、游戏内小窗、IPC、本地图片协议
  sys.js            命令 / PowerShell 封装（脚本经标准输入传入，不写临时文件）
  dirs.js           判断进程是否在游戏文件夹里（排除桌面、下载等宽泛文件夹）
  metrics.js        游戏运行时的实时性能数据
  library.js        合并去重、用户自定义（改名、封面、隐藏、时长）
  optimizer.js      启动前优化 + 恢复
  session.js        启动 → 检测进程 → 等待退出 → 恢复
  specs.js          这台电脑的配置、适合它的设置和提示
  graphics.js       每个游戏的 DLSS 检测、DirectX 12 和启动参数
  autocat.js        自动分类：游戏的发行商和它在 Steam 商店里的类型
  screens.js        游戏开在哪个屏幕（Unity 的 -monitor，或者移动窗口）
  scanners/         steam.js / epic.js / hoyo.js / shortcuts.js / util.js
src/shared/         主进程和界面共用：i18n.js + locales/（en / ms / zh）、hotkey.js（快捷键规则）、names.js（游戏的各语言名字）
src/preload/        给界面用的安全 API
src/renderer/       React 界面（App.jsx / Settings.jsx / components.jsx / metrics.jsx）
  src/brand.jsx     Levlo 标志（L 形箭头 + EV）和 XP 条
  src/themes.js     界面主题
docs/images/        这个 README 用到的图标、横幅和截图
```

数据保存在 `%APPDATA%\Levlo Boost\`（`settings.json`、`library.json`、`state.json`：崩溃保护、显卡设置记录和上次的电脑扫描结果）。Microsoft Store 版用自己的 `%APPDATA%\Levlo Boost Store\`，第一次打开时会从 GitHub 版复制游戏库和设置。从旧版 Levlo Play / FlowPlay 升级时，第一次打开会自动把游戏库和设置搬过来。

### 想加更多“已知游戏”

在 `src/main/scanners/hoyo.js` 的 `KNOWN_GAMES` 里加一行就行，写上游戏名、主程序文件名、启动器（显示在游戏角上）和默认类别。

### 安全与隐私

- **不收集任何数据**，没有统计、没有账号、没有自动更新。Levlo 只在两种情况下联网：从 Steam 的图片服务器加载游戏封面；以及开启「自动给游戏分类」时，向 Steam 商店查询游戏类型（只发送游戏的 Steam 编号或名字）。
- **不修改驱动和游戏文件**。会做的系统改动只有：电源计划（游戏结束后自动恢复）、Windows 图形设置里的“高性能显卡”记录（可在设置里撤销）、清理内存 / DNS 缓存，以及（如果你打开）关闭清单里的程序、删除 24 小时前的临时文件。
- PowerShell 脚本通过标准输入传给 `powershell -Command -`，不写临时 .ps1、不用 `-ExecutionPolicy Bypass`。
- 第一次打开会弹出说明，每一项都能在设置里关掉。
- 详细内容：[隐私政策](docs/PRIVACY.md#隐私政策)。

### 许可证

MIT，见 [LICENSE](LICENSE)。

界面里的标题字体 [Bungee](https://github.com/djrrb/Bungee)（Levlo 标志也取自它）使用 SIL Open Font License 1.1，许可证见 `resources/licenses/Bungee-OFL.txt`。
