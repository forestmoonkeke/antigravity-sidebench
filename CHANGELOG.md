# Changelog

Every published version of antigravity-sidebench, newest first. The release
workflow reads this file, so GitHub releases and both sites stay in sync.
`npm run changelog` regenerates the site data after an edit.

## 0.2.02 — 2026-12-30

### English
- **Language server settings**: Settings has a new Language servers page that lists the TypeScript / JavaScript, Vue, Python, Go and Rust language servers, showing whether each is installed, turned on and running. A language that is not installed can be installed from this page. Once installed, its switch turns it off or on again later. Turning a language server off stops the language server sidebench started for it, together with its child processes such as tsserver, to release memory, but does not uninstall it. After it is turned on again, it starts when a file of that language needs it, without reinstalling. The choice is saved in sidebench’s own settings and survives restarts. These controls only affect sidebench’s own language servers; Antigravity and its own language services are not changed.

### 中文
- **语言服务器设置**：设置里新增「语言服务器」页，列出 TypeScript / JavaScript、Vue、Python、Go、Rust 的语言服务器，显示是否已安装、是否开启以及是否正在运行。未安装的语言可以在这里安装；安装后可以用开关关闭，之后也可以重新开启。关闭会停止 sidebench 自己为该语言启动的语言服务器及其子进程（如 tsserver），释放内存，但不会卸载已安装的文件。重新开启后，打开对应语言的文件时会再次启动，不需要重新安装。开关状态保存在 sidebench 自己的设置里，重启后仍然生效。这些操作只影响 sidebench 自己的语言服务器，不会修改 Antigravity，也不会影响 Antigravity 自己的语言服务。

## 0.2.01 — 2026-12-30

### English
- **Choose which projects sidebench uses**: Settings has a Projects page that lists every Antigravity project. Check the ones to show, or use Select all and Select none. An unchecked project is hidden from the project dropdown, file tree, `Ctrl+P`, global search and the terminal folder list, as if it were not there. A language server started only for that project is stopped to release memory; if a folder is still used by another enabled project, that server stays running. The choice is saved in sidebench’s own settings and does not change Antigravity’s project files. A project can be checked again later. Manage projects… at the bottom of the top-bar project dropdown opens this page. If the current project has unsaved changes, disabling it asks for confirmation first.
- **Redesigned settings page**: Settings now uses a left navigation with Projects, Appearance, Editor and Terminal, and shows the current section on the right. The heavy cards are replaced by flat grouped rows. The Appearance page shows a live preview of the interface and code.
- **Global sidebar only**: the plugin now registers only the global entry, and no longer appears in the sidebar of each project conversation.
- **Inline Git revert panel**: the panel follows the VS Code style, including the blue border for modified changes, and has a little spacing on all four sides. Added changes stay green and deleted changes stay red. The panel stays narrow enough that Revert Change and Close remain visible.

### 中文
- **选择 sidebench 要使用的项目**：设置里新增「项目」页，列出全部 Antigravity 项目。勾选要显示的项目，也可以「全选」或「全不选」。没勾选的项目不会出现在项目下拉框、文件树、`Ctrl+P`、全局搜索和终端文件夹列表里，就像不存在一样。只为该项目启动的语言服务会关闭并释放内存；如果某个文件夹仍被另一个已启用的项目使用，对应的语言服务会保留。选择只保存在 sidebench 自己的设置里，不会修改 Antigravity 的项目文件，之后随时可以重新勾选。顶栏项目下拉框底部的「管理项目…」会直接打开这一页。如果当前项目有未保存的修改，停用前会先确认。
- **重新设计设置页**：设置改为左侧导航，分为「项目」「外观」「编辑器」「终端」，右侧显示当前分区。原来厚重的卡片改为扁平分组。外观页会显示界面和代码的实时预览。
- **只出现在全局侧栏**：插件现在只注册全局入口，不再出现在各个项目对话的侧栏里。
- **编辑器内的 Git 撤回面板**：面板按 VS Code 的样式显示，修改类改动使用蓝色边框，四周留有一点间距。新增仍为绿色，删除仍为红色。面板宽度会收住，「撤回更改」和「关闭」保持可见。

## 0.2.0 — 2026-12-29

### English
- **Open more files from the file tree**: `.env` and `.env.*` files such as `.env.development` open as editable text. Files with an extension the panel does not know are opened by content: UTF-8 text opens in the editor and can be edited, while binary or non-UTF-8 files up to 8 MB open in a paginated read-only hex view instead of being greyed out. Known image formats still preview as images, up to 10 MB. `Ctrl+P` and global search still skip unknown extensions, except environment files.
- **Automatic refresh for external changes**: the panel checks the disk about every 1.5 seconds, and again when it becomes visible or regains focus, so files changed by another program no longer need the Refresh button. If the open file has no unsaved edits, the external change is reloaded and the cursor and scroll position are kept. If it has unsaved edits, your content is kept and a bar above the editor offers Compare and Reload from disk (after confirmation). Other open tabs without unsaved edits show the disk content when you switch back to them, and the file tree follows external additions, deletions and renames while keeping expanded folders and the scroll position.
- **Clear choices when saving over an external change**: if the file changed on disk while you were editing, Save does not write and a dialog offers Compare, Overwrite with my content, Discard my changes and load the disk content, or Cancel. If the file was deleted on disk, the editor content is kept and you can recreate the file.
- **Inline Git change markers in the editor**: like VS Code, opening a changed file marks added, modified and deleted lines next to the line numbers — green for added, blue for modified, and a red triangle where lines were deleted. Unstaged changes are compared with the index and staged changes with the last commit, shown in a lighter color. Click a marker to see that hunk’s old and current content inside the file, then use Revert Change to undo just that hunk in the editor; the file becomes unsaved and `Ctrl+Z` undoes the revert. Nothing is written to disk or committed by a revert. Untracked, ignored, conflicted and binary files, and files outside a Git repository, show no markers.

### 中文
- **文件树可打开更多文件**：`.env`、`.env.development` 等 `.env.*` 环境文件按可编辑的文本打开。面板不认识的后缀改为按内容判断：UTF-8 文本在编辑器中打开并可编辑，8 MB 以内的二进制或非 UTF-8 文件改为只读十六进制分页查看，不再显示为灰色无法打开。已知图片格式仍按图片预览，上限 10 MB。`Ctrl+P` 和全局搜索仍不收录这些未知后缀，环境文件除外。
- **外部修改自动刷新**：面板大约每 1.5 秒检查一次磁盘，面板重新可见或获得焦点时也会再查一次，其他程序改了文件后不必再点刷新按钮。当前文件没有未保存修改时，外部改动会自动重新载入，并保持光标与滚动位置。有未保存修改时保留你的内容，编辑器上方出现提示条，可「比较」或在确认后「重新加载磁盘内容」。其他已打开且没有未保存修改的标签，切回去时显示磁盘上的新内容；文件树会跟上外部的新增、删除和重命名，并保留展开状态与滚动位置。
- **保存遇到外部修改时给出明确选择**：如果文件在编辑期间被磁盘上的其他程序修改，保存不会写入，并弹出对话框，可选择「比较」「用我的内容覆盖」「放弃我的修改，载入磁盘内容」或「取消」。如果文件已在磁盘上被删除，编辑器里的内容会保留，可以选择重新创建文件。
- **编辑器内的 Git 行内改动标记**：与 VS Code 类似，打开有改动的文件时，新增、修改和删除的行会标在行号旁边——绿色为新增，蓝色为修改，红色小三角表示此处删除了若干行。未暂存的改动与暂存区比较，已暂存的改动与上次提交比较，并以较浅的颜色显示。点击标记可在文件内查看这一处的旧内容与当前内容，再用「撤回更改」只撤回这一处；撤回只改编辑器，文件变为未保存，可用 `Ctrl+Z` 撤销，不会写入磁盘或提交。未跟踪、被忽略、有冲突、二进制的文件，以及不在 Git 仓库中的文件，不显示这些标记。

## 0.1.9 — 2026-12-24

### English
- **Persistent, isolated language server installs**: one-click installed language servers now live in a per-user data directory outside the plugin folder and in per-language isolated folders with persisted `package.json` dependencies, so installing Python or Vue never uninstalls TypeScript and plugin upgrades or reinstalls never wipe them. Added cross-process install locks, kept compatibility with previously plugin-local servers, and separated "not installed" from "connection failed" in the Outline status bar with a Reinstall button.
- **Remote sync awareness and clear Pull feedback**: the panel runs `git fetch` automatically in the background (on startup, window focus and every 3 minutes) without merging into your worktree. Ahead/behind counts (`↑n` / `↓n`) appear next to the branch name, and clear "remote commits available" notices appear in Source Control and History. Removed the confusing manual Fetch/Pull clutter: a single Pull action reports exactly how many commits and files were pulled, whether the branch is already up to date, or the specific failure reason (conflicts, missing upstream, auth, network timeout), and reloads unmodified open files. Added `git_fetch` and `git_remote_status` tools and explicit timeouts for Git network commands.
- **Remote-aware commit history**: History now offers Local / Remote / All scopes with branch and tag badges plus "not pulled" markers for commits that exist on the remote but are not local yet.
- **Built-in path alias resolution (zero project config)**: `Ctrl+Click` / `F12` now jumps for `@/...` and `~` imports automatically by reading existing `tsconfig.json` / `jsconfig.json` `paths` (including JSONC and double-encoded JSON), `vite.config` / `vue.config` / `webpack.config` `alias` entries, and conventional `@` → `src` fallbacks — even when no language server is installed or able to resolve the alias.
- **Per-file cursor and scroll memory**: switching tabs or reopening a file in the current session restores your exact cursor and scroll position instead of jumping back to line 1.
- **Back / Forward buttons**: added button-only navigation controls in the editor bar to move backward and forward through visited file locations.

### 中文
- **语言服务器持久隔离安装**：一键安装的语言服务器改为存放在插件目录之外的独立用户数据目录，并按语言隔离文件夹、在各自的 `package.json` 中持久记录依赖——安装 Python 或 Vue 不会再卸载 TypeScript，插件升级或重装也不会丢失。新增跨进程安装锁、兼容识别旧插件目录中的服务器，并在大纲状态栏区分「未安装」和「连接异常」，后者提供「重新安装」入口。
- **远端同步提醒与明确的 Pull 反馈**：面板在后台自动执行 `git fetch`（启动、切回窗口及每 3 分钟一次，只更新远端引用不改动工作区）。分支名旁显示领先/落后徽标（`↑n` / `↓n`），源代码管理与历史页面顶部给出「远端有新提交」提醒。精简了重复的获取/拉取入口：统一由一个「拉取」操作明确提示拉取了多少个提交和文件、是否已是最新，或具体的失败原因（合并冲突、未关联上游、认证失败、网络超时），并自动重载未修改的已打开文件。新增 `git_fetch`、`git_remote_status` 工具，并为 Git 网络命令增加超时与防凭据交互挂起保护。
- **支持远端视图的提交历史**：历史页面支持「本地 / 远端 / 全部」三种范围切换，显示分支与 tag 标签，并高亮标注「远端未拉取」的提交。
- **内置路径别名解析（无需修改项目配置）**：对于 `@/...` 和 `~` 导入，`Ctrl+Click` / `F12` 会自动读取项目已有的 `tsconfig.json` / `jsconfig.json` `paths`（兼容 JSONC 注释、末尾逗号及双层字符串编码 JSON）、`vite.config` / `vue.config` / `webpack.config` 中的 `alias`，并内置 `@` 指向 `src` 的常见约定兜底——即使没有安装语言服务器或语言服务器无法识别别名也能直接跳转文件或导出处。
- **按文件记住光标与滚动位置**：切换标签或在当前会话内重新打开文件时恢复到离开时的光标与滚动位置，不再跳回第 1 行。
- **前进 / 后退按钮**：编辑器顶栏新增「后退 / 前进」按钮（仅按钮操作，无快捷键），可按位置历史来回跳转。

## 0.1.8 — 2026-12-17

### English
- The prebuilt plugin package is now fully self-contained (7.3 MB): it includes the production runtime dependency (`@homebridge/node-pty-prebuilt-multiarch` and `node-addon-api`), so unzipping it into the plugins folder is enough — no `npm install` and no build step.
- Language servers are no longer bundled with the plugin. TypeScript/JavaScript, Python, Vue, Go and Rust servers can be installed on demand from the Outline / Problems status bar or used from the opened project; `PATH` is still never scanned.
- The file tree right-click menu now matches the project selector menu styling.
- Installation docs in both READMEs and both sites were rewritten into three paths: ask your Agent to install, install the prebuilt package (Windows / macOS·Linux), or build from source.

### 中文
- 预构建插件包改为完全自包含（7.3 MB）：打包了生产运行时依赖（`@homebridge/node-pty-prebuilt-multiarch` 与 `node-addon-api`），解压到插件目录即可使用，不再需要 `npm install`，也不需要构建。
- 插件不再内置语言服务器。TypeScript/JavaScript、Python、Vue、Go、Rust 语言服务器仍可在大纲 / 问题状态栏一键按需安装，或直接使用项目自身已安装的服务器；依旧不扫描系统 `PATH`。
- 文件树右键菜单样式与项目选择器菜单保持一致。
- 中英文 README 与两套官网的安装说明重写为三种方式：交给 Agent 安装、安装预构建包（Windows / macOS·Linux）、从源码构建。

## 0.1.7 — 2026-12-16

### English
- Collapsible Outline / Problems drawer inside the editor: switch tabs at the top, collapse or expand outline levels, and click any symbol or diagnostic to jump there; `Ctrl+Shift+O` opens the Monaco quick symbol picker.
- Server-side LSP bridge with bundled common language servers: TypeScript/JavaScript (`typescript-language-server` + TypeScript 5 / `tsserver`) and Python (`pyright-langserver`) ship as plugin dependencies, so no global or `PATH` sniffing is needed. Language servers installed in the opened project still take priority, and `SIDEBENCH_LSP_<LANGUAGE>` can override any language. Supported languages get go-to-definition (`F12` / `Ctrl+Click`, automatically loading imported modules even when the target file is closed; pressing `Ctrl` alone no longer triggers navigation), find references (`Shift+F12`), hover information, document outline and diagnostics. Languages without a server fall back to a built-in single-file outline, and optional servers (Vue, Go, Rust) show a one-click Install button in the Outline status that installs `@vue/language-server` into the plugin or runs `go install` / `rustup` and stores the server inside the plugin.
- Dirty editor buffers stay in sync with the language server on open, edit (debounced), save and close, so navigation and hover use unsaved text; saving still checks the content hash before writing.
- Problems are grouped by file and severity with click-to-jump, and the editor chrome shows live error / warning counts that open Problems with one click.
- All eight new tools (`lsp_status`, `lsp_install_server`, `lsp_sync`, `lsp_document_symbols`, `lsp_definition`, `lsp_references`, `lsp_hover`, `lsp_diagnostics`) are app-only, leaving the model tool list unchanged.

### 中文
- 编辑器内新增可收起的「大纲 / 问题」抽屉：顶部切换两个标签，支持折叠或展开大纲层级，点击符号或问题即可跳转；`Ctrl+Shift+O` 呼出 Monaco 快速符号跳转弹窗。
- 服务端新增 LSP 桥接并内置常用语言服务器：TypeScript/JavaScript（`typescript-language-server` + TypeScript 5 / `tsserver`）与 Python（`pyright-langserver`）随插件依赖一起安装，不再扫描系统 `PATH` 或要求全局安装；项目自身安装的语言服务器仍优先使用，也可通过 `SIDEBENCH_LSP_<LANGUAGE>` 覆盖。支持转到定义（`F12` / `Ctrl+Click`，目标文件未打开时也会自动加载 import 模块；仅按下 `Ctrl` 不再误触发跳转）、查找引用（`Shift+F12`）、悬停信息、文档大纲与诊断。未安装语言服务器时自动降级为内置单文件大纲，Vue、Go、Rust 等可选语言会在大纲状态栏直接显示「一键安装」按钮（Vue 安装 `@vue/language-server` 到插件，Go / Rust 通过 `go install` / `rustup` 安装并存入插件目录）。
- 打开、编辑（防抖）、保存与关闭标签时实时将编辑器缓冲区同步给语言服务器，未保存的修改也能参与跳转与悬停；保存仍写盘并校验内容哈希。
- 问题列表按文件与严重级别分组并支持点击跳转；编辑器顶栏实时显示错误/警告计数，点击即可展开问题列表。
- 新增的 8 个工具（`lsp_status`、`lsp_install_server`、`lsp_sync`、`lsp_document_symbols`、`lsp_definition`、`lsp_references`、`lsp_hover`、`lsp_diagnostics`）全部保持 appOnly，模型的工具列表不变。

## 0.1.6 — 2026-12-15

### English
- Double-tap `Shift` search: switch scope between the current project and all projects; cross-project search covers files and code with project badges on result rows.
- Match options: case-sensitive toggle (smart case by default), whole-word, regular expressions, and include/exclude glob filters (e.g. `src/**/*.ts, !dist/**`).
- Global replace: single-match, per-file, and replace-all; replace-all confirms with affected file and hit counts first, and unsaved open tabs can be saved or skipped.
- Safety: the server verifies each file's content hash before writing, skips and reports externally modified files, preserves UTF-8 BOM and CRLF line endings, and stores a rollback snapshot with one-click undo from the panel.
- Search and replace remain app-only tools (`search_code`, `replace_in_files`, `revert_replace`), so the model's tool list is unchanged.

### 中文
- 双击 `Shift` 搜索弹窗支持在「当前项目 / 所有项目」之间切换；跨项目同时覆盖文件与代码，结果行显示所属项目名。
- 匹配选项新增区分大小写开关（默认智能大小写）、全字匹配、正则表达式与包含/排除 glob（如 `src/**/*.ts, !dist/**`）。
- 全局替换支持单条替换、按文件替换与全部替换；全部替换前弹出确认框显示受影响文件数与命中数；有未保存的已打开标签会先提示保存或跳过。
- 安全模型：服务端写前逐文件校验内容哈希，外部已改动的文件跳过并报告，保留 UTF-8 BOM 与 CRLF；替换后生成回滚快照，可在面板一键撤回。
- 搜索与替换仍为仅面板可用的 appOnly 工具（`search_code`、`replace_in_files`、`revert_replace`），模型的工具列表不变。

## 0.1.5 — 2026-12-15

### English
- Settings dialog: card-based layout, clearer title/body type scale, no open animation; footer shows author, version and repository link with GitHub icon.
- New custom select component (keyboard-accessible) for settings fonts and the toolbar project / recent-repository pickers, with hover and selected states and fixed line height so CJK labels are not clipped.
- Segmented controls, switches and range sliders restyled with a subtler inactive background and a sliding thumb on segments; the Apply button stays disabled until settings differ from the last saved snapshot.
- Empty editor state: large low-contrast plugin name instead of placeholder copy or motion.
- All loading states use one shared bounce-cube loader (startup, inline waits, search-in-flight).
- `npm run install-plugin` builds and copies the plugin into the local Antigravity plugins directory for quick UI checks.

### 中文
- 设置弹窗改为卡片分组与更清晰的标题/正文字号阶梯，打开时不再播放动效；底部展示作者、版本与带 GitHub 图标的仓库链接。
- 新增可键盘操作的自定义选择器，用于设置内字体与顶栏项目/历史仓库下拉，悬停与选中态更清晰，并修正行高避免中文标签下缘被裁切。
- 分段选择、开关与滑块视觉重做，未选中灰底更淡，分段带滑动指示条；未改动设置时「应用」按钮保持不可用。
- 编辑器未打开文件时的空状态改为大号低对比度插件名称，不再使用占位文案或动画。
- 启动、行内等待与搜索进行中等所有加载态统一为同一套弹跳方块动画。
- 新增 `npm run install-plugin`：构建后一键复制到本机 Antigravity 插件目录，便于改完即看效果。

## 0.1.4 — 2026-12-14

### English
- Double-tap `Shift` opens a file-and-code search scoped to the selected project, in three tabs (All / Files / Code). `Ctrl+P` keeps its job as the cross-project file picker.
- Matching is plain substring with smart case; every hit shows its file name, containing folder, line number and the matched line, with the match highlighted. Opening a hit jumps to that line, selects the match and centres it. Already-open files are reused, so unsaved edits stay intact.
- Search shares the `Ctrl+P` index and its skip rules, so `node_modules`, `dist`, `.git` and virtualenvs are not searched. Results page at 200 hits (20 per file) up to 2000, with "load more" and a hint to narrow the query at the cap.
- Hits come from a new app-only `search_code` tool, so the model's tool list is unchanged.
- The search dialog is wider and taller, with pill tabs, a search field that carries its own icon and focus underline, and roomier rows; each result shows its file name followed by a tinted pill for the containing folder instead of repeating the full path; in-flight searches show a loading spinner instead of a text ellipsis.
- When a project spans several folders, results also name the root folder the hit belongs to (`backend/src/api/`), and the panel no longer dims the editor behind it.

### 中文
- 双击 `Shift` 打开「文件 + 代码」搜索，只搜当前选中项目，顶部分「全部 / 文件 / 代码」三个标签；`Ctrl+P` 仍然是跨项目的文件打开方式，两者共存。
- 匹配为纯文本子串 + 智能大小写：关键词含大写时区分大小写；每条命中显示文件名、所在文件夹、行号与命中行，命中词高亮。打开后跳到命中行、选中命中词并居中，已打开的文件直接跳转且保留未保存修改。
- 复用 `Ctrl+P` 的索引与跳过规则，不搜 `node_modules`、`dist`、`.git`、虚拟环境等目录。结果先给 200 条（单文件最多 20 条），可「加载更多结果」，单次查询上限 2000 条，到顶提示细化关键词。
- 命中结果由新增的 `search_code` 工具返回，它对模型不可见（仅面板调用），模型的工具列表不变。
- 搜索弹窗更宽更高，标签改为药丸样式，输入框带搜索图标与焦点下划线，行高与间距整体放宽；每条结果显示「文件名 + 所在文件夹药丸」，不再重复完整的相对路径；搜索进行中用 loading 动画提示，不再是一行「正在搜索…」。
- 项目含多个根文件夹时，结果显示「根文件夹/子目录」（如 `backend/src/api/`），一眼看出命中来自哪个根；搜索面板不再给编辑器压暗色蒙层。

## 0.1.3 — 2026-12-12

### English
- The download button on both sites fetches the build it names: `antigravity-sidebench-<version>-plugin.zip`, 3.7 MB with the panel already built. The wording is a download, not a trip to a release page.
- A release now carries one package — the plugin zip. The source archives are the ones GitHub generates from the tag, so nothing is duplicated.
- `npm run build` clears `dist/` first and `npm run pack` warns about unexpected files there, so an archive can no longer pick up leftovers from an older build (that shipped the same plugin at 6.7 MB instead of 3.7 MB).

### 中文
- 两套官网的下载按钮直接下载它标注的那个版本：`antigravity-sidebench-<version>-plugin.zip`，3.7 MB，面板已构建好；文案统一成「下载最新版本」，不再跳去 Release 页面。
- 一个 Release 只挂一个插件包；源码归档用 GitHub 从标签自动生成的两份，不再重复上传。
- 构建前清空 `dist/`，打包时对多余文件给出警告，插件包不会再混入旧构建的残留（此前同一份插件包会出现 6.7 MB 与 3.7 MB 两种体积）。

## 0.1.2 — 2026-12-12

### English
- Both sites gained a one-click download button for the prebuilt plugin package, so installing no longer starts with a clone and a build.
- The sites document the prebuilt package only now — download, unzip, `npm install --omit=dev`, restart — and the source build lives in the README.

### 中文
- 两套官网加了「一键下载」按钮，安装不再从克隆仓库和构建开始。
- 官网只保留构建版安装说明：下载、解压、`npm install --omit=dev`、重启；从源码构建的做法放在 README 里。

## 0.1.1 — 2026-12-12

### English
- Build-free install: every release now ships `antigravity-sidebench-<version>-plugin.zip`, a 3.7 MB archive with `dist/`, `plugin.json` and the docs already built, so you unzip it into the plugins directory and run `npm install --omit=dev`.
- Runtime dependencies are trimmed to node-pty alone: Monaco, xterm, the MCP SDK, markdown-it, diff2html and dompurify are bundled into `dist/` and now live in devDependencies. Installing drops from about 155 MB of dependencies plus a build to 7.7 MB in a couple of seconds.
- `npm run pack` builds the plugin archive locally, and the release workflow attaches it to every GitHub release next to the source zip.
- Both READMEs split installation into "plugin package" and "from source", and the release notes document both paths.

### 中文
- 新增免构建安装：每个 Release 都附带 `antigravity-sidebench-<version>-plugin.zip`，3.7 MB，内含已构建好的 `dist/`、`plugin.json` 与文档，解压到插件目录后执行 `npm install --omit=dev` 即可使用。
- 运行时依赖只剩 node-pty：Monaco、xterm、MCP SDK、markdown-it、diff2html、dompurify 全部打进 `dist/`，改为 devDependencies。安装从约 155 MB 依赖再加一次构建，降到 7.7 MB、几秒完成。
- 本地可用 `npm run pack` 生成插件包，发布工作流会把它连同源码包一起挂到每个 GitHub Release。
- 中英文 README 的安装说明拆成「安装包」与「从源码」两条路径，Release 说明同步更新。

## 0.1.0 — 2026-12-12

### English
- File icons follow the file type across the tree, the editor tabs and Ctrl+P: dedicated multi-colour glyphs for languages, configs, markup, images, archives and fonts, plus folder glyphs that show expanded and repository state.
- Four complete icon sets — Material, VS Code Icons, Catppuccin and Tabler — switchable under Settings → Interface; the choice previews instantly and is remembered per user.
- Light theme readability: icon colours are now darkened at runtime to a contrast target against white instead of a fixed brightness filter. A new Light contrast slider (1.4–5.5, default 3.2:1) tunes that target, previews while dragging, and rolls back when you cancel.
- Fixed VS Code Icons and Tabler rendering: both are drawn on 32px and 24px grids but were rendered inside a 16px viewBox, so strokes looked oversized and glyphs were clipped at the edges. Grids now come from the source sets.
- The New File / New Folder row uses the same monochrome line icons as the rest of the chrome.

### 中文
- 文件图标按类型区分，覆盖文件树、编辑器标签栏与 Ctrl+P：语言、配置、标记、图片、压缩包、字体各有专用多色图标，文件夹图标还会区分展开状态与仓库根目录。
- 四套完整图标主题：Material、VS Code Icons、Catppuccin、Tabler，可在「设置 → 界面」切换，切换即时预览并按用户记忆。
- 浅色主题可读性：不再用固定的亮度滤镜压暗，改为在运行时把图标颜色压到对白底的目标对比度。新增「浅色对比度」滑块（1.4–5.5，默认 3.2:1），拖动时即时预览，取消后回到已保存的值。
- 修复 VS Code Icons 与 Tabler 的显示问题：两套图标分别绘制在 32px 与 24px 网格上，此前被渲染进 16px 的 viewBox，导致线条偏粗、边缘被裁切；现在按源集合的网格渲染。
- 「新建文件 / 新建文件夹」输入行改用与界面一致的单色线性图标。

## 0.0.9 — 2026-12-12

### English
- File tree: right-click a file or folder to create files/folders, rename, copy path, reveal in the system file manager, or delete with confirmation.
- Drag files and folders onto another folder to move them inside the same project sandbox; open tabs follow renamed and moved paths.
- Added app-only file operations (`create_dir`, `rename_path`, `move_path`, `delete_path`, `reveal_path`) with sandbox checks.
- Each project folder row now has inline New File / New Folder actions; the name input appears directly in the tree at its sorted position, like VS Code. Right-click menus close on outside click, support clipboard fallback, and flip upward near the bottom edge.

### 中文
- 文件树：右键文件或文件夹可新建文件/文件夹、重命名、复制路径、在资源管理器中显示，以及带确认的删除。
- 支持把文件和文件夹拖到另一个文件夹内移动（仍受项目沙箱约束）；已打开的标签会跟随重命名与移动。
- 新增仅供面板使用的文件操作（`create_dir`、`rename_path`、`move_path`、`delete_path`、`reveal_path`），全部沿用沙箱校验。
- 每个项目文件夹行都带「新建文件 / 新建文件夹」入口；输入行直接出现在文件树的排序位置，体验接近 VS Code。右键菜单支持点击外部关闭、剪贴板降级复制，并会在靠近底部时向上展开。

## 0.0.8 — 2026-12-12

### English
- Multi-tab editor: open several files in one editor column with a scrollable tab bar; preview tabs (single-click in the tree) vs pinned tabs (double-click, edit, Ctrl+P, or Git).
- Per-project tab sessions persist in the browser (`localStorage`): switching projects restores that project's tabs and active file.
- Close tabs with the × button, middle-click, or Ctrl+W.

### 中文
- 多标签编辑：编辑区顶部标签栏可同时打开多个文件；单击树为预览标签（斜体、可被替换），双击/编辑/Ctrl+P/Git 打开为固定标签。
- 按项目记住标签与当前文件（`localStorage`），切换项目后恢复各自会话。
- 可用标签上的 ×、中键或 Ctrl+W 关闭标签。

## 0.0.7 — 2026-12-10

### English
- Source control lines up with the file tree, with a select-all checkbox in the staged and unstaged sections.
- Discard several changes at once: the red “Discard selected” action asks for confirmation, restores tracked files from HEAD and deletes untracked ones.
- Every changed file shows its own `+added −removed` counts, each section shows the total, and untracked files count as additions.
- The branch switcher is a dropdown with the full branch name — no truncation, wrapping for long names, and it opens upward when the panel bottom is close.
- Row actions cover the line counts on hover instead of reserving width, so file names get more room; rows also highlight on keyboard focus.
- Git paths with non-ASCII names resolve correctly, so badges and line counts work for Chinese file names.
- `git_revert` accepts several paths and reports per-file failures; `git_status` and `load_all` include line counts per change.

### 中文
- 源代码管理面板与文件树左对齐，已暂存 / 未暂存两个分区都带全选框。
- 支持一次丢弃多个改动：红色「丢弃所选」先弹确认，已跟踪文件恢复为 HEAD，未跟踪文件会被删除。
- 每个改动文件显示 `+新增 -删除` 行数，分区标题显示合计，未跟踪文件按新增计。
- 分支切换改为下拉列表，完整显示分支名、不截断，长名字换行，靠近底部时向上展开。
- 行内操作按钮悬停时覆盖在行数上，不再预留宽度，文件名可用空间更大；键盘聚焦时整行高亮。
- 修复中文文件名在 Git 状态中的路径解析，徽标和行数统计都能正确匹配。
- `git_revert` 支持传入多个路径并逐个报告失败；`git_status`、`load_all` 返回每个改动的行数统计。

## 0.0.6 — 2026-12-09

### English
- Liquid Glass variant of the site at `/liquid-glass`, linked from the classic site.
- Paged Ctrl+P index, so quick open stays responsive in very large projects.
- READMEs updated for both sites.

### 中文
- 新增 `/liquid-glass` 液态玻璃版官网，并与经典版互相链接。
- Ctrl+P 快速打开改为分页索引，超大项目里也保持响应。
- 两个 README 同步更新。

## 0.0.5 — 2026-12-09

### English
- Image, SVG and README previews: PNG/JPG/GIF/WebP/BMP up to 10 MB on a transparency checkerboard, rendered SVG and Markdown with one-click switch back to source. Relative images are inlined; remote images are fetched by the local server.
- Site: scroll reveals and header polish.

### 中文
- 图片、SVG 与 README 预览：10 MB 以内的 PNG/JPG/GIF/WebP/BMP 带透明棋盘格，SVG 与 Markdown 默认渲染，可一键切回源码；相对图片内联，远程图片由本地服务抓取。
- 官网增加滚动出现动画，打磨头部细节。

## 0.0.4 — 2026-12-08

### English
- Full product name everywhere, and a Chinese README by default.
- Landing page deployed to GitHub Pages, with canonical URL and social metadata.

### 中文
- 统一使用完整产品名，README 默认中文。
- 官网部署到 GitHub Pages，补齐 canonical 与社交分享元信息。

## 0.0.3 — 2026-12-08

### English
- Landing page with light/dark theme switching and a live panel preview.

### 中文
- 上线官网：支持明暗主题切换与面板预览。

## 0.0.2 — 2026-12-08

### English
- The tree lists every file and reads folders on demand, so large repositories open instantly.
- Release workflow builds on tag and publishes a source package only.

### 中文
- 文件树列出所有文件、目录按需加载，大仓库也能立即打开。
- 发布流程：打标签即构建，仅发布源码包。

## 0.0.1 — 2026-12-08

### English
- First release: multi-project file tree, Monaco editor with hash-checked saves, per-folder Git, a PowerShell 7 terminal and MCP tools.

### 中文
- 首个版本：多项目文件树、带哈希校验保存的 Monaco 编辑器、按文件夹的 Git、PowerShell 7 终端与 MCP 工具。
