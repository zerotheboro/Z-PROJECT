import { createServer } from "node:http";
import { createServer as tcpServer } from "node:net";
import { once } from "node:events";
import { afterEach, expect, it } from "vitest";
import { createFrontendLoopbackAlias } from "../scripts/dev-loopback.mjs";
const cleanups = [];
afterEach(async () => { for (const close of cleanups.splice(0).reverse()) await close(); });
it("serves one identical frontend through IPv4 and IPv6, including large responses", async () => {
  const content = "same-edulience-frontend".repeat(50000);
  const server = createServer((_req, res) => res.end(content)); server.listen(0, "127.0.0.1"); await once(server, "listening");
  cleanups.push(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const port = server.address().port, alias = await createFrontendLoopbackAlias(port); cleanups.push(() => alias.close());
  expect((await fetch(`http://[::1]:${port}`)).status).toBe(503);
  alias.activate();
  for (const host of ["127.0.0.1", "[::1]"]) expect(await (await fetch(`http://${host}:${port}`)).text()).toBe(content);
});
it("refuses an occupied IPv6 address without taking over or killing its current server", async () => {
  const server = tcpServer(socket => socket.end()); server.listen({ port: 0, host: "::1", ipv6Only: true }); await once(server, "listening");
  cleanups.push(() => new Promise(resolve => server.close(resolve)));
  await expect(createFrontendLoopbackAlias(server.address().port)).rejects.toThrow("Another frontend may own it");
  expect(server.listening).toBe(true);
});
