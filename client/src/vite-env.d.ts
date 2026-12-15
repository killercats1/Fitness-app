/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Optional default server address baked into the Android build. */
  readonly VITE_DEFAULT_SERVER?: string;
  /** CI build number, compared with the newest GitHub release. */
  readonly VITE_APP_BUILD?: string;
  /** "owner/repo" that publishes APK releases. */
  readonly VITE_UPDATE_REPO?: string;
}
