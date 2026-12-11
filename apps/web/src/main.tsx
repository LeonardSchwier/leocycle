import { createRoot } from "react-dom/client";
import { App } from "./App";
import { connectLive } from "./lib/socket";
import { report } from "./lib/store";
import "./styles.css";

void connectLive();
if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(report);
createRoot(document.getElementById("root")!).render(<App />);
