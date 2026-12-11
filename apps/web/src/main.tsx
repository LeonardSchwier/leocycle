import { createRoot } from "react-dom/client";
import { api } from "./api/client";
import { Root } from "./Root";
import { i18n, type Language } from "./i18n";
import { connectLive } from "./lib/socket";
import { demo } from "./lib/base";
import { report } from "./lib/store";
import "./styles.css";

void connectLive();
if (import.meta.env.PROD && !demo && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(report);
api<{ language: Language }>("/api/language")
  .then(({ language }) => i18n.set(language), report)
  .finally(() => createRoot(document.getElementById("root")!).render(<Root />));
