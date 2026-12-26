/**
 * Composable for Android TV mode support.
 *
 * Provides TV device detection, D-pad navigation state,
 * and 10-foot UI recommendations.
 */

export interface TvCapabilities {
  isTv: boolean;
  supportsLeanback: boolean;
  supportsTouch: boolean;
  hasDpad: boolean;
  screenSizeClass: string;
  deviceModel: string;
  sdkInt: number;
}

export type DpadDirection =
  "up" | "down" | "left" | "right" | "center" | "back";

export interface FocusState {
  focusedElementId: string | null;
  focusedIndex: number | null;
  totalItems: number;
  focusVisible: boolean;
}

export interface TvModeStateResponse {
  capabilities: TvCapabilities;
  isTvMode: boolean;
  focusState: FocusState;
  uiScaleFactor: number;
  minFocusTargetSizeDp: number;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useTvMode() {
  const tvState = ref<TvModeStateResponse | null>(null);
  const isTvMode = ref(false);
  const capabilities = ref<TvCapabilities | null>(null);

  /**
   * Get the full TV mode state.
   */
  async function getState(): Promise<TvModeStateResponse | null> {
    try {
      const invoke = await getInvoke();
      const state = await invoke<TvModeStateResponse>("tv_mode_get_state");
      tvState.value = state;
      isTvMode.value = state.isTvMode;
      capabilities.value = state.capabilities;
      return state;
    } catch {
      return null;
    }
  }

  /**
   * Check if the device is an Android TV.
   */
  async function checkIsTv(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const result = await invoke<boolean>("tv_mode_is_tv");
      return result;
    } catch {
      return false;
    }
  }

  /**
   * Check if TV mode is enabled.
   */
  async function checkEnabled(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const result = await invoke<boolean>("tv_mode_is_enabled");
      isTvMode.value = result;
      return result;
    } catch {
      return false;
    }
  }

  /**
   * Enable or disable TV mode.
   */
  async function setEnabled(enabled: boolean): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("tv_mode_set_enabled", { enabled });
      isTvMode.value = enabled;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the device capabilities.
   */
  async function getCapabilities(): Promise<TvCapabilities | null> {
    try {
      const invoke = await getInvoke();
      const caps = await invoke<TvCapabilities>("tv_mode_get_capabilities");
      capabilities.value = caps;
      return caps;
    } catch {
      return null;
    }
  }

  /**
   * Detect TV capabilities from the system (refreshes state).
   */
  async function detectCapabilities(): Promise<TvCapabilities | null> {
    try {
      const invoke = await getInvoke();
      const caps = await invoke<TvCapabilities>("tv_mode_detect_capabilities");
      capabilities.value = caps;
      await getState();
      return caps;
    } catch {
      return null;
    }
  }

  /**
   * Handle a D-pad key press by direction name.
   */
  async function handleDpadKey(direction: DpadDirection): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const handled = await invoke<boolean>("tv_mode_handle_dpad_key", {
        direction,
      });
      await getState();
      return handled;
    } catch {
      return false;
    }
  }

  /**
   * Handle a D-pad key press by Android key code.
   */
  async function handleKeyCode(keyCode: number): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const handled = await invoke<boolean>("tv_mode_handle_key_code", {
        keyCode,
      });
      await getState();
      return handled;
    } catch {
      return false;
    }
  }

  /**
   * Get the current focus state.
   */
  async function getFocusState(): Promise<FocusState | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<FocusState>("tv_mode_get_focus_state");
    } catch {
      return null;
    }
  }

  /**
   * Set the total number of focusable items.
   */
  async function setTotalItems(count: number): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("tv_mode_set_total_items", { count });
      await getState();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Set focus to a specific index.
   */
  async function setFocus(index: number): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const result = await invoke<boolean>("tv_mode_set_focus", { index });
      await getState();
      return result;
    } catch {
      return false;
    }
  }

  /**
   * Clear the current focus.
   */
  async function clearFocus(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("tv_mode_clear_focus");
      await getState();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the recommended UI scale factor.
   */
  async function getUiScale(): Promise<number> {
    try {
      const invoke = await getInvoke();
      return await invoke<number>("tv_mode_get_ui_scale");
    } catch {
      return 1.0;
    }
  }

  /**
   * Refresh the TV mode state.
   */
  async function refresh(): Promise<void> {
    await getState();
  }

  return {
    tvState: readonly(tvState),
    isTvMode: readonly(isTvMode),
    capabilities: readonly(capabilities),
    getState,
    checkIsTv,
    checkEnabled,
    setEnabled,
    getCapabilities,
    detectCapabilities,
    handleDpadKey,
    handleKeyCode,
    getFocusState,
    setTotalItems,
    setFocus,
    clearFocus,
    getUiScale,
    refresh,
  };
}
