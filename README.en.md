# antigravity-sidebench

**Files, Git and a terminal for every Antigravity project — right in the side panel.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org/)

antigravity-sidebench is an [Antigravity](https://antigravity.google) plugin that turns the side panel into a
small workbench: browse every project Antigravity knows about, edit files with Monaco, review diffs, run
Git per folder, and keep a PowerShell session next to your code. The same capabilities are exposed as MCP
tools, so the agent works against the same project-scoped sandbox you do.

English · [简体中文](README.md) · [Website](https://forestmoonkeke.github.io/antigravity-sidebench/) · [Liquid Glass version](https://forestmoonkeke.github.io/antigravity-sidebench/liquid-glass/) · [Changelog](CHANGELOG.md)

## Features

- **One tree for all projects**: reads `~/.gemini/config/projects/*.json` and groups projects by name; a folder shared by several projects appears under each of them and edits the same files. Folders are read one level at a time as you expand them, so huge folders such as `node_modules` cost nothing until opened. Right-click to create, rename, copy path, reveal in file manager or delete, and drag to move files between folders.
- **Multiple file tabs**: open several files at once in the top tab bar; a single click in the tree opens a preview tab, double-clicking or editing pins it; tab sessions are remembered per project, and tabs close with `Ctrl+W` or a middle click.
- **Monaco editor**: syntax highlighting for js/ts/vue/json/html/css/md plus py/java/cpp/php/rs/sql and other common text formats, with keyword completion, find/replace, minimap and font ligatures.
- **More files open directly**: `.env` and `.env.*` files such as `.env.development` and `.env.local` open as editable text. Other files in the tree with an unknown extension also open, up to 8 MB: UTF-8 text opens for editing, and binary or non-UTF-8 files open in a paginated read-only hex view. Known image formats still preview as images, up to 10 MB. `Ctrl+P` and global search still skip these unknown extensions, except environment files.
- **Image, SVG and README preview**: png/jpg/gif/webp/bmp/ico/avif images open right in the panel (checkerboard backdrop, click to switch between fit and 1:1); `.svg` and README files render by default with a one-click switch back to source, other Markdown starts in source; relative and remote images inside a README are both shown in place.
- **Save, diff and Git**: `Ctrl+S` writes through the local MCP server and verifies a content hash first, so an external change never gets silently overwritten; if the file on disk changed before you save, nothing is written and you can compare, overwrite with your content, discard your changes and load the disk content, or cancel, and a file deleted on disk can be recreated from the editor content; working-tree changes render with diff2html, with per-file history and commit views; each project folder that is a repository has its own status, stage/unstage, commit, pull/push, single-file revert, branches and checkout.
- **Automatic refresh for external changes**: the panel checks the disk about every 1.5 seconds, and again when you switch back to it. If the open file has no unsaved edits, an external change is reloaded and the cursor and scroll position are kept; if it has unsaved edits, your content is not overwritten and a bar above the editor lets you compare both versions or reload the disk content after confirming. Other open tabs without unsaved edits show the disk content when you switch back to them, and the file tree follows external additions, deletions and renames while keeping expanded folders and the scroll position.
- **Inline Git change markers**: when you open a changed file, added, modified and deleted lines are marked right beside the line numbers: green for added, blue for modified, and a red triangle where lines were deleted; staged changes use a lighter color. Click a marker to see that hunk’s old and current content inside the file, and use Revert Change to undo just that hunk. A revert only changes the editor, the file becomes unsaved, and `Ctrl+Z` undoes it; nothing is written to disk or committed. The revert panel follows the VS Code style and has spacing on all four sides; modified changes use a blue border, added changes green, and deleted changes red. Untracked, ignored, conflicted and binary files, and files outside a Git repository, show no markers.
- **Integrated terminal**: a real PTY running PowerShell 7 (`pwsh`), with multiple tabs and its own theme and font settings, independent of the agent session.
- **Quick open, search and replace**: `Ctrl+P` jumps to any file in the current project (images included); double-tap `Shift` opens a file-and-code search across the current project or all projects, with case-sensitive (smart case by default), whole-word, regular expression and include/exclude glob options, and single-hit, per-file or replace-all with a confirmation of affected files and hit counts, hash-checked writes and a one-click rollback snapshot.
- **Outline and language services (LSP)**: a collapsible Outline / Problems drawer sits inside the editor and jumps to any symbol or diagnostic on click; `Ctrl+Shift+O` opens the quick symbol picker. No language server is bundled and `PATH` is never scanned: a server already installed in the project (`node_modules` or a Python virtualenv) is used first, and `SIDEBENCH_LSP_<LANGUAGE>` can override any language. When no server is found, the outline falls back to a built-in single-file parser and the status bar offers a one-click Install button that installs `typescript-language-server` + TypeScript, Pyright or `@vue/language-server` on demand into a dedicated per-user data directory (isolated per language with persisted dependencies, so installing one language never removes another and plugin upgrades or reinstalls never wipe them; Go / Rust use `go install` / `rustup` and store the binary in the same directory). Go-to-definition (`F12` / `Ctrl+Click`, loading imported files automatically even when closed), find references (`Shift+F12`), hover info, document outline and diagnostics work once a server is available; unsaved edits stay in sync with the server.
- **Remote sync awareness and history**: the panel runs `git fetch` automatically in the background (no separate Fetch button needed). When the upstream branch is ahead, the branch picker shows a `↓n` badge and both the Source Control panel and the History view show a clear notice. Pulling uses one clear action: the fixed Pull button in the Source Control panel (highlighted with `↓n`), or the single Pull button inside the History banner that only appears when new remote commits exist. Pull and Push report explicit results (commits pulled, already up-to-date, or the exact failure reason) and reload clean open files that changed. History supports Local / Remote / All scopes, branch/tag badges and "not pulled" markers.
- **Project selection**: on the Projects page in Settings, choose which Antigravity projects sidebench shows and uses, or use Select all and Select none. An unchecked project disappears from the project dropdown, file tree, `Ctrl+P`, global search and the terminal folder list, and a language server started for it is stopped to release memory. If a folder is still used by another enabled project, that language server stays running. The choice is stored only in sidebench’s own settings and never changes Antigravity’s project files, and a project can be checked again later. Manage projects… at the bottom of the top-bar project dropdown opens this page directly.
- **Settings page**: the left side is split into Projects, Appearance, Editor and Terminal, and the right side shows the current section. The Appearance page has a live preview of the interface and code at the top.
- **Language server settings**: a new Language servers page in Settings lists the TypeScript / JavaScript, Vue, Python, Go and Rust language servers, showing whether each is installed, turned on and running. A language that is not installed can be installed from this page; once installed, its switch turns it off or on. Turning a language server off stops the language server sidebench started for it and its child processes (such as tsserver) to release memory, but does not uninstall it. After it is turned on again, it starts when a file of that language needs it, without reinstalling. The choice is saved in sidebench’s own settings and survives restarts. These controls only affect sidebench’s own language servers; they do not change Antigravity or stop Antigravity’s own language services.
- **Global sidebar only**: the plugin registers only the global entry, and no longer appears in the sidebar of each project conversation.
- **Appearance settings**: UI and code fonts, font sizes, density, light/dark theme (follows Antigravity by default), editor and terminal options, each restorable to its default.
- **Agent-friendly**: `open_editor`, `load_all`, `read_file`, `read_image`, `save_file`, `create_file`, `terminal_*`, `git_*` and `settings_*` tools let the agent do the same work from chat.

## Requirements

- Antigravity with plugin / MCP-app support (desktop app or the Antigravity CLI `agy`)
- Node.js 20 or newer (required to run the panel and MCP server; `npm` is only needed to build from source or install a language server on demand)
- PowerShell 7 (`pwsh`) on `PATH` for the terminal tab
- Git, if you want the source-control features

## Installation

### Option 1: Ask your agent to install

Copy the prompt below and send it to the agent in Antigravity (use the copy button on the code block):

```text
Please install the antigravity-sidebench plugin:
1. Download https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.02/antigravity-sidebench-0.2.02-plugin.zip
2. Unzip it into the Antigravity plugins folder (Windows: %USERPROFILE%\.gemini\config\plugins; macOS / Linux: ~/.gemini/config/plugins)
3. The final folder must be antigravity-sidebench and contain plugin.json, dist/app.html and a complete node_modules
4. If an older version already exists, overwrite it; do not run npm install or build
5. When done, remind me to restart Antigravity and enable antigravity-sidebench
```

### Option 2: Prebuilt package (recommended)

The prebuilt package (7.3 MB) already includes the built panel and runtime dependencies — unzip and go, with no `npm install` and no build step. Language servers are not bundled; install one on demand from the panel.

1. Download [antigravity-sidebench-0.2.02-plugin.zip](https://github.com/forestmoonkeke/antigravity-sidebench/releases/download/v0.2.02/antigravity-sidebench-0.2.02-plugin.zip) and save it to the plugins folder (create it if it does not exist):
   - Windows: `%USERPROFILE%\.gemini\config\plugins`
   - macOS / Linux: `~/.gemini/config/plugins`
2. Unzip it into the plugins folder (the archive already contains the `antigravity-sidebench/` folder; if you downloaded it elsewhere, move it into the plugins folder or change the filename in the command to its actual path):

   Windows PowerShell:

   ```powershell
   cd $HOME\.gemini\config\plugins
   Expand-Archive antigravity-sidebench-0.2.02-plugin.zip . -Force
   ```

   macOS / Linux:

   ```bash
   cd ~/.gemini/config/plugins
   unzip -o -q antigravity-sidebench-0.2.02-plugin.zip
   ```

3. Restart Antigravity, open **Customizations → Plugins**, and enable **antigravity-sidebench**.
4. Open the panel from the sidebar, or ask the agent to call `open_editor` (the MCP server `antigravity-sidebench_editor` starts automatically).

Updating: download the new archive and repeat step 2 to overwrite. Uninstalling: disable the plugin in Plugins and delete the plugin folder.

### Option 3: From source

The repository does not include the built `dist/`; Node.js 20 and the build toolchain are required. Run `npm install` and `npm run build`:

```bash
cd ~/.gemini/config/plugins
git clone https://github.com/forestmoonkeke/antigravity-sidebench.git
cd antigravity-sidebench
npm install
npm run build
```

After changing code, run `npm run install-plugin` from the repository to build and sync into the plugins folder.

## Usage

| Action | How |
| --- | --- |
| Switch project | Project selector in the top bar (the number is pending changes) |
| Open a file | Click it in the tree, or `Ctrl+P` |
| Search files and code | Double-tap `Shift` (with the panel or editor focused) |
| Outline / Problems | Outline button and error / warning counts in the editor chrome, or `Ctrl+Shift+O` for the quick symbol picker |
| Definition / references | `F12` (or `Ctrl+Click`) / `Shift+F12`; hover for types and docs |
| Save / New file | `Ctrl+S` or the **Save** button; **New file** in the top bar |
| Preview | **Source / Preview** switch at the right of the editor chrome |
| Diff / history | Tabs above the editor |
| Git | **Source control** section of the tree |
| Terminal | **Terminal** tab, then `+` for another session |
| Settings | Gear icon in the top bar |

The double-tap `Shift` search matches plain substrings with smart case by default (a query with an uppercase letter becomes case-sensitive), and supports case-sensitive, whole-word, regular expressions or include/exclude globs (such as `src/**/*.ts, !dist/**`). The replace field below the search input supports single-hit, per-file and replace-all; replace-all confirms with affected file and hit counts, skips files changed externally, and keeps a rollback snapshot you can undo from the dialog or toast. One query returns at most 2000 hits — 200 in the first page, with more loadable at the bottom. The panel runs in an iframe, so the gesture only reaches it while the panel or the editor has focus.

## Settings and data

Panel settings are stored by the local MCP server, so they survive restarts:

- Windows: `%APPDATA%\antigravity-sidebench\settings.json`
- macOS: `~/Library/Application Support/antigravity-sidebench/settings.json`
- Linux: `${XDG_CONFIG_HOME:-~/.config}/antigravity-sidebench/settings.json`

Set `SIDEBENCH_DATA_DIR` to use a different directory. `localStorage` is only a per-session cache (storage inside the panel iframe is not always available). Override a language's LSP command with `SIDEBENCH_LSP_<LANGUAGE>` (such as `SIDEBENCH_LSP_TYPESCRIPT` or `SIDEBENCH_LSP_PYTHON`) pointing to a custom executable or script.

## Security model

- All file access happens in the MCP server and the iframe never touches the filesystem; every path must resolve inside a project folder Antigravity has registered — `..` traversal and paths outside those roots are rejected.
- The tree lists everything (`node_modules`, `.git`, `dist`, `build`, virtualenvs, binaries and oversized files included); only symlinks are skipped so nothing can point outside the project folder. The editor opens UTF-8 text up to 8 MB (including environment files such as `.env.development`); other binary or non-UTF-8 files within the same limit open as a paginated read-only hex view. Images up to 10 MB can be previewed.
- Global replace verifies each file's content hash before writing: files modified externally after the search are skipped and reported, and the rollback snapshot checks the hash again before undoing.
- The `Ctrl+P` and double-tap `Shift` index only covers source, skipping `node_modules`, `.git`, `dist`, `build`, virtualenvs and the like as a whole (the tree still shows them); set `SIDEBENCH_INDEX_ALL=1` before starting the server to index everything.
- Remote images referenced by a README are fetched by the local MCP server (http/https only, 5 MB per image) and loopback/private addresses are refused; the panel itself never reaches the network.
- Language servers are spawned on demand by the local MCP server and `PATH` is never scanned. The panel never creates processes; when no server is installed, the outline falls back to the built-in single-file parser and offers a one-click install on demand, without blocking editing or saving.
- The terminal runs with your user account and full shell privileges. Treat commands typed there like commands typed in any other terminal.

## Fonts

The panel self-hosts two open-source fonts, so nothing is fetched from a CDN: **Google Sans Flex** for UI text (Latin; CJK falls back to system sans-serif) and **Google Sans Code** for the editor, diffs and terminal. Both are licensed under the SIL Open Font License 1.1; see `assets/fonts/OFL-googlesansflex.txt` and `assets/fonts/OFL-googlesanscode.txt`. The build inlines the woff2 files into `dist/app.html` as base64 because the host CSP blocks external resources.

## Development

```powershell
npm install
npm run build   # bundles ui/ + src/ into dist/app.html and dist/server.mjs
npm run install-plugin  # build and sync into ~/.gemini/config/plugins/antigravity-sidebench
npm run pack    # writes out/antigravity-sidebench-<version>-plugin.zip (prebuilt plugin)
npm test        # end-to-end MCP test against a temporary fixture home
npm run changelog  # after editing CHANGELOG.md, refresh the data both sites read
```

When a real project fails to read, drive `dist/server.mjs` from a throwaway script instead of leaving it in `scripts/`: a probe without assertions rots silently as the tool surface changes. Anything reusable belongs in `scripts/test.mjs`.

Publishing a release:

1. Add a section for the new version to `CHANGELOG.md` (English + 中文), then run `npm run changelog`
2. Bump `version` in `package.json` and `plugin.json`
3. Commit, tag `vX.Y.Z` and push — the release workflow reads the changelog, publishes those notes and attaches the prebuilt plugin zip (source archives are generated by GitHub)

Working on the Liquid Glass site:

```powershell
npm ci --prefix site-app
npm run dev --prefix site-app              # local preview at the root path
npm run build --prefix site-app            # builds into site/liquid-glass/ (CI runs this)
```

Project layout:

```text
antigravity-sidebench/
├── assets/fonts/        # self-hosted Google Sans Flex / Code (OFL)
├── assets/logo.svg
├── scripts/             # build and test scripts
├── src/                 # MCP server: files, Git, terminal, settings
├── ui/                  # panel UI: shell, editor, terminal, settings
├── site/                # landing page: site/index.html, no build step
├── site-app/            # Liquid Glass version: React 19 + Tailwind v4 + liquid-glass
│                        # builds into site/liquid-glass/ (generated, not committed)
├── CHANGELOG.md         # per-version notes in English and 中文 (releases + sites)
├── dist/                # build output (generated)
├── out/                 # packaged plugin zip (generated)
├── mcp_config.json
├── plugin.json
└── LICENSE
```

## Contributing

Issues and pull requests are welcome. Please keep a change focused, run `npm test` before opening a PR, and describe the user-visible effect in the PR body.

## License

[MIT](LICENSE) © 2026 forestmoonkeke. The bundled fonts are under the SIL Open Font License 1.1.

antigravity-sidebench is an independent project and is not affiliated with or endorsed by Google. Antigravity is a product of Google.
