import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { shouldPlayStartup } from "@/components/startup/StartupTransition";

// Set before React paints so the desktop remains visible around the wordmark.
if (shouldPlayStartup()) document.documentElement.dataset.startup = "pending";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
