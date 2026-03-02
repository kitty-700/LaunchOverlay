# LaunchOverlay

Windows global shortcut radial overlay launcher.

## What It Does
- Calls an always-on-top overlay with a global hotkey (`Alt+Space` default)
- Launches targets from radial items:
- `url`: open website
- `app`: run executable
- `folder`: open folder in Explorer
- `command`: run shell command
- `sequence`: execute multiple actions in order
- Supports Windows startup auto-run via config (`autoStart`)
- Stores launcher data in `%APPDATA%/LaunchOverlay/config.json`
- Includes in-overlay right-click slot editor (group/web/folder/app/clear)

## Quick Start
1. Install prerequisites:
- Node.js 20+
- Rust stable
- Visual Studio Build Tools (Desktop C++ workload)
2. Install JS dependencies:
```bash
npm install
```
3. Run in dev mode:
```bash
npm run tauri dev
```
4. Press `Alt+Space` to open the overlay.

## Project Docs
- Architecture: `docs/architecture.md`
- Operations Manual: `docs/operations_manual.md`
- Maintenance Manual: `docs/maintenance_manual.md`

