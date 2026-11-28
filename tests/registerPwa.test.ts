// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { registerPwa } from "../src/registerPwa";

describe("PWA registration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registers the app shell and reports connection and readiness status", async () => {
    document.head.innerHTML = '<script type="module" src="/assets/app-abc.js"></script><link rel="stylesheet" href="/assets/app-def.css">';
    const registration = new EventTarget() as ServiceWorkerRegistration;
    Object.defineProperties(registration, {
      waiting: { value: null, configurable: true },
      installing: { value: null, configurable: true },
    });
    const register = vi.fn().mockResolvedValue(registration);
    const serviceWorker = Object.assign(new EventTarget(), {
      controller: null,
      register,
    }) as unknown as ServiceWorkerContainer;
    const testNavigator = Object.create(navigator);
    Object.defineProperties(testNavigator, {
      onLine: { value: true },
      serviceWorker: { value: serviceWorker },
    });
    vi.stubGlobal("navigator", testNavigator);
    const statuses: { online: boolean; update: string }[] = [];

    registerPwa((status) => statuses.push(status));

    const workerUrl = new URL(register.mock.calls[0][0], window.location.href);
    expect(workerUrl.pathname).toBe("/sw.js");
    expect(workerUrl.searchParams.get("build")).toBe("/assets/app-abc.js|/assets/app-def.css");
    expect(statuses[0]).toMatchObject({ online: true, update: "checking" });
    await vi.waitFor(() => expect(statuses.at(-1)).toMatchObject({ update: "ready" }));

    window.dispatchEvent(new Event("offline"));

    expect(statuses.at(-1)).toMatchObject({ online: false, update: "ready" });
  });

  it("activates a waiting worker only when an update is available", async () => {
    const waitingWorker = { postMessage: vi.fn() } as unknown as ServiceWorker;
    const registration = new EventTarget() as ServiceWorkerRegistration;
    Object.defineProperties(registration, {
      waiting: { value: waitingWorker, configurable: true },
      installing: { value: null, configurable: true },
    });
    const serviceWorker = Object.assign(new EventTarget(), {
      controller: {} as ServiceWorker,
      register: vi.fn().mockResolvedValue(registration),
    }) as unknown as ServiceWorkerContainer;
    const testNavigator = Object.create(navigator);
    Object.defineProperties(testNavigator, {
      onLine: { value: true },
      serviceWorker: { value: serviceWorker },
    });
    vi.stubGlobal("navigator", testNavigator);
    const statuses: { online: boolean; update: string }[] = [];

    const controller = registerPwa((status) => statuses.push(status));
    await vi.waitFor(() => expect(statuses.at(-1)).toMatchObject({ update: "available" }));
    controller.activateUpdate();

    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });
});
