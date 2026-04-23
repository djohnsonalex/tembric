import { createApp } from "./app.js";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 4311;

const port = Number(process.env.STUDIO_SERVER_PORT ?? DEFAULT_PORT);
const host = process.env.STUDIO_SERVER_HOST ?? DEFAULT_HOST;

const app = createApp();

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
