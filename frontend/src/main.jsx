import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import ClientPortfolio from "./components/ClientPortfolio.jsx";
import "./styles.css";

// Public client portfolio lives at /p/<link-name>; everything else is the owner dashboard.
const match = window.location.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {match ? <ClientPortfolio slug={match[1]} /> : <App />}
  </React.StrictMode>
);
