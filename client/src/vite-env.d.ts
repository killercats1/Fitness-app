/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** "1" runs the phone version (in-app backend, data on the device) in a browser. */
  readonly VITE_LOCAL_MODE?: string;
  /** CI build number, compared with the newest GitHub release. */
  readonly VITE_APP_BUILD?: string;
  /** "owner/repo" that publishes APK releases. */
  readonly VITE_UPDATE_REPO?: string;
}
