import { defineConfig, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The sign-in code is in the callback URL. Do not send that URL as a Referer.
const callbackReferrerPolicy: Connect.NextHandleFunction = (_request, response, next) => {
  response.setHeader("Referrer-Policy", "no-referrer");
  next();
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "auth-callback-referrer-policy",
      configureServer(server) {
        server.middlewares.use("/auth/callback", callbackReferrerPolicy);
      },
      configurePreviewServer(server) {
        server.middlewares.use("/auth/callback", callbackReferrerPolicy);
      },
    },
  ],
  server: {
    host: "0.0.0.0",
    allowedHosts: [
      "collabgarden-frontend-production.up.railway.app",
    ],
    watch: {
      usePolling: true,
    },
  },
});
