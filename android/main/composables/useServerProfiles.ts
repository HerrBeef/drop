/**
 * Composable for managing multiple Headwater server profiles.
 *
 * Allows connecting to and switching between multiple Headwater
 * server instances from a single app.
 */

export interface ServerProfile {
  alias: string;
  name: string;
  url: string;
  authToken: string | null;
  clientId: string | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ServerProfileExport {
  alias: string;
  name: string;
  url: string;
  isActive: boolean;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useServerProfiles() {
  const profiles = ref<ServerProfile[]>([]);
  const activeProfile = ref<ServerProfile | null>(null);
  const profileCount = ref(0);

  /**
   * List all server profiles.
   */
  async function listProfiles(): Promise<ServerProfile[]> {
    try {
      const invoke = await getInvoke();
      const list = await invoke<ServerProfile[]>("server_profiles_list");
      profiles.value = list;
      profileCount.value = list.length;
      return list;
    } catch {
      return [];
    }
  }

  /**
   * Get a specific profile by alias.
   */
  async function getProfile(alias: string): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<ServerProfile | null>("server_profiles_get", {
        alias,
      });
    } catch {
      return null;
    }
  }

  /**
   * Get the currently active profile.
   */
  async function getActiveProfile(): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      const active = await invoke<ServerProfile | null>(
        "server_profiles_get_active",
      );
      activeProfile.value = active;
      return active;
    } catch {
      return null;
    }
  }

  /**
   * Get the active profile's alias.
   */
  async function getActiveAlias(): Promise<string | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<string | null>("server_profiles_get_active_alias");
    } catch {
      return null;
    }
  }

  /**
   * Add a new server profile.
   */
  async function addProfile(
    alias: string,
    name: string,
    url: string,
  ): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      const profile = await invoke<ServerProfile>("server_profiles_add", {
        alias,
        name,
        url,
      });
      await listProfiles();
      await getActiveProfile();
      return profile;
    } catch (e) {
      console.error("Failed to add profile:", e);
      return null;
    }
  }

  /**
   * Update an existing profile.
   */
  async function updateProfile(
    alias: string,
    updates: {
      name?: string;
      url?: string;
      authToken?: string;
      clientId?: string;
    },
  ): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      const profile = await invoke<ServerProfile>("server_profiles_update", {
        alias,
        name: updates.name ?? null,
        url: updates.url ?? null,
        authToken: updates.authToken ?? null,
        clientId: updates.clientId ?? null,
      });
      await listProfiles();
      return profile;
    } catch (e) {
      console.error("Failed to update profile:", e);
      return null;
    }
  }

  /**
   * Set authentication credentials for a profile.
   */
  async function setAuth(
    alias: string,
    authToken: string,
    clientId: string,
  ): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      const profile = await invoke<ServerProfile>("server_profiles_set_auth", {
        alias,
        authToken,
        clientId,
      });
      await listProfiles();
      return profile;
    } catch (e) {
      console.error("Failed to set auth:", e);
      return null;
    }
  }

  /**
   * Clear authentication credentials for a profile.
   */
  async function clearAuth(alias: string): Promise<ServerProfile | null> {
    try {
      const invoke = await getInvoke();
      const profile = await invoke<ServerProfile>(
        "server_profiles_clear_auth",
        { alias },
      );
      await listProfiles();
      return profile;
    } catch (e) {
      console.error("Failed to clear auth:", e);
      return null;
    }
  }

  /**
   * Remove a server profile.
   */
  async function removeProfile(alias: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("server_profiles_remove", { alias });
      await listProfiles();
      await getActiveProfile();
      return true;
    } catch (e) {
      console.error("Failed to remove profile:", e);
      return false;
    }
  }

  /**
   * Set the active server profile.
   */
  async function setActiveProfile(alias: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("server_profiles_set_active", { alias });
      await listProfiles();
      await getActiveProfile();
      return true;
    } catch (e) {
      console.error("Failed to set active profile:", e);
      return false;
    }
  }

  /**
   * Check if a profile exists.
   */
  async function profileExists(alias: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      return await invoke<boolean>("server_profiles_exists", { alias });
    } catch {
      return false;
    }
  }

  /**
   * Export all profiles (excludes auth tokens).
   */
  async function exportProfiles(): Promise<ServerProfileExport[]> {
    try {
      const invoke = await getInvoke();
      return await invoke<ServerProfileExport[]>("server_profiles_export");
    } catch {
      return [];
    }
  }

  /**
   * Import profiles from exported data.
   */
  async function importProfiles(data: ServerProfileExport[]): Promise<number> {
    try {
      const invoke = await getInvoke();
      const count = await invoke<number>("server_profiles_import", {
        profiles: data,
      });
      await listProfiles();
      return count;
    } catch (e) {
      console.error("Failed to import profiles:", e);
      return 0;
    }
  }

  /**
   * Clear all profiles.
   */
  async function clearAll(): Promise<number> {
    try {
      const invoke = await getInvoke();
      const count = await invoke<number>("server_profiles_clear_all");
      profiles.value = [];
      activeProfile.value = null;
      profileCount.value = 0;
      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Refresh all profile data.
   */
  async function refresh(): Promise<void> {
    await listProfiles();
    await getActiveProfile();
  }

  return {
    profiles: readonly(profiles),
    activeProfile: readonly(activeProfile),
    profileCount: readonly(profileCount),
    listProfiles,
    getProfile,
    getActiveProfile,
    getActiveAlias,
    addProfile,
    updateProfile,
    setAuth,
    clearAuth,
    removeProfile,
    setActiveProfile,
    profileExists,
    exportProfiles,
    importProfiles,
    clearAll,
    refresh,
  };
}
