# Save Detection Scripts

Rhai scripts for discovering game save files. These scripts run in a
sandboxed environment with read-only filesystem access.

## Script API

| Function | Description |
|----------|-------------|
| `home_dir()` | User home directory path |
| `game_dir()` | Game installation directory (or error if not installed) |
| `game_name()` | Game display name |
| `game_id()` | Game identifier |
| `xdg_data_dir()` | XDG data directory (`~/.local/share`) |
| `xdg_config_dir()` | XDG config directory (`~/.config`) |
| `get_env(var)` | Read allowed env var (HOME, USER, XDG_*, APPDATA, etc.) |
| `find_files(pattern)` | Glob search, returns array of absolute paths |
| `file_exists(path)` | Check if path exists (within allowed directories) |

## Sandbox Restrictions

- **Fuel limit**: 100,000 operations (prevents infinite loops)
- **Path restrictions**: Only home directory and XDG dirs are accessible
- **Blocked paths**: `/etc`, `/root`, `/proc`, `/sys`, `/dev`, `/boot`
- **Env vars**: Only allowlisted variables can be read
- **Max files**: 10,000 files per script execution

## Examples

- `unity.rhai` — Unity engine save detection
- `generic.rhai` — Common save location patterns

## Writing Scripts

Scripts must return an array of absolute path strings:

```rhai
let paths = [];
paths.push(find_files(home_dir() + "/.game/saves/*"));
paths
```
