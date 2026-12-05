// One frontend, on both localhost loopbacks. A TCP alias forwards HTTP/HMR to
// the same Vite instance; it never binds a LAN address or starts another app.
import { createServer, createConnection } from "node:net";
import { once } from "node:events";

export async function createFrontendLoopbackAlias(port) {
  let active = false;
  const sockets = new Set();
  const server = createServer(socket => {
    sockets.add(socket); socket.once("close", () => sockets.delete(socket));
    if (!active) { socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 18\r\n\r\nFrontend starting."); return; }
    const target = createConnection({ host: "127.0.0.1", port });
    sockets.add(target); target.once("close", () => sockets.delete(target));
    socket.on("error", () => target.destroy()); target.on("error", () => socket.destroy());
    socket.once("close", () => target.destroy());
    socket.pipe(target).pipe(socket);
  });
  server.listen({ host: "::1", port, ipv6Only: true, exclusive: true });
  try { await once(server, "listening"); }
  catch (error) { throw new Error(`Cannot reserve localhost IPv6 port ${port} (${error.code}). Another frontend may own it; no process was killed.`, { cause: error }); }
  return {
    activate() { active = true; },
    async close() { active = false; for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); }
  };
}
