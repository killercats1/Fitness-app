import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles.css";
import { isNativeApp } from "./api";

if (isNativeApp) {
  document.documentElement.classList.add("native-app");
  // Android back button: go back in the app's history, or leave the app from the first screen.
  void import("@capacitor/app").then(({ App: CapApp }) =>
    CapApp.addListener("backButton", ({ canGoBack }) => (canGoBack ? window.history.back() : CapApp.exitApp())),
  ).catch(() => undefined);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
