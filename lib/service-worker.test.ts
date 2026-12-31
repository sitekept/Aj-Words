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
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const opened: string[] = [];
  const windows: Array<{ url: string; focus: () => Promise<unknown> }> = [];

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
    clients: {
      claim: async () => undefined,
      matchAll: async () => windows,
      openWindow: async (url: string) => void opened.push(url)
    },
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) =>
        void shown.push({ title, options })
    },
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
  const settle = async (type: string, event: object) => {
    const pending: Array<Promise<unknown>> = [];
    handlers.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => pending.push(promise)
    });
    await Promise.all(pending);
  };
  return {
    asked,
    timers,
    shown,
    opened,
    windows,
    push: (text: string | null) =>
      settle("push", { data: text === null ? null : { json: () => JSON.parse(text) } }),
    click: async (url?: string) => {
      let closed = false;
      await settle("notificationclick", {
        notification: { close: () => (closed = true), data: url ? { url } : undefined }
      });
      return closed;
    },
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

for (const path of ["/tableau", "/tableau?demo=1", "/__/auth/handler?x=1"]) {
  test(`${path} is left to the network, never replaced by the home page`, async () => {
    const worker = startWorker(online("runtime"));
    await worker.install();
    assert.equal((await worker.open(path)).answer, undefined);
  });
}

test("a page whose name only starts like the private one is an ordinary page", async () => {
  const worker = startWorker(online("runtime"));
  await worker.install();
  assert.notEqual((await worker.open("/tableaux")).answer, undefined);
});

test("a reminder is shown with its text and opens the page it names", async () => {
  const worker = startWorker(online("runtime"));
  await worker.push(
    JSON.stringify({
      from: "809243181507",
      fcmMessageId: "1",
      notification: { title: "Mila", body: "3 cartes à reprendre" },
      fcmOptions: { link: `${ORIGIN}/?daily=1` }
    })
  );
  assert.equal(worker.shown[0].title, "Mila");
  assert.equal(worker.shown[0].options.body, "3 cartes à reprendre");
  assert.deepEqual({ ...(worker.shown[0].options.data as object) }, { url: `${ORIGIN}/?daily=1` });
});

test("a data-only message is shown too, and never opens another site", async () => {
  const worker = startWorker(online("runtime"));
  await worker.push(JSON.stringify({ data: { title: "T", body: "B", link: "https://evil.test/" } }));
  assert.equal(worker.shown[0].title, "T");
  assert.equal(worker.shown[0].options.body, "B");
  assert.deepEqual({ ...(worker.shown[0].options.data as object) }, { url: `${ORIGIN}/` });
});

for (const text of [null, "not json", "null"]) {
  test(`an unreadable push (${text}) still shows something`, async () => {
    const worker = startWorker(online("runtime"));
    await worker.push(text);
    assert.equal(worker.shown.length, 1);
    assert.equal(worker.shown[0].title, "Mila");
  });
}

test("a click brings Mila forward as it is, else opens it", async () => {
  const worker = startWorker(online("runtime"));
  assert.equal(await worker.click(`${ORIGIN}/`), true);
  assert.deepEqual(worker.opened, [`${ORIGIN}/`]);

  let focused = 0;
  worker.windows.push(
    { url: `${ORIGIN}/tableau`, focus: async () => assert.fail("not a student's page") },
    { url: `${ORIGIN}/?list=x`, focus: async () => (focused += 1) }
  );
  await worker.click(`${ORIGIN}/`);
  assert.equal(focused, 1);
  assert.equal(worker.opened.length, 1);
});
