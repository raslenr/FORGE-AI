import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import LandingPage from "./LandingPage";
import { AuthPage, ProtectedApp } from "./Auth";

const path = window.location.pathname.replace(/\/$/, "") || "/";
const page = path === "/" ? <LandingPage /> : path === "/auth" ? <AuthPage /> : path === "/app" ? <ProtectedApp /> : <LandingPage />;
createRoot(document.getElementById("root")!).render(<StrictMode>{page}</StrictMode>);
