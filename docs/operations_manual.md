# LaunchOverlay Operations Manual

## 1. Purpose
LaunchOverlay is a Windows background launcher that opens a radial overlay with a global hotkey and runs preconfigured targets (web pages, programs, folders, commands).

## 2. Runtime Requirements
- Windows 10/11
- WebView2 runtime installed (usually preinstalled on Windows 11)
- App running in background

## 3. Build Environment Setup (Windows)
### Prerequisites (Required)
- Node.js 20+ and npm
- Rust toolchain (`rustup`, `cargo`)
- Visual Studio 2022 Build Tools with C++ workload

### Recommended Install Commands
```powershell
winget install -e --id Rustlang.Rustup
winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

### Verify Toolchain
```powershell
node -v
npm -v
cargo --version
```

### Project Bootstrap
```powershell
cd C:\path\to\LaunchOverlay
npm install
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
```

## 4. Start and Stop
### Start (Development)
```bash
npm run tauri dev
```

### Start (Packaged)
- Launch `LaunchOverlay.exe`
- App remains in background; use hotkey to open overlay

### Stop
- Right click tray icon and click `종료`
- Or terminate from Task Manager

## 5. End-User Controls
- Open overlay: `Alt+Space`
- Close overlay: `Esc`
- Execute selected item: `Enter` or mouse click
- Cycle items: `Left` / `Right`
- Move depth: `Down`(하위 링), `Up`(상위 링)
- Direct select: number keys (`1` to `4`, 1차 링 슬롯)
- Slot edit: right click a slot and choose `그룹`, `웹 열기`, `폴더 열기`, `프로그램 실행`, `비우기`
- Tray left click: open/close overlay
- Tray menu: `오버레이 열기/닫기`, `설정 폴더 열기`, `종료`

## 6. Auto-Start Behavior
- Current UI does not expose a dedicated auto-start toggle panel
- Set `autoStart` in `%APPDATA%/LaunchOverlay/config.json`
- On app startup, backend syncs startup registration with `autoStart`
- On next sign-in, app starts in background mode

## 7. Config Location and Format
- Path: `%APPDATA%/LaunchOverlay/config.json`
- Main fields:
- `hotkey`: global hotkey string (`alt+space`)
- `autoStart`: desired startup behavior
- `items`: root radial list (UI shows up to 4 root slots)
- `action`: leaf 실행 동작 (옵션)
- `children`: 하위 링 항목 배열 (옵션, UI shows up to 4 child slots per root)

## 8. In-Overlay Slot Editing Workflow
- Open overlay and hover a root/child slot
- Right click the slot to open context menu
- Choose one of: `그룹`, `웹 열기`, `폴더 열기`, `프로그램 실행`, `비우기`
- For `그룹`: enter label
- For `웹/폴더/프로그램`: enter target URL/path
- Click `적용` (or press Enter) to save immediately via backend `save_config`

## 9. Troubleshooting
### Hotkey does not open overlay
- Ensure app process is running
- Verify `hotkey` syntax in config
- Restart app after changing hotkey

### Action does not run
- For `app` type, verify executable path exists
- For `folder` type, verify path exists
- For `command` type, test the command in terminal

### Overlay opens but immediately closes
- Some focus-stealing apps can cause blur-close behavior
- Retry with target app minimized and test again

### Build issue: `cargo` command is not recognized
- Cause: Rust installed but terminal PATH not refreshed.
- Fix:
```bash
cargo --version
```
- If still failing, close all terminals and reopen.
- If still failing, ensure `%USERPROFILE%\.cargo\bin` is in user PATH.

### Build issue: `failed to run 'cargo metadata' ... program not found` (from `npm run tauri dev`)
- Cause: `cargo` exists but the current shell session does not include cargo PATH.
- Fix:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;" + $env:Path
npm run tauri dev
```
- Permanent fix: add `%USERPROFILE%\.cargo\bin` to User PATH and open a new terminal.

### Build issue: `npm install` fails with `EACCES` / operation rejected by OS
- Cause: npm cache directory permission problem.
- Fix:
```powershell
if (Test-Path .npm-cache) { Remove-Item .npm-cache -Recurse -Force }
npm config set cache "$env:LOCALAPPDATA\npm-cache" --location=user
npm cache verify
npm install
```

### Build issue: `failed to download from https://index.crates.io/...`
- Cause: network/proxy/firewall blocks crates.io.
- Fix:
- Check internet/proxy/VPN policy.
- Allow `index.crates.io` and GitHub crates index access over HTTPS (443).
- Retry:
```powershell
cargo check --manifest-path src-tauri/Cargo.toml
```

### Build issue: `link.exe not found`
- Cause: MSVC linker missing.
- Fix:
- Install Visual Studio 2022 Build Tools with `Desktop development with C++`.
- Open a new terminal session and retry cargo commands.

### Build issue: `icons/icon.ico` not found; required for generating a Windows Resource file during tauri-build
- Cause: Tauri Windows resource icon missing.
- Fix:
- Ensure file exists at `src-tauri/icons/icon.ico`.
- Re-run:
```powershell
cargo check --manifest-path src-tauri/Cargo.toml
```

### Build issue: `Error: spawn EPERM` when Vite/esbuild starts
- Cause: endpoint security or OS policy blocks child process spawn.
- Fix:
- Retry in a fresh terminal.
- Temporarily whitelist Node.js/esbuild in security software.
- Remove `node_modules` and reinstall if needed:
```powershell
Remove-Item node_modules -Recurse -Force
npm install
```

## 10. Git Upload Privacy Check (Before Commit/Push)
- This repository should not contain personal absolute paths by default.
- Run quick scan:
```bash
rg -n "C:\\\\Users\\\\|PycharmProjects|<your-name>" -g "!node_modules/**" -g "!dist/**" -g "!src-tauri/target/**"
```
- If hits appear in source/docs, replace with `%USERPROFILE%` or generic examples.

## 11. Operational Checks (Weekly)
- Verify `autoStart` behavior still applies after Windows updates
- Validate key action items still point to valid paths/URLs
- Backup `%APPDATA%/LaunchOverlay/config.json`

