export interface PwaStatus {
  online: boolean;
  update: "checking" | "ready" | "available" | "unavailable";
}

export interface PwaController {
  activateUpdate(): void;
}

export function registerPwa(onStatus: (status: PwaStatus) => void): PwaController {
  const status: PwaStatus = {
    online: typeof navigator === "undefined" || navigator.onLine,
    update: "checking",
  };
  let waitingWorker: ServiceWorker | null = null;
  let reloadAfterUpdate = false;
  const publish = () => onStatus({ ...status });

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("online", () => {
      status.online = true;
      publish();
    });
    window.addEventListener("offline", () => {
      status.online = false;
      publish();
    });
  }

  const controller: PwaController = {
    activateUpdate() {
      if (!waitingWorker) return;
      reloadAfterUpdate = true;
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    },
  };

  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    status.update = "unavailable";
    publish();
    return controller;
  }

  const serviceWorker = navigator.serviceWorker;
  serviceWorker.addEventListener("controllerchange", () => {
    if (reloadAfterUpdate && typeof window !== "undefined") window.location.reload();
  });

  const buildAssets = typeof document === "undefined" ? "" : [
    ...Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'), (script) => new URL(script.src, window.location.href).pathname),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'), (link) => new URL(link.href, window.location.href).pathname),
  ].join("|");
  const workerUrl = new URL("/sw.js", window.location.origin);
  if (buildAssets) workerUrl.searchParams.set("build", buildAssets);

  void serviceWorker.register(workerUrl.toString()).then((registration) => {
    status.update = "ready";
    publish();

    const checkWaitingWorker = () => {
      if (!registration.waiting || !serviceWorker.controller) return;
      waitingWorker = registration.waiting;
      status.update = "available";
      publish();
    };

    checkWaitingWorker();
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      installing?.addEventListener("statechange", () => {
        if (installing.state !== "installed" || !serviceWorker.controller) return;
        waitingWorker = registration.waiting ?? installing;
        status.update = "available";
        publish();
      });
    });
  }).catch(() => {
    status.update = "unavailable";
    publish();
  });

  publish();
  return controller;
}
