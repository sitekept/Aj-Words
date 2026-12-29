// The service worker (public/sw.js) run in a sandbox: what an installed app
// gets when the network misbehaves. A page kept without the files it needs
// left the app stuck on its loading screen until it was reinstalled.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://mila.test";

const page = (...files: string[]) =>
  `<html><script src="/_next/static/chunks/${files.join('.js"></script><script src="/_next/static/chunks/')}.js"></script>` +
  `<script>self.__next_f.push([1,"[\\"/_next/static/chunks/${files[0]}.js\\"]"])</script></html>`;

type Reply = () => Response | Promise<Response>;
type Handler = (event: unknown) => void;

const pathOf = (request: unknown) =>
  new URL(typeof request === "string" ? request : (request as { url: string }).url, ORIGIN);

const startWorker = (network: Map<string, Reply>) => {
  const handlers = new Map<string, Handler>();
  const stores = new Map<string, Map<string, Response>>();
  const asked: string[] = [];
  const timers: Array<() => void> = [];

  const fetch = async (request: unknown) => {
    const { pathname } = pathOf(request);
    asked.push(pathname);
    const reply = network.get(pathname);
    return reply ? reply() : new Response("icon", { status: 200 });
  };
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    const key = (request: unknown) => pathOf(request).pathname + pathOf(request).search;
    const cache = {
      match: async (request: unknown) => store.get(key(request))?.clone(),
      put: async (request: unknown, response: Response) => void store.set(key(request), response),
      addAll: async (requests: unknown[]) => {
        const responses = await Promise.all(requests.map(fetch));
        if (responses.some((response) => !response.ok)) throw new TypeError("addAll failed");
        requests.forEach((request, index) => store.set(key(request), responses[index]));
      }
    };
    return cache;
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: unknown) => {
      for (const name of stores.keys()) {
        const found = await (await open(name)).match(request);
        if (found) return found;
      }
      return undefined;
    }
  };
  const self = {
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
    location: { origin: ORIGIN }
  };
  vm.runInNewContext(SOURCE, {
    self, caches, fetch, URL, Response, Promise, Set, console,
    setTimeout: (callback: () => void) => timers.push(callback),
    clearTimeout: () => undefined
  });

  const dispatch = async (type: string, request?: object) => {
    const pending: Array<Promise<unknown>> = [];
    let answer: Promise<Response> | undefined;
    handlers.get(type)?.({
      request,
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
      respondWith: (promise: Promise<Response>) => (answer = Promise.resolve(promise))
    });
    return { answer, settled: () => Promise.all(pending) };
  };
  return {
    asked,
    timers,
    install: async () => (await dispatch("install")).settled(),
    open: (path = "/") =>
      dispatch("fetch", { method: "GET", mode: "navigate", url: ORIGIN + path }),
    file: (name: string) =>
      dispatch("fetch", { method: "GET", mode: "no-cors", url: `${ORIGIN}/_next/static/chunks/${name}.js` }),
    cached: async (path: string) => (await caches.match(path))?.text()
  };
};

const online = (...files: string[]) =>
  new Map<string, Reply>([
    ["/", () => new Response(page(...files))],
    ...files.map(
      (file) => [`/_next/static/chunks/${file}.js`, () => new Response(`code ${file}`)] as const
    )
  ]);
const down: Reply = () => Promise.reject(new TypeError("Load failed"));

test("installing keeps the page together with every file it loads", async () => {
  const worker = startWorker(online("runtime", "app"));
  await worker.install();
  assert.equal(await worker.cached("/_next/static/chunks/runtime.js"), "code runtime");
  assert.equal(await worker.cached("/_next/static/chunks/app.js"), "code app");
});

test("offline after a single visit, the page and its files all come from the phone", async () => {
  const network = online("runtime", "app");
  const worker = startWorker(network);
  await worker.install();
  for (const path of network.keys()) network.set(path, down);
  assert.equal(await (await (await worker.open("/?list=x")).answer)?.text(), page("runtime", "app"));
  assert.equal(await (await (await worker.file("runtime")).answer)?.text(), "code runtime");
});

for (const status of [403, 429, 500, 503]) {
  test(`a ${status} from the server does not replace the installed app`, async () => {
    const network = online("runtime");
    const worker = startWorker(network);
    await worker.install();
    network.set("/", () => new Response("server error", { status }));
    assert.equal(await (await (await worker.open()).answer)?.text(), page("runtime"));
  });
}

test("a real 404 is still shown, and never kept", async () => {
  const network = online("runtime");
  const worker = startWorker(network);
  await worker.install();
  network.set("/nowhere", () => new Response("not found", { status: 404 }));
  const { answer, settled } = await worker.open("/nowhere");
  assert.equal((await answer)?.status, 404);
  await settled();
  assert.equal(await worker.cached("/"), page("runtime"));
});

test("a server that never answers gives way to the installed app", async () => {
  const network = online("runtime");
  const worker = startWorker(network);
  await worker.install();
  network.set("/", () => new Promise<Response>(() => undefined));
  const { answer } = await worker.open();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(worker.timers.length, 1);
  worker.timers[0]();
  assert.equal(await (await answer)?.text(), page("runtime"));
});

test("a new version replaces the kept page only once all its files are kept", async () => {
  const network = online("old");
  const worker = startWorker(network);
  await worker.install();

  network.set("/", () => new Response(page("new")));
  network.set("/_next/static/chunks/new.js", down);
  const failed = await worker.open();
  assert.equal(await (await failed.answer)?.text(), page("new"));
  await failed.settled();
  assert.equal(await worker.cached("/"), page("old"));

  network.set("/_next/static/chunks/new.js", () => new Response("code new"));
  await (await worker.open()).settled();
  assert.equal(await worker.cached("/"), page("new"));
  assert.equal(await worker.cached("/_next/static/chunks/new.js"), "code new");
});

test("without anything kept, the server's answer is shown as it is", async () => {
  const worker = startWorker(new Map([["/", () => new Response("down", { status: 503 })]]));
  assert.equal((await (await worker.open()).answer)?.status, 503);
});
