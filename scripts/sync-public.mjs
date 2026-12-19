import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const serverApp = path.join(root, ".next", "server", "app");
const nextStatic = path.join(root, ".next", "static");
const publicDir = path.join(root, "public");
const publicNextStatic = path.join(publicDir, "_next", "static");

function copyHtmlAndRsc(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === "api" && src === serverApp) continue;
    if (entry.name.startsWith("_global-error")) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyHtmlAndRsc(srcPath, destPath);
    } else if (entry.name.endsWith(".html") || entry.name.endsWith(".rsc")) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function pruneForbidden(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(publicDir, full).replace(/\\/g, "/");
    if (rel.startsWith("_next/static")) continue;
    if (entry.isDirectory()) {
      if (rel === "api" || entry.name.startsWith("_global-error")) {
        fs.rmSync(full, { recursive: true, force: true });
      } else {
        pruneForbidden(full);
        if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
      }
    } else if (
      entry.name.endsWith(".map") ||
      entry.name.endsWith(".nft.json") ||
      entry.name.endsWith(".meta") ||
      entry.name === "route.js" ||
      entry.name === "page.js" ||
      entry.name.endsWith("_client-reference-manifest.js") ||
      [
        "app-paths-manifest.json",
        "build-manifest.json",
        "next-font-manifest.json",
        "react-loadable-manifest.json",
        "server-reference-manifest.json",
      ].includes(entry.name)
    ) {
      fs.rmSync(full, { force: true });
    }
  }
}

if (process.argv.includes("--prebuild")) {
  fs.rmSync(path.join(publicDir, "_next"), { recursive: true, force: true });
  console.log("OK sync-public --prebuild: public/_next nettoyé avant next build.");
  process.exit(0);
}

fs.rmSync(publicNextStatic, { recursive: true, force: true });
copyHtmlAndRsc(serverApp, publicDir);
copyDir(nextStatic, publicNextStatic);
pruneForbidden(publicDir);
console.log("OK sync-public: public/ mis à jour sans artefacts serveur.");
