import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { APP_NAME } from "./config";
import { supabaseConfigured } from "./lib/supabase";
import "./index.css";

document.title = APP_NAME;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {supabaseConfigured ? (
      <BrowserRouter>
        <App />
      </BrowserRouter>
    ) : (
      <p className="p-6 text-lg">
        Setup needed: put your Supabase URL and anon key in apps/web/.env.local (see .env.example), then restart
        npm run dev:web.
      </p>
    )}
  </StrictMode>,
);
