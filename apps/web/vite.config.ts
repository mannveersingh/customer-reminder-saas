import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries change rarely, so phones keep them cached when only our code changes.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 20 },
            // uqr (QR codes) stays out, so it loads only on the order success screen.
            { name: "vendor", test: /node_modules[\\/](?!uqr[\\/])/, priority: 10 },
          ],
        },
      },
    },
  },
});
