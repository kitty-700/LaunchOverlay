# LaunchOverlay Maintenance Manual

## 1. Code Layout
- `src/`: frontend overlay UI (TypeScript + CSS)
- `src-tauri/src/lib.rs`: app runtime, commands, action engine
- `src-tauri/tauri.conf.json`: window and app config
- `docs/`: operations and project governance docs

## 2. Core Responsibilities
- Frontend:
- Render radial sectors
- Handle selection via mouse/keyboard
- Provide right-click slot editor and persist item changes
- Invoke backend commands
- Backend:
- Manage config load/save
- Register global shortcut
- Execute actions (`url/app/folder/command/sequence`)
- Manage auto-start state

## 3. Config Compatibility Policy
- Keep backward-compatible defaults for new fields
- Use `serde(default)` when adding optional fields
- Never break existing action types without migration
- Hierarchy model:
- `OverlayItem.action` is optional
- `OverlayItem.children` is optional and recursive

## 4. Build and Release Flow
1. Update docs and release checklist
2. Validate app boots and hotkey opens overlay
3. Validate each action type with sample items
4. Build package:
```bash
npm run tauri build
```
5. Smoke test packaged executable on clean Windows user account

## 5. Upgrade Strategy
- JS deps:
```bash
npm outdated
npm update
```
- Rust deps:
```bash
cd src-tauri
cargo update
```
- Re-run manual smoke tests after dependency bumps

## 6. Common Change Scenarios
### Add new action type
1. Extend `ActionKind` enum
2. Extend executor `execute_action_internal`
3. Update frontend labels/help text
4. Add sample in default config

### Change hotkey behavior
1. Update config parser/validator
2. Re-register global shortcut safely
3. Verify no duplicate registration remains

### Change startup behavior
1. Update `autoStart` handling in config/command path
2. Verify sync between config and system startup registration
3. Re-test after reboot/sign-out

## 7. Regression Checklist
- Overlay opens from global hotkey
- Overlay closes on `Esc`
- Mouse hover selection matches expected sector
- `url/app/folder/command/sequence` all execute correctly
- `autoStart` config value persists and applies
- Config survives app restart

## 8. Pre-Commit Privacy Checklist
- Search for local absolute paths and names in tracked source/docs:
```bash
rg -n "C:\\\\Users\\\\|PycharmProjects|<your-name>" src src-tauri docs
```
- Ensure defaults stay generic (`notepad.exe`, `%USERPROFILE%\\Downloads`, public URLs)
- Do not commit runtime config from `%APPDATA%/LaunchOverlay/config.json`
- Keep `.claude` and local caches ignored via `.gitignore`

## 9. Recovery
- If config is invalid JSON, app rewrites default config
- Keep regular backup copy of `%APPDATA%/LaunchOverlay/config.json`
- If startup registration gets corrupted, set `autoStart` to `false` then `true` in config and restart app

