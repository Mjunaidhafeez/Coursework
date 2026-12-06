import { cpSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const portalRoot = resolve(__dirname, "dist");
const publishTargets = [
  resolve(__dirname, "../website/dist/portal"),
  resolve(__dirname, "../website/public/portal"),
];

function publishPortalFiles() {
  return {
    name: "publish-portal-files",
    closeBundle() {
      for (const target of publishTargets) {
        rmSync(target, { recursive: true, force: true });
        mkdirSync(target, { recursive: true });
        for (const folder of ["assets", "login"]) {
          cpSync(resolve(portalRoot, folder), resolve(target, folder), { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), publishPortalFiles()],
  base: "/site-static/portal/",
});
