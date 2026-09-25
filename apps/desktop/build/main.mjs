// src/main.ts
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, shell } from "electron";
var here = dirname(fileURLToPath(import.meta.url));
var BOOT_TIMEOUT_MS = 12e4;
var URL_PATTERN = /http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/u;
var child;
var window;
function resolveHarnessEntry() {
  const candidates = [
    join(process.resourcesPath ?? "", "harness", "node_modules", "@xlaunch", "cli", "lib", "bin.js"),
    resolve(here, "..", "..", "cli", "lib", "bin.js")
  ];
  const found = candidates.find((path) => path.length > 0 && existsSync(path));
  if (found === void 0) {
    throw new Error(`no built harness entry found; looked in:
${candidates.join("\n")}`);
  }
  return found;
}
function startHarness() {
  const entry = resolveHarnessEntry();
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(process.execPath, [entry, "web", "--no-open"], {
      cwd: entry.includes(`${sep}node_modules${sep}`) ? entry.slice(0, entry.indexOf(`${sep}node_modules${sep}`)) : dirname(dirname(dirname(entry))),
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1"
        // No gateway address is forced here. The spread above already carries
        // XLAUNCH_GATEWAY_URL when the launcher was told to override, and
        // without one the harness uses its own settings and shipped default —
        // an address chosen by the shell would silently outrank both.
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child = proc;
    const timer = setTimeout(() => {
      reject(new Error("the harness did not publish a URL within two minutes"));
    }, BOOT_TIMEOUT_MS);
    let settled = false;
    const scan = (chunk) => {
      const text = chunk.toString("utf8");
      process.stdout.write(text);
      if (settled) return;
      const match = URL_PATTERN.exec(text);
      if (match === null) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(match[0]);
    };
    proc.stdout?.on("data", scan);
    proc.stderr?.on("data", scan);
    proc.on("exit", (code) => {
      child = void 0;
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`the harness exited with code ${String(code)} before publishing a URL`));
    });
  });
}
function createWindow(url) {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "Xlaunch",
    backgroundColor: "#f5f5f4",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    void shell.openExternal(target);
    return { action: "deny" };
  });
  void window.loadURL(url);
  window.on("closed", () => {
    window = void 0;
  });
}
function stopHarness() {
  child?.kill();
  child = void 0;
}
app.on("window-all-closed", () => {
  app.quit();
});
app.on("before-quit", stopHarness);
app.on("will-quit", stopHarness);
app.on("activate", () => {
  if (window === void 0 && BrowserWindow.getAllWindows().length === 0) app.relaunch();
});
app.whenReady().then(async () => {
  try {
    createWindow(await startHarness());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox("Xlaunch could not start", detail);
    app.quit();
  }
}, (error) => {
  dialog.showErrorBox("Xlaunch could not start", String(error));
  app.quit();
});
