import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

/** Let Android's Back key follow the same routes as in-app navigation. */
export default function AndroidBackNavigation() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let mounted = true;
    const listener = App.addListener("backButton", () => {
      if (!mounted) return;
      if (location.pathname === "/") {
        void App.exitApp();
      } else if (Number(window.history.state?.idx) > 0) {
        navigate(-1);
      } else {
        navigate("/");
      }
    });
    return () => { mounted = false; void listener.then(handle => handle.remove()); };
  }, [location.pathname, navigate]);

  return null;
}
