import { useEffect, useState } from "react";
import { checkForUpdate, dismissUpdate, type AppUpdate } from "../updates";

/** In the Android app: offers the newest APK from GitHub Releases when one is out. */
export default function UpdateBanner() {
  const [update, setUpdate] = useState<AppUpdate | null>(null);

  useEffect(() => {
    let cancelled = false;
    checkForUpdate().then((u) => {
      if (!cancelled) setUpdate(u);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;
  return (
    <div className="update-banner" role="status">
      <span>A new version of FitForge is out.</span>
      {/* External links open in the phone's browser, which downloads the APK; tap it to install. */}
      <a className="btn primary small" href={update.url}>Update</a>
      <button
        className="btn small"
        onClick={() => {
          dismissUpdate(update.build);
          setUpdate(null);
        }}
      >
        Later
      </button>
    </div>
  );
}
