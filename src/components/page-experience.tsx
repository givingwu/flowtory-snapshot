import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";

/** Track the rendered page name, including asynchronously loaded entities and locale changes. */
export function PageExperience() {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    const navigated = previous.current !== pathname;
    previous.current = pathname;
    let focused = false;
    let frame = 0;
    const update = () => {
      const heading = document.querySelector("main h1");
      const copy = heading?.cloneNode(true) as HTMLElement | undefined;
      copy?.querySelectorAll("[class~='group/workspace-pill']").forEach((node) => {
        node.remove();
      });
      const name = copy?.textContent?.trim().replace(/\s+/g, " ");
      document.title = name ? `${name} · Flowtory` : "Flowtory";
      if (navigated && heading && !focused) {
        focused = true;
        const main = document.querySelector<HTMLElement>("main");
        main?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    };
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", t("common.web.description"));
    update();
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(document.getElementById("root")!, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [pathname, i18n.language, t]);
  return (
    <a
      href="#workspace-main"
      tabIndex={0}
      className="sr-only fixed left-3 top-3 z-[100] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed"
    >
      {t("common.web.skipToContent")}
    </a>
  );
}
