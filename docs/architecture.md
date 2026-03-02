# LaunchOverlay Architecture

## Runtime Model
1. The Tauri host process starts in background.
2. It registers a global shortcut (default `alt+space`).
3. On shortcut press, the host toggles a transparent always-on-top webview window.
4. Frontend renders radial sectors from `config.json`.
5. User selection is invoked back to Rust for execution.

## Data Flow
- Config source of truth: `%APPDATA%/LaunchOverlay/config.json`
- Frontend calls backend command `load_config`
- Backend validates schema and returns items
- Frontend persists slot edits via `save_config`
- Frontend sends selected action to `execute_action`

## Action Execution Boundary
- UI never executes shell operations directly.
- Rust backend executes all actions:
- `url` / `folder`: open through OS handler
- `app`: direct process spawn
- `command`: `cmd /C ...`
- `sequence`: depth-first step execution

## System Integrations
- Global shortcut plugin: invoke overlay from anywhere
- Auto-start plugin: toggle startup registration via settings
- Close interception: hide window instead of terminating process

## Extension Points
- Add category layers beyond current 2-ring UI model
- Add dedicated settings UI for hotkey/auto-start editing
- Expand tray menu commands
- Add telemetry/logging for failed actions


