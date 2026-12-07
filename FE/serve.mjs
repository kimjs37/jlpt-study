import { join } from "node:path";
import { createConnection } from "node:net";
import { fileURLToPath } from "node:url";
import index from "./index.html";

const preview = process.argv.includes("--preview");
const hostname = "localhost";
const port = preview ? 4173 : 5173;

// Check the full localhost address before Bun tries another loopback interface.
await new Promise((resolve, reject) => {
  const socket = createConnection({ host: hostname, port });
  socket.once("connect", () => {
    socket.destroy();
    reject(new Error(`Port ${port} is already in use.`));
  });
  socket.once("error", error => {
    if (error.code === "ECONNREFUSED") resolve();
    else reject(error);
  });
});

const directory = fileURLToPath(new URL(preview ? "../dist/" : "./public/", import.meta.url));
const files = new Bun.Glob("**/*").scanSync({ cwd: directory, onlyFiles: true });
const routes = Object.fromEntries(Array.from(files, path => [
  `/${path}`, new Response(Bun.file(join(directory, path))),
]));

if (preview) {
  routes["/"] = routes["/index.html"];
} else {
  process.env.PUBLIC_JLPT_API_URL ||= process.env.VITE_JLPT_API_URL || "http://localhost:8787";
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("PUBLIC_JLPT_API_URL") && name !== "PUBLIC_JLPT_API_URL") delete process.env[name];
  }
  routes["/"] = index;
}

const server = Bun.serve({
  hostname,
  port,
  development: preview ? false : { hmr: true },
  reusePort: false,
  routes,
  fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`FE: ${server.url}`);
