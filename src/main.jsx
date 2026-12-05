import { createRoot } from "react-dom/client";

import "./index.scss";
import AppRouter, { normalizeLegacyProfileURL } from "./AppRouter.jsx";

import "./quiz/TrainingExperience.scss";

normalizeLegacyProfileURL();

  createRoot(
  document.getElementById("root-render")
).render(

  <AppRouter />

);








































