import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import { preloadTurnstile } from "./lib/turnstileScript";

preloadTurnstile(window.location.pathname);

// The page title and link-preview tags are in index.html, filled from config.ts at build time.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
