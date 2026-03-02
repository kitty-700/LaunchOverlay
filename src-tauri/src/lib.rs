use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use thiserror::Error;

const CONFIG_FILE_NAME: &str = "config.json";
const DEFAULT_HOTKEY: &str = "alt+space";

#[derive(Debug, Error)]
enum LaunchOverlayError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Tauri error: {0}")]
    Tauri(#[from] tauri::Error),
    #[error("{0}")]
    Message(String),
}

type AppResult<T> = Result<T, LaunchOverlayError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayConfig {
    hotkey: String,
    auto_start: bool,
    items: Vec<OverlayItem>,
}

impl Default for OverlayConfig {
    fn default() -> Self {
        Self {
            hotkey: DEFAULT_HOTKEY.to_string(),
            auto_start: false,
            items: vec![
                OverlayItem {
                    id: "web-hub".to_string(),
                    label: "Web Hub".to_string(),
                    description: Some("자주 쓰는 웹 링크".to_string()),
                    icon: None,
                    action: None,
                    children: Some(vec![
                        OverlayItem {
                            id: "open-google".to_string(),
                            label: "Google".to_string(),
                            description: Some("구글 검색".to_string()),
                            icon: None,
                            action: Some(OverlayAction {
                                kind: ActionKind::Url,
                                target: Some("https://www.google.com".to_string()),
                                args: None,
                                cwd: None,
                                steps: None,
                            }),
                            children: None,
                        },
                        OverlayItem {
                            id: "open-github".to_string(),
                            label: "GitHub".to_string(),
                            description: Some("깃허브 열기".to_string()),
                            icon: None,
                            action: Some(OverlayAction {
                                kind: ActionKind::Url,
                                target: Some("https://github.com".to_string()),
                                args: None,
                                cwd: None,
                                steps: None,
                            }),
                            children: None,
                        },
                        OverlayItem {
                            id: "open-youtube".to_string(),
                            label: "YouTube".to_string(),
                            description: Some("유튜브 열기".to_string()),
                            icon: None,
                            action: Some(OverlayAction {
                                kind: ActionKind::Url,
                                target: Some("https://www.youtube.com".to_string()),
                                args: None,
                                cwd: None,
                                steps: None,
                            }),
                            children: None,
                        },
                    ]),
                },
                OverlayItem {
                    id: "dev-tools".to_string(),
                    label: "Dev Tools".to_string(),
                    description: Some("개발 도구/폴더".to_string()),
                    icon: None,
                    action: None,
                    children: Some(vec![
                        OverlayItem {
                            id: "apps".to_string(),
                            label: "Apps".to_string(),
                            description: Some("자주 실행하는 앱".to_string()),
                            icon: None,
                            action: None,
                            children: Some(vec![
                                OverlayItem {
                                    id: "open-notepad".to_string(),
                                    label: "Notepad".to_string(),
                                    description: Some("메모장 실행".to_string()),
                                    icon: None,
                                    action: Some(OverlayAction {
                                        kind: ActionKind::App,
                                        target: Some("notepad.exe".to_string()),
                                        args: None,
                                        cwd: None,
                                        steps: None,
                                    }),
                                    children: None,
                                },
                                OverlayItem {
                                    id: "open-calc".to_string(),
                                    label: "Calculator".to_string(),
                                    description: Some("계산기 실행".to_string()),
                                    icon: None,
                                    action: Some(OverlayAction {
                                        kind: ActionKind::App,
                                        target: Some("calc.exe".to_string()),
                                        args: None,
                                        cwd: None,
                                        steps: None,
                                    }),
                                    children: None,
                                },
                            ]),
                        },
                        OverlayItem {
                            id: "folders".to_string(),
                            label: "Folders".to_string(),
                            description: Some("자주 여는 폴더".to_string()),
                            icon: None,
                            action: None,
                            children: Some(vec![
                                OverlayItem {
                                    id: "open-downloads".to_string(),
                                    label: "Downloads".to_string(),
                                    description: Some("다운로드 폴더".to_string()),
                                    icon: None,
                                    action: Some(OverlayAction {
                                        kind: ActionKind::Folder,
                                        target: Some("%USERPROFILE%\\Downloads".to_string()),
                                        args: None,
                                        cwd: None,
                                        steps: None,
                                    }),
                                    children: None,
                                },
                                OverlayItem {
                                    id: "open-desktop".to_string(),
                                    label: "Desktop".to_string(),
                                    description: Some("바탕화면 폴더".to_string()),
                                    icon: None,
                                    action: Some(OverlayAction {
                                        kind: ActionKind::Folder,
                                        target: Some("%USERPROFILE%\\Desktop".to_string()),
                                        args: None,
                                        cwd: None,
                                        steps: None,
                                    }),
                                    children: None,
                                },
                            ]),
                        },
                    ]),
                },
                OverlayItem {
                    id: "terminal".to_string(),
                    label: "Terminal".to_string(),
                    description: Some("PowerShell 열기".to_string()),
                    icon: None,
                    action: Some(OverlayAction {
                        kind: ActionKind::Command,
                        target: Some("start powershell".to_string()),
                        args: None,
                        cwd: None,
                        steps: None,
                    }),
                    children: None,
                },
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayItem {
    id: String,
    label: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    action: Option<OverlayAction>,
    #[serde(default)]
    children: Option<Vec<OverlayItem>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayAction {
    #[serde(rename = "type")]
    kind: ActionKind,
    #[serde(default)]
    target: Option<String>,
    #[serde(default)]
    args: Option<Vec<String>>,
    #[serde(default)]
    cwd: Option<String>,
    #[serde(default)]
    steps: Option<Vec<OverlayAction>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ActionKind {
    Url,
    App,
    Folder,
    Command,
    Sequence,
}

impl From<LaunchOverlayError> for String {
    fn from(value: LaunchOverlayError) -> Self {
        value.to_string()
    }
}

fn config_path(app: &AppHandle) -> AppResult<PathBuf> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|err| LaunchOverlayError::Message(format!("Failed to resolve app data dir: {err}")))?;
    fs::create_dir_all(&data_dir)?;
    Ok(data_dir.join(CONFIG_FILE_NAME))
}

fn write_config(app: &AppHandle, config: &OverlayConfig) -> AppResult<()> {
    validate_config(config)?;
    let path = config_path(app)?;
    let json = serde_json::to_string_pretty(config)?;
    fs::write(path, json)?;
    Ok(())
}

fn read_or_create_config(app: &AppHandle) -> AppResult<OverlayConfig> {
    let path = config_path(app)?;
    if !path.exists() {
        let default_config = OverlayConfig::default();
        write_config(app, &default_config)?;
        return Ok(default_config);
    }

    let content = fs::read_to_string(&path)?;
    let parsed = serde_json::from_str::<OverlayConfig>(&content);
    match parsed {
        Ok(config) => {
            validate_config(&config)?;
            Ok(config)
        }
        Err(parse_err) => {
            let backup_path = path.with_extension("broken.json");
            let _ = fs::copy(&path, backup_path);
            let default_config = OverlayConfig::default();
            write_config(app, &default_config)?;
            eprintln!("Invalid config detected and replaced by default: {parse_err}");
            Ok(default_config)
        }
    }
}

fn validate_config(config: &OverlayConfig) -> AppResult<()> {
    if config.hotkey.trim().is_empty() {
        return Err(LaunchOverlayError::Message("hotkey cannot be empty".to_string()));
    }

    let mut ids = HashSet::new();
    for item in &config.items {
        validate_item(item, &mut ids)?;
    }
    Ok(())
}

fn validate_item(item: &OverlayItem, ids: &mut HashSet<String>) -> AppResult<()> {
    if item.id.trim().is_empty() {
        return Err(LaunchOverlayError::Message("item id cannot be empty".to_string()));
    }
    if item.label.trim().is_empty() {
        return Err(LaunchOverlayError::Message("item label cannot be empty".to_string()));
    }
    if !ids.insert(item.id.clone()) {
        return Err(LaunchOverlayError::Message(format!("duplicate item id: {}", item.id)));
    }

    if let Some(action) = &item.action {
        validate_action(action)?;
    }
    if let Some(children) = &item.children {
        for child in children {
            validate_item(child, ids)?;
        }
    }
    Ok(())
}

fn validate_action(action: &OverlayAction) -> AppResult<()> {
    match action.kind {
        ActionKind::Url | ActionKind::App | ActionKind::Folder | ActionKind::Command => {
            let target = action.target.as_ref().map(|value| value.trim()).unwrap_or("");
            if target.is_empty() {
                return Err(LaunchOverlayError::Message(
                    "action target is required for url/app/folder/command".to_string(),
                ));
            }
        }
        ActionKind::Sequence => {
            let steps = action.steps.as_ref().ok_or_else(|| {
                LaunchOverlayError::Message("sequence action requires non-empty steps".to_string())
            })?;
            if steps.is_empty() {
                return Err(LaunchOverlayError::Message(
                    "sequence action requires non-empty steps".to_string(),
                ));
            }
            for step in steps {
                validate_action(step)?;
            }
        }
    }
    Ok(())
}

fn get_main_window(app: &AppHandle) -> AppResult<tauri::WebviewWindow> {
    app.get_webview_window("main")
        .ok_or_else(|| LaunchOverlayError::Message("main window not found".to_string()))
}

fn show_overlay_window(app: &AppHandle) -> AppResult<()> {
    let window = get_main_window(app)?;
    window.show()?;
    let _ = window.set_focus();
    let _ = window.emit("overlay:opened", ());
    Ok(())
}

fn hide_overlay_window(app: &AppHandle) -> AppResult<()> {
    let window = get_main_window(app)?;
    window.hide()?;
    Ok(())
}

fn toggle_overlay_window(app: &AppHandle) -> AppResult<()> {
    let window = get_main_window(app)?;
    if window.is_visible()? {
        window.hide()?;
    } else {
        window.show()?;
        let _ = window.set_focus();
        let _ = window.emit("overlay:opened", ());
    }
    Ok(())
}

#[cfg(desktop)]
fn setup_tray_icon(app: &AppHandle) -> AppResult<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let open_item = MenuItem::with_id(app, "tray_open_overlay", "오버레이 열기/닫기", true, None::<&str>)?;
    let config_item = MenuItem::with_id(app, "tray_open_config", "설정 폴더 열기", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "tray_quit", "종료", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open_item, &config_item, &separator, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .menu(&menu)
        .tooltip("LaunchOverlay")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            match event.id().as_ref() {
                "tray_open_overlay" => {
                    let _ = toggle_overlay_window(app);
                }
                "tray_open_config" => {
                    let _ = open_config_folder_internal(app);
                }
                "tray_quit" => {
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button,
                button_state,
                ..
            } = event
            {
                if button == MouseButton::Left && button_state == MouseButtonState::Up {
                    let _ = toggle_overlay_window(tray.app_handle());
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app).map_err(|err| {
        LaunchOverlayError::Message(format!("Failed to create tray icon: {err}"))
    })?;
    Ok(())
}

#[cfg(desktop)]
fn apply_hotkey(app: &AppHandle, hotkey: &str) -> AppResult<()> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;

    let manager = app.global_shortcut();
    manager.unregister_all().map_err(|err| {
        LaunchOverlayError::Message(format!("Failed to clear existing global hotkeys: {err}"))
    })?;
    manager.register(hotkey).map_err(|err| {
        LaunchOverlayError::Message(format!("Failed to register hotkey `{hotkey}`: {err}"))
    })?;
    Ok(())
}

#[cfg(desktop)]
fn setup_hotkey_plugin(app: &AppHandle) -> AppResult<()> {
    use tauri_plugin_global_shortcut::ShortcutState;

    app.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    let _ = toggle_overlay_window(app);
                }
            })
            .build(),
    )
    .map_err(|err| {
        LaunchOverlayError::Message(format!("Failed to initialize global shortcut plugin: {err}"))
    })?;

    let cfg = read_or_create_config(app).unwrap_or_default();
    if apply_hotkey(app, &cfg.hotkey).is_err() {
        apply_hotkey(app, DEFAULT_HOTKEY)?;
    }
    Ok(())
}

#[cfg(desktop)]
fn sync_autostart(app: &AppHandle, enabled: bool) -> AppResult<()> {
    use tauri_plugin_autostart::ManagerExt;

    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|err| {
            LaunchOverlayError::Message(format!("Failed to enable auto-start: {err}"))
        })?;
    } else {
        manager.disable().map_err(|err| {
            LaunchOverlayError::Message(format!("Failed to disable auto-start: {err}"))
        })?;
    }
    Ok(())
}

fn run_command_with_cwd(command: &mut Command, cwd: &Option<String>) {
    if let Some(dir) = cwd
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(expand_env_vars)
    {
        command.current_dir(Path::new(&dir));
    }
}

fn expand_env_vars(value: &str) -> String {
    let mut expanded = String::new();
    let chars: Vec<char> = value.chars().collect();
    let mut index = 0;
    while index < chars.len() {
        if chars[index] == '%' {
            let start = index + 1;
            let mut end = start;
            while end < chars.len() && chars[end] != '%' {
                end += 1;
            }
            if end < chars.len() && end > start {
                let key: String = chars[start..end].iter().collect();
                if let Ok(env_value) = std::env::var(&key) {
                    expanded.push_str(&env_value);
                } else {
                    expanded.push('%');
                    expanded.push_str(&key);
                    expanded.push('%');
                }
                index = end + 1;
                continue;
            }
        }
        expanded.push(chars[index]);
        index += 1;
    }
    expanded
}

fn required_target(action: &OverlayAction) -> AppResult<String> {
    let raw_target = action
        .target
        .as_deref()
        .map(str::trim)
        .ok_or_else(|| LaunchOverlayError::Message("Missing action target".to_string()))?;
    if raw_target.is_empty() {
        return Err(LaunchOverlayError::Message("Missing action target".to_string()));
    }
    Ok(expand_env_vars(raw_target))
}

fn execute_action_internal(action: &OverlayAction) -> AppResult<()> {
    match action.kind {
        ActionKind::Url => {
            let target = required_target(action)?;
            open::that(&target)
                .map_err(|err| LaunchOverlayError::Message(format!("Failed to open URL: {err}")))?;
        }
        ActionKind::Folder => {
            let target = required_target(action)?;
            if !Path::new(&target).exists() {
                return Err(LaunchOverlayError::Message(format!(
                    "Folder path not found: {target}"
                )));
            }
            open::that(&target).map_err(|err| {
                LaunchOverlayError::Message(format!("Failed to open folder `{target}`: {err}"))
            })?;
        }
        ActionKind::App => {
            let target = required_target(action)?;
            let mut command = Command::new(&target);
            if let Some(args) = &action.args {
                command.args(args);
            }
            run_command_with_cwd(&mut command, &action.cwd);
            command.spawn().map_err(|err| {
                LaunchOverlayError::Message(format!("Failed to run app `{target}`: {err}"))
            })?;
        }
        ActionKind::Command => {
            let target = required_target(action)?;
            let mut command = Command::new("cmd");
            command.arg("/C").arg(&target);
            if let Some(args) = &action.args {
                command.args(args);
            }
            run_command_with_cwd(&mut command, &action.cwd);
            command.spawn().map_err(|err| {
                LaunchOverlayError::Message(format!("Failed to run command `{target}`: {err}"))
            })?;
        }
        ActionKind::Sequence => {
            let steps = action
                .steps
                .as_ref()
                .ok_or_else(|| LaunchOverlayError::Message("sequence action has no steps".to_string()))?;
            for step in steps {
                execute_action_internal(step)?;
            }
        }
    }
    Ok(())
}

fn open_config_folder_internal(app: &AppHandle) -> AppResult<()> {
    let path = config_path(app)?;
    let folder = path
        .parent()
        .ok_or_else(|| LaunchOverlayError::Message("config parent path not found".to_string()))?;
    open::that(folder).map_err(|err| {
        LaunchOverlayError::Message(format!("Failed to open config folder: {err}"))
    })?;
    Ok(())
}

#[tauri::command]
fn load_config(app: AppHandle) -> Result<OverlayConfig, String> {
    read_or_create_config(&app).map_err(Into::into)
}

#[tauri::command]
fn save_config(app: AppHandle, config: OverlayConfig) -> Result<(), String> {
    write_config(&app, &config).map_err(String::from)?;

    #[cfg(desktop)]
    {
        if apply_hotkey(&app, &config.hotkey).is_err() {
            apply_hotkey(&app, DEFAULT_HOTKEY).map_err(String::from)?;
        }
        sync_autostart(&app, config.auto_start).map_err(String::from)?;
    }
    Ok(())
}

#[tauri::command]
fn execute_action(action: OverlayAction) -> Result<(), String> {
    execute_action_internal(&action).map_err(Into::into)
}

#[tauri::command]
fn hide_overlay(app: AppHandle) -> Result<(), String> {
    hide_overlay_window(&app).map_err(Into::into)
}

#[tauri::command]
fn show_overlay(app: AppHandle) -> Result<(), String> {
    show_overlay_window(&app).map_err(Into::into)
}

#[tauri::command]
fn toggle_overlay(app: AppHandle) -> Result<(), String> {
    toggle_overlay_window(&app).map_err(Into::into)
}

#[tauri::command]
fn open_config_folder(app: AppHandle) -> Result<(), String> {
    open_config_folder_internal(&app).map_err(Into::into)
}

#[tauri::command]
fn is_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        return app
            .autolaunch()
            .is_enabled()
            .map_err(|err| format!("Failed to read auto-start state: {err}"));
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Ok(false)
    }
}

#[tauri::command]
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<(), String> {
    #[cfg(desktop)]
    {
        sync_autostart(&app, enabled).map_err(String::from)?;
    }

    let mut config = read_or_create_config(&app).map_err(String::from)?;
    config.auto_start = enabled;
    write_config(&app, &config).map_err(String::from)?;
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn setup_window_behavior(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let close_window = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = close_window.hide();
            }
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();
            let config = read_or_create_config(&app_handle).unwrap_or_default();

            #[cfg(desktop)]
            {
                // Auto-start plugin is required for Windows startup registration.
                let _ = app_handle.plugin(tauri_plugin_autostart::init(
                    tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                    Some(vec!["--background"]),
                ));
                let _ = sync_autostart(&app_handle, config.auto_start);
                setup_hotkey_plugin(&app_handle)?;
                setup_tray_icon(&app_handle)?;
            }

            setup_window_behavior(&app_handle);
            if std::env::args().any(|arg| arg == "--background") {
                let _ = hide_overlay_window(&app_handle);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            save_config,
            execute_action,
            hide_overlay,
            show_overlay,
            toggle_overlay,
            open_config_folder,
            is_autostart_enabled,
            set_autostart_enabled,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

