import { JSDOM } from "jsdom";

// This is a simulated DOM. It has no layout/paint or browser Tab default action.
export function installShellDom(width = 1440) {
  const dom = new JSDOM("<!doctype html><html><body><div id='test-root'></div></body></html>", {
    url: "https://navigation.test/resolver", pretendToBeVisual: true,
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const expose = (key: string, value: unknown) => {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  const win = dom.window;
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "NodeFilter", "MutationObserver", "CustomEvent", "Event", "KeyboardEvent", "MouseEvent", "FocusEvent", "DocumentFragment", "HTMLSelectElement"])
    expose(key, key === "window" ? win : key === "document" ? win.document : key === "navigator" ? win.navigator : Reflect.get(win, key));
  expose("getComputedStyle", win.getComputedStyle.bind(win));
  expose("requestAnimationFrame", win.requestAnimationFrame.bind(win));
  expose("cancelAnimationFrame", win.cancelAnimationFrame.bind(win));
  expose("IS_REACT_ACT_ENVIRONMENT", true);
  expose("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const media = new Set<{ callback: EventListenerOrEventListenerObject; query: string }>();
  const matches = (query: string) => query.includes("max-width: 767px") ? win.innerWidth < 768 : false;
  Object.defineProperty(win, "matchMedia", { value: (query: string) => ({
    media: query, get matches() { return matches(query); },
    addEventListener: (_: string, callback: EventListenerOrEventListenerObject) => media.add({ callback, query }),
    removeEventListener: (_: string, callback: EventListenerOrEventListenerObject) => {
      for (const item of media) if (item.callback === callback && item.query === query) media.delete(item);
    },
  }) });
  Object.defineProperty(win, "innerWidth", { configurable: true, writable: true, value: width });
  win.HTMLElement.prototype.scrollIntoView = () => {};
  return {
    window: win, document: win.document,
    resize(nextWidth: number) {
      const old = win.innerWidth;
      Object.defineProperty(win, "innerWidth", { configurable: true, writable: true, value: nextWidth });
      if ((old < 768) !== (nextWidth < 768)) {
        for (const { callback, query } of media) {
          const event = Object.assign(new win.Event("change"), { matches: matches(query), media: query });
          if (typeof callback === "function") callback(event);
          else callback.handleEvent(event);
        }
      }
      win.dispatchEvent(new win.Event("resize"));
    },
    cleanup() {
      dom.window.close();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}
