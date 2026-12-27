// Example: Generic save detection using common patterns
// Searches standard locations for save files.

let paths = [];
let home = home_dir();

// Common save locations
let patterns = [
    home + "/.local/share/" + game_name() + "/saves/**/*",
    home + "/.config/" + game_name() + "/**/*.sav",
    home + "/Documents/My Games/" + game_name() + "/**/*",
    home + "/Saved Games/" + game_name() + "/**/*",
    home + "/." + game_id() + "/saves/**/*",
];

for pattern in patterns {
    let found = find_files(pattern);
    for p in found {
        paths.push(p);
    }
}

paths
