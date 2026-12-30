# antigravity-sidebench

**把 Antigravity 每个项目的文件、Git 和终端，放进侧边面板。**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org/)

antigravity-sidebench 是一个 [Antigravity](https://antigravity.google) 插件，把右侧边栏变成一个小工作台：
浏览 Antigravity 已知的所有项目、用 Monaco 编辑文件、查看 diff、按文件夹执行 Git 操作，
并在代码旁边保留一个 PowerShell 会话。同一套能力也以 MCP 工具暴露出来，Agent 和你使用同一个
项目沙箱——你手动改的文件，Agent 也能读、能存。

[English](README.en.md) · 简体中文 · [官网](https://forestmoonkeke.github.io/antigravity-sidebench/) · [玻璃版官网](https://forestmoonkeke.github.io/antigravity-sidebench/liquid-glass/) · [更新日志](CHANGELOG.md)

## 功能

- **多项目文件树**：读取 `~/.gemini/config/projects/*.json`，按项目名分组；同一文件夹被多个项目引用时分别出现在各自项目下，编辑任意一处即同一文件。目录随展开逐层读取，`node_modules` 这类大目录打开前不占开销。支持右键新建、重命名、复制路径、在资源管理器中显示、删除，以及拖拽移动。
- **多文件标签**：顶部标签栏可同时打开多个文件；单击树为预览标签，双击或开始编辑后固定；按项目记住标签会话，支持 `Ctrl+W` / 中键关闭。
- **Monaco 编辑器**：支持 js/ts/vue/json/html/css/md 以及 py/java/cpp/php/rs/sql 等常见文本格式的语法高亮，带关键字补全、查找替换、小地图与字体连字。
- **更多文件可直接打开**：`.env`、`.env.development`、`.env.local` 等 `.env.*` 环境文件按文本打开并可编辑。文件树里其他不认识的后缀在 8 MB 以内也可以点开：内容是 UTF-8 文本就按文本编辑，二进制或非 UTF-8 文件则以只读十六进制分页查看。已知图片格式仍按图片预览，上限 10 MB。`Ctrl+P` 和全局搜索仍不收录这些未知后缀，环境文件除外。
- **图片、SVG 与 README 预览**：png/jpg/gif/webp/bmp/ico/avif 图片在面板内直接查看（透明棋盘格、点击切换适应窗口与 1:1）；`.svg` 与 README 默认渲染并可一键切回源码，其他 Markdown 默认源码；README 里的相对与外部图片都会就地显示。
- **保存、Diff 与 Git**：`Ctrl+S` 经由本地 MCP 服务写入，写前校验内容哈希，外部改动不会被静默覆盖；如果保存时磁盘上的文件已被修改，本次不会写入，可选择比较、用我的内容覆盖、放弃我的修改并载入磁盘内容或取消，文件已被删除时可用编辑器里的内容重新创建；工作区改动用 diff2html 渲染，可查看单文件历史与提交内容；每个是仓库的项目文件夹单独识别，支持状态、暂存/取消暂存、提交、拉取/推送、单文件撤销、分支与切换。
- **外部修改自动刷新**：面板大约每 1.5 秒检查一次磁盘，切回面板时也会再查一次。当前文件没有未保存修改时，外部改动会自动重新载入，并尽量保持光标和滚动位置；有未保存修改时不会覆盖正在编辑的内容，编辑器上方会出现提示，可以比较两边，或在确认后重新加载磁盘内容。其他已打开且没有未保存修改的标签，切回去时显示磁盘上的新内容；文件树会跟上外部的新增、删除和重命名，并保留展开状态和滚动位置。
- **编辑器内的 Git 改动标记**：打开有改动的文件时，新增、修改和删除会直接标在行号旁边：绿色为新增，蓝色为修改，红色小三角表示此处删除了若干行；已暂存的改动以较浅的颜色显示。点击标记可在文件里查看这一处的旧内容和当前内容，并用「撤回更改」只撤回这一处。撤回只改编辑器，文件变为未保存，可用 `Ctrl+Z` 撤销，不会直接写入磁盘或提交。撤回面板按 VS Code 的样式显示，四周留有间距；修改类改动的边框为蓝色，新增为绿色，删除为红色。未跟踪、被忽略、有冲突、二进制的文件，以及不在 Git 仓库中的文件，不显示这些标记。
- **内嵌终端**：真实的 PTY，运行 PowerShell 7（`pwsh`），可开多个标签，主题与字体独立配置，与 Agent 会话无关。
- **快速打开与搜索替换**：`Ctrl+P` 跳转到当前项目任意文件（含可预览图片）；双击 `Shift` 打开「文件 + 代码」搜索，支持切换当前项目 / 所有项目、区分大小写（默认智能大小写）、全字匹配、正则与包含/排除 glob，支持单条、按文件与全部替换；全部替换前会确认受影响文件与命中数，写前校验哈希并生成可一键撤回的快照。
- **代码大纲与语言服务（LSP）**：编辑器内可收起的「大纲 / 问题」抽屉，点击符号或问题即可跳转；`Ctrl+Shift+O` 呼出快速符号跳转。不内置语言服务器，也不扫描系统 `PATH`：优先使用项目自身已安装的服务器（项目 `node_modules` 或 Python 虚拟环境），也可用 `SIDEBENCH_LSP_<LANGUAGE>` 覆盖。未检测到服务器时降级为内置单文件大纲，并可在状态栏「一键安装」按需安装 `typescript-language-server` + TypeScript、Pyright、`@vue/language-server` 到独立用户数据目录（各语言独立隔离并持久记录依赖，插件升级/重装不受影响，安装新语言不会卸载已有语言服务器；Go / Rust 分别通过 `go install` / `rustup` 安装并存入该目录）。支持转到定义（`F12` / `Ctrl+Click`，未打开的目标文件会自动加载）、查找引用（`Shift+F12`）、悬停信息、文档大纲与诊断；未保存的编辑内容会实时同步给语言服务器。
- **Git 远端同步与历史**：面板自动在后台执行 `git fetch` 检查远端新提交（无需手动操作）。当远端领先时，分支选择器显示 `↓n` 徽标，源代码管理面板与历史页面顶部都会出现「远端有 N 个新提交」的提醒。需要拉取时点击统一入口「拉取」即可（源代码管理操作区固定保留「拉取」按钮；历史页面在检测到远端新提交时于提醒横幅显示唯一「拉取」按钮），拉取结果会明确提示拉取了多少个新提交、是否已是最新或具体失败原因，并自动重载受影响的已打开文件。历史页面支持「本地 / 远端 / 全部」三种视图，标注分支/tag 引用及「远端未拉取」标签。
- **项目选择**：在设置的「项目」页勾选要在 sidebench 中显示和使用的 Antigravity 项目，也可以用「全选」「全不选」。没勾选的项目不会出现在项目下拉框、文件树、`Ctrl+P`、全局搜索和终端文件夹列表里，为它启动的语言服务会关闭并释放内存；如果某个文件夹仍被另一个已启用的项目使用，对应的语言服务会保留。选择只保存在 sidebench 自己的设置里，不会修改 Antigravity 的项目文件，之后随时可以重新勾选。顶栏项目下拉框底部的「管理项目…」会直接打开这一页。
- **设置页**：左侧按「项目」「外观」「编辑器」「终端」分区，右侧显示当前分区。外观页顶部有界面和代码的实时预览。
- **语言服务器设置**：设置里新增「语言服务器」页，列出 TypeScript / JavaScript、Vue、Python、Go、Rust 的语言服务器，显示是否已安装、是否开启以及是否正在运行。未安装的语言可以在这里「安装」；安装后可以用开关「关闭」或「开启」。关闭会停止 sidebench 自己为该语言启动的语言服务器及其子进程（如 tsserver），释放内存，但不会卸载已安装的文件；重新开启后，打开对应语言的文件时会再次启动，不需要重新安装。开关状态保存在 sidebench 自己的设置里，重启后仍然生效。这些操作只影响 sidebench 自己的语言服务器，不会修改 Antigravity，也不会停止 Antigravity 自己的语言服务。
- **只出现在全局侧栏**：插件只注册全局入口，不再出现在各个项目对话的侧栏里。
- **外观设置**：界面/代码字体、字号、密度、明暗主题（默认跟随 Antigravity）、编辑器与终端选项，每一项都能单独恢复默认。
- **对 Agent 友好**：`open_editor`、`load_all`、`read_file`、`read_image`、`save_file`、`create_file`、`terminal_*`、`git_*`、`settings_*` 等工具，让 Agent 在对话里完成同样的操作。

## 环境要求

- 支持插件 / MCP App 的 Antigravity（图形界面或 Antigravity CLI `agy`）
- Node.js 20 或更高版本（运行面板与 MCP 服务必需；`npm` 仅在从源码构建或一键安装语言服务器时使用）
- 终端标签需要 `PATH` 中有 PowerShell 7（`pwsh`）
- 需要源码管理功能时安装 Git

## 安装

### 方式一：交给 Agent 安装

复制下面的提示词发给 Antigravity 里的 Agent（点击代码块右上角复制）：

```text
请帮我安装 antigravity-sidebench 插件：
1. 下载 https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.02/antigravity-sidebench-0.2.02-plugin.zip
2. 解压到 Antigravity 插件目录（Windows：%USERPROFILE%\.gemini\config\plugins；macOS / Linux：~/.gemini/config/plugins）
3. 最终目录名是 antigravity-sidebench，里面要有 plugin.json、dist/app.html 和完整的 node_modules
4. 已有旧版本直接覆盖，不要执行 npm install 或构建
5. 装好后提醒我重启 Antigravity 并启用 antigravity-sidebench
```

### 方式二：安装包（推荐）

预构建包（7.3 MB）已包含构建好的面板和运行依赖，解压即用，不需要 `npm install`，也不需要构建。语言服务器未内置，需要时可在面板一键安装。

1. 下载 [antigravity-sidebench-0.2.02-plugin.zip](https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.02/antigravity-sidebench-0.2.02-plugin.zip) 并保存到插件目录（目录不存在就先创建）：
   - Windows：`%USERPROFILE%\.gemini\config\plugins`
   - macOS / Linux：`~/.gemini/config/plugins`
2. 解压到插件目录（压缩包内已包含 `antigravity-sidebench/` 这一层；若下载到了别处，把压缩包移到插件目录，或把命令里的文件名改成实际路径）：

   Windows PowerShell：

   ```powershell
   cd $HOME\.gemini\config\plugins
   Expand-Archive antigravity-sidebench-0.2.02-plugin.zip . -Force
   ```

   macOS / Linux：

   ```bash
   cd ~/.gemini/config/plugins
   unzip -o -q antigravity-sidebench-0.2.02-plugin.zip
   ```

3. 重启 Antigravity，打开 **Customizations → Plugins**，启用 **antigravity-sidebench**。
4. 在侧栏打开面板，或让 Agent 调用 `open_editor`（MCP 服务器 `antigravity-sidebench_editor` 会自动启动）。

更新插件：下载新版本压缩包后重复第 2 步覆盖即可。卸载：在 Plugins 中停用并删除插件目录。

### 方式三：从源码

仓库不包含构建好的 `dist/`，需要 Node.js 20 与构建工具链，执行 `npm install` 和 `npm run build`：

```bash
cd ~/.gemini/config/plugins
git clone https://github.com/forestmoonkeke/antigravity-sidebench.git
cd antigravity-sidebench
npm install
npm run build
```

改完代码后，在仓库目录执行 `npm run install-plugin` 即可构建并同步到插件目录。

## 使用

| 操作 | 方式 |
| --- | --- |
| 切换项目 | 顶栏项目选择器（数字为待提交改动数） |
| 打开文件 | 点击文件树，或 `Ctrl+P` |
| 搜索文件与代码 | 双击 `Shift`（需面板或编辑器有焦点） |
| 代码大纲 / 问题 | 编辑器顶栏的大纲按钮与错误/警告计数，或 `Ctrl+Shift+O` 快速跳转符号 |
| 转到定义 / 查找引用 | `F12`（或 `Ctrl+Click`）/ `Shift+F12`，悬停查看类型与文档 |
| 保存 / 新建文件 | `Ctrl+S` 或顶栏 **保存**；顶栏 **新建文件** |
| 预览 | 编辑器上方右侧的「源码 / 预览」切换 |
| Diff / 历史 | 编辑器上方标签 |
| Git | 文件树中的 **源代码管理** 区域 |
| 终端 | **终端** 标签，点 `+` 新开会话 |
| 设置 | 顶栏齿轮按钮 |

双击 `Shift` 的搜索默认按纯文本子串匹配并启用智能大小写（关键词含大写字母时自动区分大小写），可开启区分大小写、全字匹配、正则或包含/排除 glob（如 `src/**/*.ts, !dist/**`）。搜索框下方可输入替换内容；全部替换前会确认受影响文件数与命中数，外部已改动的文件会被跳过，替换后可在弹窗或提示条一键撤回。一次查询最多返回 2000 处匹配，列表先显示 200 条，底部可继续加载。面板以 iframe 运行，所以双击 `Shift` 只在面板或编辑器拥有焦点时生效。

## 设置与数据

面板设置由本地 MCP 服务写入磁盘，重启后仍然生效：

- Windows：`%APPDATA%\antigravity-sidebench\settings.json`
- macOS：`~/Library/Application Support/antigravity-sidebench/settings.json`
- Linux：`${XDG_CONFIG_HOME:-~/.config}/antigravity-sidebench/settings.json`

可用环境变量 `SIDEBENCH_DATA_DIR` 指定其它目录。`localStorage` 仅作同会话缓存（面板 iframe 内的同源存储并不总是可用）。各语言的 LSP 启动命令可用 `SIDEBENCH_LSP_<LANGUAGE>`（如 `SIDEBENCH_LSP_TYPESCRIPT`、`SIDEBENCH_LSP_PYTHON`）覆盖为自定义可执行文件或脚本路径。

## 安全边界

- 读写全部发生在 MCP 服务端，iframe 不直接访问文件系统；路径必须落在 Antigravity 已注册的项目文件夹内，`..` 穿越与项目目录之外的路径一律拒绝。
- 文件树展示完整目录（包括 `node_modules`、`.git`、`dist`、`build`、虚拟环境等，以及二进制与超大文件），只跳过符号链接以免指向项目外；编辑器可打开 8 MB 以内的 UTF-8 文本（包括 `.env.development` 等环境配置文件）；同大小限制内的其他二进制或非 UTF-8 文件以只读十六进制分页查看，图片可预览 10 MB 以内的常见格式。
- 全局替换写入前逐文件校验内容哈希：搜索后被外部修改的文件会跳过并报告；替换后保留回滚快照，撤回时同样校验文件是否再次被改动。
- `Ctrl+P` 与双击 `Shift` 的索引只收录源码，整棵跳过 `node_modules`、`.git`、`dist`、`build`、虚拟环境等（文件树仍完整显示）；需要连依赖一起搜索时，启动前设 `SIDEBENCH_INDEX_ALL=1`。
- README 中的外部图片由本地 MCP 服务代取（仅 http/https、单体 5 MB 以内），拒绝本地与私有网络地址；面板本身不直接联网。
- LSP 语言服务器由本地 MCP 服务按需启动，不扫描系统 `PATH`；面板不直接创建进程，未安装时降级为内置单文件大纲，可在大纲状态栏一键按需安装，不影响编辑与保存。
- 终端以你的用户身份和完整 shell 权限运行，在其中的操作等同于在本机任何终端里的操作。

## 字体

面板自托管两款开源字体，不依赖 CDN：**Google Sans Flex**（界面文字，中文回退到系统无衬线字体）与 **Google Sans Code**（编辑器、diff 与终端的等宽字体）。两者均以 SIL Open Font License 1.1 发布，许可原文见 `assets/fonts/OFL-googlesansflex.txt` 与 `assets/fonts/OFL-googlesanscode.txt`。宿主 CSP 禁止外部资源，构建时会把 woff2 以 base64 内联进 `dist/app.html`。

## 开发

```powershell
npm install
npm run build   # 把 ui/ 与 src/ 打包成 dist/app.html、dist/server.mjs
npm run install-plugin   # 构建并同步到 ~/.gemini/config/plugins/antigravity-sidebench（本地看效果）
npm run pack    # 生成 out/antigravity-sidebench-<version>-plugin.zip（免构建插件包）
npm test        # 用临时 fixture home 跑端到端 MCP 测试
npm run changelog  # 改完 CHANGELOG.md 后同步两个官网的数据
```

排查某个真实项目读不出来时，写一次性脚本连 `dist/server.mjs` 压一遍即可，不要把它留在 `scripts/`：没有断言的脚本会随工具接口变化静默失效。能长期复用的用例请加进 `scripts/test.mjs`。

发布新版本：

1. 在 `CHANGELOG.md` 写上新版本一节（英文 + 中文），然后 `npm run changelog`
2. 把 `package.json`、`plugin.json` 的 `version` 一起改掉
3. 提交后打标签 `vX.Y.Z` 并推送，Release 工作流会读取 CHANGELOG 生成发布说明，并附上免构建插件包（源码归档由 GitHub 自动生成）

玻璃版官网开发：

```powershell
npm ci --prefix site-app
npm run dev --prefix site-app              # 本地预览，根路径
npm run build --prefix site-app            # 构建到 site/liquid-glass/（CI 会自动执行）
```

目录结构：

```text
antigravity-sidebench/
├── assets/fonts/        # 自托管的 Google Sans Flex / Code（OFL）
├── assets/logo.svg
├── scripts/             # 构建与测试脚本
├── src/                 # MCP 服务：文件、Git、终端、设置
├── ui/                  # 面板 UI：外壳、编辑器、终端、设置
├── site/                # 官网静态页面：site/index.html，无需构建
├── site-app/            # 玻璃版官网源码：React 19 + Tailwind v4 + liquid-glass
│                        # 构建到 site/liquid-glass/（生成，不提交）
├── CHANGELOG.md         # 每个版本的中英文变更记录（发布说明与官网共用）
├── dist/                # 构建产物（生成，不提交）
├── out/                 # 打包产物：免构建插件包（生成，不提交）
├── mcp_config.json
├── plugin.json
└── LICENSE
```

## 参与贡献

欢迎提 Issue 和 PR。请保持改动聚焦，提交前先跑 `npm test`，并在 PR 描述里说明用户能看到的变化。

## 许可

[MIT](LICENSE) © 2026 forestmoonkeke。内置字体遵循 SIL Open Font License 1.1。

antigravity-sidebench 是独立项目，与 Google 无隶属关系，也未获得 Google 背书。Antigravity 是 Google 的产品。
