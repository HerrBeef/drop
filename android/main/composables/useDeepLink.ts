/**
 * Composable for handling deep links (headwater:// URLs).
 *
 * Deep links allow opening specific content in the app from external sources:
 * - headwater://game/<id> — open game detail
 * - headwater://game/<id>/install — trigger install
 * - headwater://app/<id> — open app detail
 * - headwater://app/<id>/install — trigger install for app
 * - headwater://settings — open settings
 * - headwater://downloads — open downloads
 * - headwater://library — open library
 * - headwater://server/<alias>/game/<id> — server-specific game
 * - headwater://server/<alias>/app/<id> — server-specific app
 */

export interface DeepLink {
  type:
    | "gameDetail"
    | "gameInstall"
    | "appDetail"
    | "appInstall"
    | "settings"
    | "downloads"
    | "library"
    | "serverGame"
    | "serverApp"
    | "unknown";
  id?: string;
  alias?: string;
  raw?: string;
}

export interface DeepLinkIntentResult {
  url: string;
  success: boolean;
  error: string | null;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useDeepLink() {
  const router = useRouter();
  const pendingCount = ref(0);
  const lastDeepLink = ref<DeepLink | null>(null);

  /**
   * Parse a deep link URL into a DeepLink object.
   */
  async function parseDeepLink(url: string): Promise<DeepLink> {
    try {
      const invoke = await getInvoke();
      return await invoke<DeepLink>("deep_link_parse", { url });
    } catch {
      // Fallback: parse client-side for browser dev mode
      return parseDeepLinkClient(url);
    }
  }

  /**
   * Get the frontend route for a deep link URL.
   */
  async function getDeepLinkRoute(url: string): Promise<string> {
    try {
      const invoke = await getInvoke();
      return await invoke<string>("deep_link_route", { url });
    } catch {
      const link = parseDeepLinkClient(url);
      return deepLinkToRoute(link);
    }
  }

  /**
   * Register a deep link URL and navigate to its route.
   */
  async function handleDeepLink(url: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const link = await invoke<DeepLink>("deep_link_register", { url });
      lastDeepLink.value = link;

      if (link.type === "unknown") {
        console.warn("Unknown deep link:", url);
        return false;
      }

      const route = deepLinkToRoute(link);
      await router.push(route);
      await refreshPendingCount();
      return true;
    } catch (e) {
      console.error("Failed to handle deep link:", e);
      return false;
    }
  }

  /**
   * Check if the app was launched from a deep link intent (Android).
   * If so, register and navigate to it.
   */
  async function checkLaunchIntent(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const wasLaunched = await invoke<boolean>(
        "deep_link_was_launched_from_link",
      );
      if (!wasLaunched) return false;

      const link = await invoke<DeepLink | null>("deep_link_register_intent");
      if (!link || link.type === "unknown") return false;

      lastDeepLink.value = link;
      const route = deepLinkToRoute(link);
      await router.push(route);
      await refreshPendingCount();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the next pending deep link and navigate to it.
   */
  async function processNextDeepLink(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const link = await invoke<DeepLink | null>("deep_link_pop");
      if (!link) return false;

      lastDeepLink.value = link;
      const route = deepLinkToRoute(link);
      await router.push(route);
      await refreshPendingCount();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get all pending deep links.
   */
  async function getPendingDeepLinks(): Promise<DeepLink[]> {
    try {
      const invoke = await getInvoke();
      return await invoke<DeepLink[]>("deep_link_list");
    } catch {
      return [];
    }
  }

  /**
   * Clear all pending deep links.
   */
  async function clearPendingDeepLinks(): Promise<number> {
    try {
      const invoke = await getInvoke();
      const count = await invoke<number>("deep_link_clear");
      pendingCount.value = 0;
      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Refresh the pending deep link count.
   */
  async function refreshPendingCount(): Promise<void> {
    try {
      const invoke = await getInvoke();
      pendingCount.value = await invoke<number>("deep_link_count");
    } catch {
      pendingCount.value = 0;
    }
  }

  /**
   * Get the intent URL from Android (if launched via deep link).
   */
  async function getIntentUrl(): Promise<DeepLinkIntentResult | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<DeepLinkIntentResult>("deep_link_get_intent_url");
    } catch {
      return null;
    }
  }

  /**
   * Start listening for real-time deep link events from the
   * tauri-plugin-deep-link plugin. Returns an unlisten function.
   *
   * When a deep link is received while the app is running, it will be
   * automatically parsed and navigated to.
   */
  async function startListening(): Promise<(() => void) | null> {
    try {
      const { onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
      const unlisten = await onOpenUrl((urls) => {
        for (const url of urls) {
          handleDeepLink(url);
        }
      });
      return unlisten;
    } catch {
      // Plugin not available (browser dev mode)
      return null;
    }
  }

  return {
    pendingCount: readonly(pendingCount),
    lastDeepLink: readonly(lastDeepLink),
    parseDeepLink,
    getDeepLinkRoute,
    handleDeepLink,
    checkLaunchIntent,
    processNextDeepLink,
    getPendingDeepLinks,
    clearPendingDeepLinks,
    refreshPendingCount,
    getIntentUrl,
    startListening,
  };
}

/**
 * Client-side deep link parser (fallback for browser dev mode).
 */
function parseDeepLinkClient(url: string): DeepLink {
  const trimmed = url.trim();
  if (!trimmed.startsWith("headwater://")) {
    return { type: "unknown", raw: trimmed };
  }

  let rest = trimmed.slice("headwater://".length);
  rest = rest.split("?")[0] || rest;
  rest = rest.replace(/\/+$/, "");

  if (!rest) return { type: "unknown", raw: trimmed };

  const segments = rest.split("/");

  switch (segments.length) {
    case 1:
      if (segments[0] === "settings") return { type: "settings" };
      if (segments[0] === "downloads") return { type: "downloads" };
      if (segments[0] === "library") return { type: "library" };
      break;
    case 2:
      if (segments[0] === "game")
        return { type: "gameDetail", id: segments[1] };
      if (segments[0] === "app") return { type: "appDetail", id: segments[1] };
      break;
    case 3:
      if (segments[0] === "game" && segments[2] === "install") {
        return { type: "gameInstall", id: segments[1] };
      }
      if (segments[0] === "app" && segments[2] === "install") {
        return { type: "appInstall", id: segments[1] };
      }
      break;
    case 4:
      if (segments[0] === "server" && segments[2] === "game") {
        return {
          type: "serverGame",
          alias: segments[1],
          id: segments[3],
        };
      }
      if (segments[0] === "server" && segments[2] === "app") {
        return {
          type: "serverApp",
          alias: segments[1],
          id: segments[3],
        };
      }
      break;
  }

  return { type: "unknown", raw: trimmed };
}

/**
 * Convert a DeepLink to a frontend route path.
 */
function deepLinkToRoute(link: DeepLink): string {
  switch (link.type) {
    case "gameDetail":
      return `/library?game=${link.id}`;
    case "gameInstall":
      return `/library?game=${link.id}&action=install`;
    case "appDetail":
      return `/apps?app=${link.id}`;
    case "appInstall":
      return `/apps?app=${link.id}&action=install`;
    case "settings":
      return "/settings";
    case "downloads":
      return "/downloads";
    case "library":
      return "/library";
    case "serverGame":
      return `/library?server=${link.alias}&game=${link.id}`;
    case "serverApp":
      return `/apps?server=${link.alias}&app=${link.id}`;
    default:
      return "/";
  }
}
