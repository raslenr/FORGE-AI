import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import LandingPage from "./LandingPage";
import { AuthPage, ProtectedApp } from "./Auth";

const path = window.location.pathname.replace(/\/$/, "") || "/";
const page =
  path === "/" || path === "/home" ? <LandingPage /> :
  path === "/app" ? <ProtectedApp /> :
  <AuthPage />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>{page}</StrictMode>
);
import "./premium-theme.css";

