<p align="center">
  <img src="public/assets/duo.png" alt="戴着圣诞帽探头的 02 和 Femme" width="360">
</p>

# FemmePets · 02 × Femme

跟着鼠标跑、抢帽子、叠罗汉，还能站在窗口上陪你工作的两只桌宠。点点她们的脸，听听谁先喊 Darling。

## [⬇ 下载 Windows 免安装版（x64）](https://github.com/Sonetto486/FemmePets/releases)

在 **Assets** 中下载以 `-win64.zip` 结尾的文件，完整解压到新文件夹，双击 `FemmePets.exe` 即可打开设置菜单。无需安装 Node.js 或 Wallpaper Engine。

## 从源码运行

**Electron + TypeScript　·　[非商业源码许可](LICENSE)**

仓库包含 02 和 Femme 的原版桌宠图片、表情和 93 条语音。下载源码并解压，或使用 Git 克隆仓库。无需单独下载素材，也不需要 Wallpaper Engine。

安装 Node.js 22.18 或更新的兼容版本和 npm。先从托盘退出已运行的桌宠，再在包含 `package.json` 的目录打开 PowerShell，依次运行以下两条命令。

```powershell
npm ci
npm start
```

首次运行需要联网下载依赖和 Electron。启动后会出现设置菜单。若 PowerShell 限制脚本执行，可用 `npm.cmd ci` 和 `npm.cmd start`。以后在同一目录运行 `npm start` 即可。

## 和她们玩

先选喜欢的声音模式。默认「仅互动」在你操作时发声。选「热闹」并开启「一起狂欢」，更容易遇到双人互动。

| 想试试 | 操作 |
| --- | --- |
| 打招呼 | 点脸，或者连续点几下 |
| 提起和投掷 | 按住脸或白色帽檐拖动，快速甩出后松手 |
| 叠罗汉 | 把一只轻放到另一只头顶，再试着提起下面那只 |
| 抢帽子 | 把红帽或毛球拖到另一只头上 |
| 颠锅 | 让她落到普通窗口上沿，拖着标题栏向上快速移动再急停 |

点右上角 × 收起设置，点托盘头像重新打开。要完全关闭程序，选「退出桌宠」。开机自启默认关闭，仅免安装版支持。

### 只想在副屏上养她们？

在 Windows 中启用扩展桌面。进入「系统设置 → 活动显示器」，先勾选副屏，再取消主屏。也可以同时勾选多块屏幕，每块屏幕各有一对，独立活动、共用设置。角色不会跨屏移动。

默认跟随系统主屏。所选屏幕全部断开时临时回到主屏。更换接口或显卡驱动后若屏幕标识改变，请重新选择。最大化、全屏隐藏开关按屏幕生效。

## 开发与测试

| 命令 | 用途 |
| --- | --- |
| `npm start` 或 `npm run pet` | 构建并启动独立桌宠 |
| `npm test` | 运行自动化测试 |
| `npm run pet:build` | 检查类型并构建桌宠页面 |
| `npm run pet:pack` | 在 `portable/` 生成可运行目录 |
| `npm run dev` | 在浏览器中调试角色行为，不包含原生窗口能力 |

- `src/` 负责物理、交互、绘制和声音调度。`desktop/` 负责系统窗口、托盘和设置面板。
- `public/sprites/`、`public/expressions/` 和 `public/assets/` 存放角色图片、表情和双人横幅。
- `public/voices/` 包含 30 条 02 单声、40 条 Femme 单声、3 组原声三连和 20 组合声。`tools/catalog.json` 记录分类与组合。构建时将 WAV 打包为可离线加载的本地资源。

## 反馈与贡献

- [提交 Issue](https://github.com/Sonetto486/FemmePets/issues/new) 反馈问题或提出建议。请附版本号、Windows 版本和复现步骤。多屏问题请注明各屏的分辨率和缩放比例。
- [提交 Pull Request](https://github.com/Sonetto486/FemmePets/compare) 时请说明修改内容和验证方法。提交前请运行 `npm test` 与 `npm run pet:build`。

## 原作与许可

本项目由 [Sonetto486](https://github.com/Sonetto486) 在 AI 辅助下制作，是《酒鬼女神的酒诡》和《DARLING in the FRANXX》的非官方粉丝二次创作。请支持两部原作。

原创代码与文档适用 [FemmePets 非商业源码许可](LICENSE)。原作角色、美术、语音等权利归各自权利人。第三方组件遵循各自的许可。
