import { useTranslation } from "react-i18next";
import { PageExperience } from "@/components/page-experience";
import { RecoveryScreen } from "@/components/recovery-screen";
import { loadDesignFonts } from "@/lib/fonts";

import "@/i18n";
import "@/styles/workspace.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { routes } from "@/generated-routes";

/** Localize the fallback route reactively when the locale changes. */
function NotFound() {
  const { t } = useTranslation();
  return (
    <>
      <PageExperience />
      <RecoveryScreen>
        <h1>{t("common.notFound.404PageNotFound")}</h1>
        <a href="/workflows">{t("common.notFound.backToWorkflows")}</a>
      </RecoveryScreen>
    </>
  );
}

loadDesignFonts();

const router = createBrowserRouter([
  ...routes,
  {
    path: "*",
    element: <NotFound />,
  },
]);

import { ErrorBoundary } from "@/components/ErrorBoundary";

const client = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 1500, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});

createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </ThemeProvider>,
);
