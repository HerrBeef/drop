// Example: Unity game save detection
// Unity typically stores saves in XDG config/data directories on Linux
// and AppData on Windows.

let paths = [];

// Linux: XDG config
let config_dir = xdg_config_dir();
if file_exists(config_dir) {
    let unity_saves = find_files(config_dir + "/unity3d/" + game_name() + "/**/*.sav");
    for p in unity_saves {
        paths.push(p);
    }
}

// Linux: XDG data
let data_dir = xdg_data_dir();
if file_exists(data_dir) {
    let data_saves = find_files(data_dir + "/" + game_name() + "/saves/**/*");
    for p in data_saves {
        paths.push(p);
    }
}

// Windows: AppDataLocalLow (common for Unity)
let local_low = get_env("LOCALAPPDATA");
if local_low != "" {
    let win_saves = find_files(local_low + "Low/" + game_name() + "/ **/*");
    for p in win_saves {
        paths.push(p);
    }
}

paths
