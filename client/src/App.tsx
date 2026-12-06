import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { ThemeProvider } from "@/components/theme-provider";
import Home from "@/pages/home";
import NotFound from "@/pages/not-found";
import { STATS_HOST } from "@shared/ghstats";

const Infra = lazy(() => import("@/pages/infra"));
const GhStats = lazy(() => import("@/pages/ghstats"));

function Loading() {
  return (
    <div role="status" className="min-h-screen flex items-center justify-center">
      <p>Loading…</p>
    </div>
  );
}

function Router() {
  // stats.tunaos.org is the same Worker: every path is the org stats page.
  if (typeof window !== "undefined" && window.location.hostname === STATS_HOST) {
    return (
      <Suspense fallback={<Loading />}>
        <GhStats />
      </Suspense>
    );
  }
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/infra">
        <Suspense fallback={<Loading />}>
          <Infra />
        </Suspense>
      </Route>
      <Route path="/ghstats">
        <Suspense fallback={<Loading />}>
          <GhStats />
        </Suspense>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="portfolio-theme">
      <Router />
    </ThemeProvider>
  );
}

export default App;
