import React, { Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { useAuthStore } from "../src/store/authStore";
import { authService } from "../src/services/authService";
import { prefetchHomeRecommendations } from "../src/services/recommendationsCache";
import {
  consumeHomeShowcasePopup,
  isHomePathname,
} from "../src/utils/homeRefreshBoot";
import AppBackground from "../components/AppBackground";
import AppTopBar from "../components/app-promo/AppTopBar";
import AppInstallSheet from "../components/app-promo/AppInstallSheet";
import IosNotifyModal from "../components/app-promo/IosNotifyModal";
import NotificationToastHost from "../components/NotificationToastHost";
import HomeScreen from "../routes/(tabs)/home";
import AppErrorBoundary, {
  clearChunkReloadFlag,
  tryOneShotChunkReload,
} from "./AppErrorBoundary";
import "leaflet/dist/leaflet.css";
import "./styles.css";

if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    tryOneShotChunkReload();
  });
}

if (typeof window !== "undefined") {
  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    const msg = typeof args[0] === "string" ? args[0] : "";
    if (
      msg.includes('"shadow*" style props are deprecated') ||
      msg.includes('"textShadow*" style props are deprecated') ||
      msg.includes("props.pointerEvents is deprecated") ||
      msg.includes("useNativeDriver")
    ) {
      return;
    }
    originalWarn(...args);
  };
}
const modules = import.meta.glob<{default: React.ComponentType}>([
  "../routes/**/*.tsx",
  "!../routes/(tabs)/home.tsx",
]);
const pages = Object.entries(modules)
  .filter(([file])=>!file.includes("_layout") && !file.endsWith("/(tabs)/home.tsx") && (!file.endsWith(".tsx") || file.endsWith(".web.tsx") || !modules[file.replace(/\.tsx$/, ".web.tsx")]))
  .map(([file,load])=>{
    const routePath = file.replace("../routes", "").replace(/\/\([^/]+\)/g, "").replace(/(?:\.web)?\.tsx$/, "").replace(/\[([^/]+)\]/g, ":$1").replace(/\/index$/, "") || "/";
    return {
      path: routePath,
      load,
      Component: lazy(load)
    };
  });
if (typeof window !== "undefined") {
  const initialPath = window.location.pathname.replace(/\/+$/, "") || "/";
  if (initialPath === "/" || initialPath === "/home") {
    prefetchHomeRecommendations(useAuthStore.getState().user?.id);
  } else {
    // Start downloading the active sub-route chunk immediately before React mounts <Routes>.
    const match = pages.find(({ path }) => {
      if (path === initialPath) return true;
      const pattern = new RegExp("^" + path.replace(/:[^/]+/g, "[^/]+") + "$");
      return pattern.test(initialPath);
    });
    void match?.load();
  }
}
function App() {
 const { pathname } = useLocation();
 useEffect(()=>{if(useAuthStore.getState().accessToken) void authService.getMe().catch(()=>{});},[]);
 useEffect(()=>{
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (!isHomePathname(normalized)) {
    consumeHomeShowcasePopup();
  }
 },[pathname]);
 useEffect(()=>{
  const timer = window.setTimeout(() => clearChunkReloadFlag(), 5_000);
  return () => window.clearTimeout(timer);
 },[]);
 return (
   <>
     <AppBackground />
     <AppTopBar />
     <AppErrorBoundary resetKey={pathname}>
       <Suspense fallback={<div className="page-status page-loader" role="status"><span className="page-loader-spinner" aria-hidden="true" /><span>Loading MalikSe…</span></div>}>
         <Routes>
           <Route path="/" element={<HomeScreen />} />
           <Route path="/home" element={<HomeScreen />} />
           {pages.filter(({ path }) => path !== "/" && path !== "/home").map(({path,Component})=><Route key={path} path={path} element={<Component/>}/>)}
           <Route path="*" element={<main className="page-status"><h1>Page not found</h1><Link to="/home">Browse properties</Link></main>}/>
         </Routes>
       </Suspense>
     </AppErrorBoundary>
     <AppInstallSheet />
     <IosNotifyModal />
     <NotificationToastHost />
   </>
 );
}
createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <BrowserRouter><App/></BrowserRouter>
  </AppErrorBoundary>
);
