# Microsoft Store listing — Levlo Boost

Copy these into Partner Center (Apps and games → Levlo Boost → Start submission).
Store ID: **9N91J66B69HN** · Package identity: `Levlo.LevloBoost`, publisher `Levlo`.

The package says it supports **English (en-US), Chinese Simplified (zh-CN) and Malay (ms-MY)**, so Partner Center asks for one listing per language. The texts are below. Screenshots are in `dist/store-listing/` (1920×1080, five per language). Upload them in order 1–5; the first one is the one people see first.

---

## 1. Pricing and availability

- Markets: all markets
- Visibility: **Public**
- Pricing: **Free**
- Release: as soon as it passes certification

## 2. Properties

- Category: **Games**, genre **Other** (the first review, policy 10.1.21, asked for a game category).
  If the category list on this product has no *Games*, create a new product of type **Game** instead
  (Apps and games → New product → Game), reserve the name there, and put its package identity in `package.json` → `build.appx`.
- Game features and display modes that appear after choosing Games: leave unticked
- Privacy policy URL: `https://github.com/CPerdYong/levlo-boost/blob/main/docs/PRIVACY.md`
- Website: `https://github.com/CPerdYong/levlo-boost`
- Support contact info: `https://github.com/CPerdYong/levlo-boost/issues`
- Product declarations: leave all unticked
- System requirements: Windows 10 version 2004 or later; mouse, keyboard or controller

## 3. Age ratings (IARC questionnaire)

Keep the existing rating (it was made with **All Other App Types**, every answer **No**: no violence, no user chat or sharing, no location sharing, no purchases, no web browser, and Online Content **No**, because the only outside content is official cover art for games the user already has). Rating: everyone / 3+.
If Partner Center asks to redo it after the change to Games, pick **Game** and again answer **No** to everything: Levlo Boost has no game content of its own.

## 4. Packages

Upload `dist/Levlo Boost 0.6.3 Store.appx` (made by `npm run build:store`). Device family: **Windows 10/11 Desktop** only. Remove the old 0.6.2 package from the submission.

## 5. Store listings

### English (United States)

**Product name:** Levlo Boost

**Short description:**
Free game launcher that tunes your PC before every game.

**Description:**

Levlo Boost is a free game launcher for Windows that gets your PC ready before every game.

It gathers your games from Steam, Epic Games, HoYoPlay, Kuro Games and your desktop shortcuts into one console-style library that you can browse with a mouse, keyboard or controller. When you press Play, Levlo Boost tunes your PC first, then starts the game:

• switches to a high-performance power plan
• runs the game on your dedicated NVIDIA graphics card
• frees up memory and clears the DNS cache
• closes the background apps you choose (off until you turn it on)

When you finish, it puts your power plan back and reopens the apps it closed.

While you play, it shows live CPU, GPU, memory and temperature, with an optional in-game overlay. When the game ends you get a short summary that you can save or share.

Levlo Boost checks your PC and picks sensible settings for it. For supported games it shows DLSS, Frame Generation and DirectX 12 options, warns you when a Windows setting stops Frame Generation from working, and lets you choose which screen a game opens on.

Free and open source. No account, no ads, no tracking.
Available in English, 中文 and Bahasa Melayu.

**What's new in this version:**
Version 0.6.2: automatic game categories (Gacha, RPG, Racing…), choose which screen a game opens on, DLSS and Frame Generation tips, a short tutorial for new users, a startup animation, and a security update to the latest Electron.

**Product features** (one per line):
1. One library for Steam, Epic Games, HoYoPlay, Kuro Games and shortcuts
2. Tunes your PC before every game and puts everything back afterwards
3. Runs games on your dedicated NVIDIA graphics card
4. Live CPU, GPU, memory and temperature, plus an in-game overlay
5. DLSS, Frame Generation and DirectX 12 options for supported games
6. Choose which screen a game opens on
7. Sorts games into categories automatically
8. Works with mouse, keyboard and controller
9. English, 中文 and Bahasa Melayu
10. Free and open source, with no account, ads or tracking

**Screenshots** (with captions):
1. `en-1-library.png` — All your games in one library
2. `en-2-in-game.png` — Your PC, tuned before every game
3. `en-3-summary.png` — A summary of every session
4. `en-4-options.png` — Choose the screen for each game
5. `en-5-settings.png` — Set up for your PC automatically

**Search terms** (up to 7): game launcher · game booster · FPS · PC optimizer · gaming performance · game library · DLSS

**Copyright and trademark info:** © 2026 Levlo. Released under the MIT License.

**Developed by:** Levlo

---

### Chinese (Simplified, China)

**产品名称：** Levlo Boost

**简短说明：**
免费的游戏启动器，每次开游戏前先帮你优化电脑。

**说明：**

Levlo Boost 是一款免费的 Windows 游戏启动器，每次开游戏前先帮电脑做好准备。

它把 Steam、Epic Games、HoYoPlay、库洛游戏和桌面快捷方式里的游戏整合到同一个主机风格的游戏库，用鼠标、键盘或手柄都能操作。按下「开始游戏」后，Levlo Boost 会先优化电脑，再启动游戏：

• 切换到高性能电源计划
• 让游戏使用独立的 NVIDIA 显卡
• 释放内存、清理 DNS 缓存
• 关闭你选定的后台程序（默认关闭，需要自己开启）

玩完后，它会还原电源计划，并重新打开之前关掉的程序。

游戏进行中会实时显示 CPU、GPU、内存和温度，也可以打开游戏内悬浮窗。游戏结束后会生成一份简短概况，可以保存或分享。

Levlo Boost 会检测你的电脑并自动选好合适的设置。支持的游戏会显示 DLSS、帧生成和 DirectX 12 选项；Windows 设置导致帧生成用不了时会提醒你；接了多个屏幕时，可以选择游戏在哪个屏幕打开。

免费、开源。不需要账号，没有广告，不追踪。
支持 English、中文 和 Bahasa Melayu。

**此版本新增内容：**
0.6.2 版：自动给游戏分类（抽卡、角色扮演、竞速……）、选择游戏在哪个屏幕打开、DLSS 和帧生成提示、新手教程、启动动画，并升级到最新的 Electron 安全版本。

**产品功能：**
1. Steam、Epic Games、HoYoPlay、库洛游戏和快捷方式，一个游戏库全部搞定
2. 每次开游戏前优化电脑，玩完后全部还原
3. 让游戏使用独立的 NVIDIA 显卡
4. 实时 CPU、GPU、内存和温度，还有游戏内悬浮窗
5. 支持的游戏可设置 DLSS、帧生成和 DirectX 12
6. 选择游戏在哪个屏幕打开
7. 自动给游戏分类
8. 鼠标、键盘、手柄都能用
9. 支持 English、中文 和 Bahasa Melayu
10. 免费开源，无需账号，没有广告，不追踪

**屏幕截图：**
1. `zh-1-library.png` — 所有游戏，一个游戏库
2. `zh-2-in-game.png` — 每次开游戏前，自动优化电脑
3. `zh-3-summary.png` — 每一局都有概况
4. `zh-4-options.png` — 为每个游戏选好屏幕
5. `zh-5-settings.png` — 根据你的电脑自动设置

**搜索词：** 游戏启动器 · 游戏加速 · 帧数 · 电脑优化 · 游戏性能 · 游戏库 · DLSS

**版权和商标信息：** © 2026 Levlo。依据 MIT 许可证发布。

**开发者：** Levlo

---

### Malay (Malaysia)

**Nama produk:** Levlo Boost

**Penerangan ringkas:**
Pelancar permainan percuma yang menala PC anda sebelum setiap permainan.

**Penerangan:**

Levlo Boost ialah pelancar permainan percuma untuk Windows yang menyediakan PC anda sebelum setiap permainan.

Ia mengumpulkan permainan anda daripada Steam, Epic Games, HoYoPlay, Kuro Games dan pintasan desktop ke dalam satu pustaka bergaya konsol yang boleh dilayari dengan tetikus, papan kekunci atau alat kawalan. Apabila anda tekan Main, Levlo Boost menala PC anda dahulu, kemudian memulakan permainan:

• menukar ke pelan kuasa berprestasi tinggi
• menjalankan permainan pada kad grafik NVIDIA khusus anda
• mengosongkan memori dan cache DNS
• menutup aplikasi latar belakang yang anda pilih (dimatikan sehingga anda menghidupkannya)

Selepas selesai, ia memulihkan pelan kuasa anda dan membuka semula aplikasi yang ditutup.

Semasa bermain, ia menunjukkan CPU, GPU, memori dan suhu secara langsung, dengan tindanan dalam permainan pilihan. Apabila permainan tamat, anda mendapat ringkasan pendek yang boleh disimpan atau dikongsi.

Levlo Boost memeriksa PC anda dan memilih tetapan yang sesuai. Untuk permainan yang disokong, ia menunjukkan pilihan DLSS, Frame Generation dan DirectX 12, memberi amaran apabila tetapan Windows menghalang Frame Generation, dan membolehkan anda memilih skrin untuk membuka permainan.

Percuma dan sumber terbuka. Tiada akaun, tiada iklan, tiada penjejakan.
Tersedia dalam English, 中文 dan Bahasa Melayu.

**Apa yang baharu dalam versi ini:**
Versi 0.6.2: kategori permainan automatik (Gacha, RPG, Lumba…), pilih skrin untuk membuka permainan, petua DLSS dan Frame Generation, tutorial ringkas untuk pengguna baharu, animasi permulaan, dan kemas kini keselamatan ke Electron terkini.

**Ciri produk:**
1. Satu pustaka untuk Steam, Epic Games, HoYoPlay, Kuro Games dan pintasan
2. Menala PC sebelum setiap permainan dan memulihkan semuanya selepas itu
3. Menjalankan permainan pada kad grafik NVIDIA khusus anda
4. CPU, GPU, memori dan suhu secara langsung, serta tindanan dalam permainan
5. Pilihan DLSS, Frame Generation dan DirectX 12 untuk permainan yang disokong
6. Pilih skrin untuk membuka permainan
7. Menyusun permainan ke dalam kategori secara automatik
8. Boleh guna tetikus, papan kekunci dan alat kawalan
9. English, 中文 dan Bahasa Melayu
10. Percuma dan sumber terbuka, tanpa akaun, iklan atau penjejakan

**Tangkapan skrin:**
1. `ms-1-library.png` — Semua permainan dalam satu pustaka
2. `ms-2-in-game.png` — PC anda ditala sebelum setiap permainan
3. `ms-3-summary.png` — Ringkasan setiap sesi
4. `ms-4-options.png` — Pilih skrin untuk setiap permainan
5. `ms-5-settings.png` — Ditetapkan untuk PC anda secara automatik

**Istilah carian:** pelancar permainan · penggalak permainan · FPS · pengoptimum PC · prestasi permainan · pustaka permainan · DLSS

**Maklumat hak cipta dan tanda dagangan:** © 2026 Levlo. Dikeluarkan di bawah Lesen MIT.

**Dibangunkan oleh:** Levlo

---

## 6. Submission options and Additional Testing Information

The package only asks for one restricted capability now: **runFullTrust**. (unvirtualizedResources was denied in the first review and is removed: games and the per-app graphics setting are handled outside the package instead.) Each box takes 500 characters at most.

**Submission options → Restricted capabilities → runFullTrust:**

```
Levlo Boost is a Win32 desktop app (Electron) packaged as MSIX, so it needs full trust to run. It is a game launcher: it finds installed games from Steam, Epic, HoYoPlay, Kuro Games and desktop shortcuts and starts them through Explorer. Before a game it switches the power plan (powercfg), frees memory, clears the DNS cache and, if the user turns it on, closes chosen apps, then restores everything. It reads CPU/GPU stats (WMI, nvidia-smi). No personal data is collected.
```

**Supplemental info → Additional Testing Information → Description** (not on the Submission options page):

```
Changes since the last review: the category is now Games (genre Other), as asked under 10.1.21, and the unvirtualizedResources capability is removed. To test: no account needed. Install any Steam or Epic game (or click + and add any .exe), select it and press Play. A welcome screen explains each change first; each can be turned off in Settings > Before launch. Website: https://github.com/CPerdYong/levlo-boost Support: https://github.com/CPerdYong/levlo-boost/issues
```
