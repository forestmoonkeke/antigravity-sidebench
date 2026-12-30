import { CHANGELOG } from './changelog'

export type Lang = 'en' | 'zh'

export type Copy = {
  nav: { features: string; install: string; keys: string; changelog: string; github: string; classic: string }
  hero: {
    eyebrow: string
    title: string
    lede: string
    install: string
    source: string
    meta: string
  }
  panel: { editor: string; diff: string; terminal: string; label: string }
  features: { eyebrow: string; title: string; lede: string; items: { title: string; body: string }[] }
  install: {
    eyebrow: string
    title: string
    lede: string
    copy: string
    copied: string
    agent: { badge: string; title: string; intro: string; prompt: string }
    pkg: {
      badge: string
      title: string
      intro: string
      step1a: string
      step1b: string
      step2: string
      step3: string
      step4: string
      update: string
    }
    source: { badge: string; title: string; intro: string; note: string }
  }
  keys: { eyebrow: string; title: string; items: { keys: string[]; body: string }[] }
  changelog: { eyebrow: string; title: string; lede: string; latest: string }
  limits: { eyebrow: string; title: string; items: string[] }
  footer: { docs: string; license: string; fine: string; classic: string }
  language: string
}

export const COPY: Record<Lang, Copy> = {
  en: {
    nav: { features: 'Features', install: 'Install', keys: 'Keys', changelog: 'Changelog', github: 'GitHub', classic: 'Classic version' },
    hero: {
      eyebrow: 'Antigravity plugin',
      title: 'Files, Git and a terminal, in the side panel.',
      lede: 'antigravity-sidebench turns the side panel into a small workbench: every project’s files, a Monaco editor that checks the file before it writes, image/SVG/README previews, Git for each folder, and a real PowerShell session. The agent works in the same sandbox you do.',
      install: 'Install antigravity-sidebench',
      source: 'View source',
      meta: 'MIT · Node.js 20+ · PowerShell 7 · MCP tools included',
    },
    panel: { editor: 'Editor', diff: 'Diff', terminal: 'Terminal', label: 'Panel views' },
    features: {
      eyebrow: 'What it does',
      title: 'A workbench, not a preview pane.',
      lede: 'Six things the panel does, all against the project folders Antigravity already knows about.',
      items: [
        {
          title: 'One tree, every project',
          body: 'antigravity-sidebench reads Antigravity’s project registry and groups folders by project. A folder shared by two projects appears under both and edits the same files.',
        },
        {
          title: 'Nothing hidden',
          body: 'node_modules, .git, dist, binaries: every file is listed. Each folder is read when you expand it, so a large repository still opens at once.',
        },
        {
          title: 'An editor that checks first',
          body: 'Monaco brings highlighting, find and replace. Double-tap Shift searches and replaces across files — in the current project or all projects — with hash-checked writes and one-click undo, and Ctrl+S verifies the file’s hash before writing, and if the file changed on disk it asks whether to compare, overwrite, reload or cancel. External changes refresh automatically: a file without unsaved edits reloads by itself, and unsaved edits are never overwritten. The Outline / Problems drawer shows LSP symbols and diagnostics, with Ctrl+Shift+O, F12 and Shift+F12 for navigation; no language server is bundled, and TypeScript, Python, Vue, Go and Rust servers can be installed on demand with one click or used from the project.',
        },
        {
          title: 'Diffs and history',
          body: 'Working-tree changes render with diff2html. Open a file’s history, or a commit, without leaving the panel. A changed file also shows its Git changes beside the line numbers, and clicking a marker lets you revert just that hunk.',
        },
        {
          title: 'Git for each folder',
          body: 'Status, stage, unstage, commit, pull, push, revert, log, show, branches and checkout — per repository, not per workspace.',
        },
        {
          title: 'A real terminal',
          body: 'PowerShell 7 in a PTY, with tabs and its own font and theme settings, running beside your code and independent of the agent.',
        },
      ],
    },
    install: {
      eyebrow: 'Install',
      title: 'Three ways, about two minutes.',
      lede: 'Ask your Agent to install it, use the prebuilt package (recommended, no npm install or build), or build from source.',
      copy: 'Copy install commands',
      copied: 'Copied',
      agent: {
        badge: 'Option 1 · Agent',
        title: 'Ask your agent to install',
        intro: 'Copy this paragraph and send it to the agent in Antigravity:',
        prompt: 'Please install the antigravity-sidebench plugin:\n1. Download https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.01/antigravity-sidebench-0.2.01-plugin.zip\n2. Unzip it into the Antigravity plugins folder (Windows: %USERPROFILE%\\.gemini\\config\\plugins; macOS / Linux: ~/.gemini/config/plugins)\n3. The final folder must be antigravity-sidebench and contain plugin.json, dist/app.html and a complete node_modules\n4. If an older version already exists, overwrite it; do not run npm install or build\n5. When done, remind me to restart Antigravity and enable antigravity-sidebench',
      },
      pkg: {
        badge: 'Option 2 · Prebuilt package (recommended)',
        title: 'Install the prebuilt package',
        intro: 'The archive already includes the built panel and runtime dependencies — no npm install and no build step. Language servers are not bundled; install one on demand from the panel or use the server already installed in your project.',
        step1a: 'Download',
        step1b: '(7.3 MB) and save it to the plugins folder (create it if it does not exist):',
        step2: 'Unzip it into the plugins folder (the archive already contains the antigravity-sidebench/ folder). If you downloaded it elsewhere, move it into the plugins folder or change the filename in the command to its actual path.',
        step3: 'Restart Antigravity, open Customizations → Plugins, and enable antigravity-sidebench.',
        step4: 'Open the panel from the sidebar, or ask the agent to call open_editor (the MCP server antigravity-sidebench_editor starts automatically).',
        update: 'Updating: download the new archive and repeat step 2 to overwrite. Uninstalling: disable the plugin in Plugins and delete the plugin folder.',
      },
      source: {
        badge: 'Option 3 · From source',
        title: 'Install from source',
        intro: 'The repository does not include the built dist/. Node.js 20 and the build toolchain are required; run npm install and npm run build:',
        note: 'After changing code, run npm run install-plugin from the repository to build and sync into the plugins folder.',
      },
    },
    keys: {
      eyebrow: 'Keys',
      title: 'Four shortcuts do most of the work.',
      items: [
        { keys: ['Ctrl', 'P'], body: 'Quick open a file in the current project.' },
        { keys: ['Shift', 'Shift'], body: 'Search and replace across files, in the current project or all projects.' },
        { keys: ['Ctrl', 'Shift', 'O'], body: 'Jump to a symbol in the current file (F12 definition, Shift+F12 references).' },
        { keys: ['Ctrl', 'S'], body: 'Save, after the hash check.' },
      ],
    },
    changelog: {
      eyebrow: 'Changelog',
      title: 'Every release, in one place.',
      lede: 'What changed in each published version, newest first.',
      latest: 'Latest',
    },
    limits: {
      eyebrow: 'Boundaries',
      title: 'What it touches.',
      items: [
        'Reads and writes run in the local MCP server; the panel never touches the filesystem directly.',
        'Every path must resolve inside a project folder Antigravity registered. Traversal above those roots is rejected.',
        'Symlinks are skipped. The editor opens UTF-8 text up to 8 MB; binary and larger files stay listed in the tree.',
        'The terminal runs with your account and full shell privileges — commands typed there count as commands typed anywhere.',
      ],
    },
    footer: {
      docs: 'Documentation',
      license: 'License',
      fine: 'Independent project, not affiliated with or endorsed by Google. Antigravity is a Google product. Google Sans Flex and Google Sans Code are used under the SIL Open Font License 1.1.',
      classic: 'Classic version',
    },
    language: '中文',
  },
  zh: {
    nav: { features: '功能', install: '安装', keys: '快捷键', changelog: '更新日志', github: 'GitHub', classic: '经典版' },
    hero: {
      eyebrow: 'Antigravity 插件',
      title: '文件、Git 与终端，都在侧边栏里。',
      lede: 'antigravity-sidebench 把侧边栏变成一张小工作台：每个项目的文件、写入前会校验的 Monaco 编辑器、图片 / SVG / README 预览、按文件夹独立的 Git，以及一个真实的 PowerShell 会话。Agent 与你共用同一个沙箱。',
      install: '安装 antigravity-sidebench',
      source: '查看源码',
      meta: 'MIT · Node.js 20+ · PowerShell 7 · 自带 MCP 工具',
    },
    panel: { editor: '编辑器', diff: '差异', terminal: '终端', label: '面板视图' },
    features: {
      eyebrow: '它做什么',
      title: '是工作台，不是预览窗。',
      lede: '面板能做六件事，全部作用在 Antigravity 已登记的项目文件夹上。',
      items: [
        {
          title: '一棵树，装下所有项目',
          body: 'antigravity-sidebench 读取 Antigravity 的项目登记表，按项目分组文件夹。被两个项目共用的文件夹会同时出现在两边，编辑的是同一份文件。',
        },
        {
          title: '一个文件都不少',
          body: 'node_modules、.git、dist、二进制文件都会列出。每个文件夹在展开时才读取，所以再大的仓库也能立刻打开。',
        },
        {
          title: '写入前先校验的编辑器',
          body: 'Monaco 提供高亮与查找替换；双击 Shift 可在当前项目或所有项目间搜索并替换，写入前校验哈希并支持一键撤回；Ctrl+S 同样先校验文件哈希再写入；如果磁盘上的文件已被修改，会让你选择比较、覆盖、载入磁盘内容或取消。外部修改会自动刷新：没有未保存修改的文件会自行重新载入，未保存的修改不会被覆盖。大纲 / 问题抽屉展示 LSP 符号与诊断，支持 Ctrl+Shift+O 快速跳转、F12 转到定义与 Shift+F12 查找引用；不内置语言服务器，TypeScript、Python、Vue、Go、Rust 等语言服务器可在面板中一键按需安装，或直接使用项目自身已安装的服务器。',
        },
        {
          title: '差异与历史',
          body: '工作区改动由 diff2html 渲染。查看单个文件的历史或某次提交，不用离开面板。有改动的文件还会在行号旁标出 Git 改动，点击标记即可只撤回这一处。',
        },
        {
          title: '每个文件夹独立 Git',
          body: '状态、暂存、取消暂存、提交、拉取、推送、撤销、log、show、分支与切换——按仓库而不是按工作区。',
        },
        {
          title: '真正的终端',
          body: '运行在 PTY 里的 PowerShell 7，多个标签页，字体与主题独立配置，就摆在代码旁边，不依赖 Agent 会话。',
        },
      ],
    },
    install: {
      eyebrow: '安装',
      title: '三种方式，大约两分钟。',
      lede: '交给 Agent 安装、使用预构建包（推荐，无需 npm install 或构建），或从源码构建。',
      copy: '复制安装命令',
      copied: '已复制',
      agent: {
        badge: '方式一 · 交给 Agent',
        title: '交给你的 Agent 安装',
        intro: '复制下面这段话发给 Antigravity 里的 Agent：',
        prompt: '请帮我安装 antigravity-sidebench 插件：\n1. 下载 https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.01/antigravity-sidebench-0.2.01-plugin.zip\n2. 解压到 Antigravity 插件目录（Windows：%USERPROFILE%\\.gemini\\config\\plugins；macOS / Linux：~/.gemini/config/plugins）\n3. 最终目录名是 antigravity-sidebench，里面要有 plugin.json、dist/app.html 和完整的 node_modules\n4. 已有旧版本直接覆盖，不要执行 npm install 或构建\n5. 装好后提醒我重启 Antigravity 并启用 antigravity-sidebench',
      },
      pkg: {
        badge: '方式二 · 预构建包（推荐）',
        title: '安装包安装',
        intro: '压缩包已包含构建好的面板和运行依赖，不需要 npm install，也不需要构建；语言服务器未内置，需要时可在面板一键安装。',
        step1a: '下载',
        step1b: '（7.3 MB），保存到插件目录（目录不存在就先创建）：',
        step2: '解压到插件目录（压缩包内已包含 antigravity-sidebench/ 这一层）。若下载到了别处，把压缩包移到插件目录，或把命令里的文件名改成实际路径。',
        step3: '重启 Antigravity，打开「Customizations → Plugins」，启用 antigravity-sidebench。',
        step4: '在侧栏打开面板，或让 Agent 调用 open_editor（MCP 服务器 antigravity-sidebench_editor 会自动启动）。',
        update: '更新插件：下载新版本压缩包后重复第 2 步覆盖即可。卸载：在 Plugins 中停用并删除插件目录。',
      },
      source: {
        badge: '方式三 · 从源码',
        title: '从源码安装',
        intro: '仓库不包含构建好的 dist/，需要 Node.js 20 与构建工具链，执行 npm install 和 npm run build：',
        note: '改完代码后，在仓库目录执行 npm run install-plugin 即可构建并同步到插件目录。',
      },
    },
    keys: {
      eyebrow: '快捷键',
      title: '四个快捷键完成大部分操作。',
      items: [
        { keys: ['Ctrl', 'P'], body: '在当前项目里快速打开文件。' },
        { keys: ['Shift', 'Shift'], body: '在当前项目或所有项目中搜索并替换文件内容。' },
        { keys: ['Ctrl', 'Shift', 'O'], body: '在当前文件中快速跳转符号（F12 转到定义，Shift+F12 查找引用）。' },
        { keys: ['Ctrl', 'S'], body: '校验哈希后保存。' },
      ],
    },
    changelog: {
      eyebrow: '更新日志',
      title: '每一版改了什么。',
      lede: '按时间倒序，记录每个已发布版本的变化。',
      latest: '最新',
    },
    limits: {
      eyebrow: '边界',
      title: '它会碰到什么。',
      items: [
        '读写都发生在本地 MCP 服务里，面板不直接访问文件系统。',
        '所有路径都必须落在 Antigravity 已登记的项目文件夹内，越过这些根目录的路径一律拒绝。',
        '符号链接会被跳过。编辑器能打开 8 MB 以内的 UTF-8 文本；二进制与更大的文件仍然留在树里。',
        '终端以你的账号和完整 shell 权限运行——在这里敲的命令，等同于在任何终端里敲的命令。',
      ],
    },
    footer: {
      docs: '文档',
      license: '许可',
      fine: '独立项目，与 Google 无隶属关系，也未获得其背书。Antigravity 是 Google 的产品。Google Sans Flex 与 Google Sans Code 依 SIL Open Font License 1.1 使用。',
      classic: '经典版',
    },
    language: 'EN',
  },
}

export const REPO = 'https://github.com/forestmoonkeke/antigravity-sidebench'

export const DOWNLOAD_FILE = `antigravity-sidebench-${CHANGELOG[0].version}-plugin.zip`

/** Same commands the README prints, for each platform. */
export const PREBUILT_WINDOWS = String.raw`cd $HOME\.gemini\config\plugins
Expand-Archive ${DOWNLOAD_FILE} . -Force`
export const PREBUILT_UNIX = `cd ~/.gemini/config/plugins
unzip -o -q ${DOWNLOAD_FILE}`

export const SOURCE_COMMANDS = `cd ~/.gemini/config/plugins
git clone https://github.com/forestmoonkeke/antigravity-sidebench.git
cd antigravity-sidebench
npm install
npm run build`

/** One package per release, so the link names the version it belongs to. */
export const DOWNLOAD_URL = `${REPO}/releases/download/v${CHANGELOG[0].version}/${DOWNLOAD_FILE}`
