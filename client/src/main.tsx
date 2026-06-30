import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "./shared/styles/tokens.css";
import "./shared/ui/ui.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
