import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const backend = fileURLToPath(new URL("../BE/", import.meta.url));
const backendOnly = process.argv[2] === "--backend-only";
const webOrigin = "http://localhost:5173";
const apiOrigin = "http://localhost:8787";
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const children = new Set();
let stopping = false;

function run(executable, cwd, args, env = process.env, stdin = "inherit") {
  const child = spawn(executable, args, {
    cwd, env, stdio: [stdin, "inherit", "inherit"], detached: process.platform !== "win32",
  });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, signal) => {
      children.delete(child);
      resolve(code ?? (signal ? 1 : 0));
    });
  });
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid) continue;
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      try { process.kill(-child.pid, "SIGTERM"); }
      catch (error) { if (error.code !== "ESRCH") throw error; }
    }
  }
}

process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));

try {
  const applied = await run(process.execPath, backend, [wrangler, "d1", "migrations", "apply", "DB", "--local"],
    { ...process.env, CI: "true" }, "ignore");
  if (applied) stop(applied);
  if (!stopping) {
    const services = [run(process.execPath, backend, [
      wrangler, "dev", "--ip", "localhost", "--port", "8787", "--var", `PAGE_ORIGIN:${webOrigin}`,
    ])];
    if (!backendOnly) services.push(run("bun", root, ["FE/serve.mjs"],
      { ...process.env, PUBLIC_JLPT_API_URL: apiOrigin }));
    stop(await Promise.race(services));
    await Promise.allSettled(services);
  }
} catch (error) {
  console.error(error.message);
  stop(1);
}
