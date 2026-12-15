import { isNativeApp } from "./api";

/** Build number baked in by CI (the GitHub Actions run number); 0 for local builds. */
export const APP_BUILD = Number(import.meta.env.VITE_APP_BUILD || 0);
/** "owner/repo" whose GitHub Releases carry new APKs; set by CI. */
const UPDATE_REPO = import.meta.env.VITE_UPDATE_REPO || "";
const DISMISSED_KEY = "fitforge.updateDismissed";

export interface AppUpdate {
  build: number;
  url: string;
}

/**
 * Asks GitHub for the newest release (tagged `build-<n>`) and returns it when it is newer
 * than this app. Only the Android app checks; the website is updated on the server.
 */
export async function checkForUpdate(): Promise<AppUpdate | null> {
  if (!isNativeApp || !UPDATE_REPO || !APP_BUILD) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const release = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: { name: string; browser_download_url: string }[];
    };
    const build = Number(/^build-(\d+)$/.exec(release.tag_name ?? "")?.[1] ?? 0);
    if (build <= APP_BUILD || build <= Number(localStorage.getItem(DISMISSED_KEY) || 0)) return null;
    const apk = release.assets?.find((a) => a.name.endsWith(".apk"));
    const url = apk?.browser_download_url ?? release.html_url;
    return url ? { build, url } : null;
  } catch {
    return null; // offline or rate-limited: try again next launch
  }
}

export function dismissUpdate(build: number) {
  localStorage.setItem(DISMISSED_KEY, String(build));
}
