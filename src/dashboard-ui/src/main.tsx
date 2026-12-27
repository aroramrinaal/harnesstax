import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts.css";
import "./styles.css";
import { App } from "./App";
import type { DashboardPayload } from "./types";

const raw = document.getElementById("harnesstax-data")?.textContent ?? "{}";
const payload = JSON.parse(raw) as DashboardPayload;

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App data={payload} />
    </StrictMode>,
  );
}
