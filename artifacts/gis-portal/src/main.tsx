import { createRoot } from "react-dom/client";
import App from "./App";
import { AuthGate } from "./AuthGate";
import { withContentCache } from "./contentCache";

window.fetch = withContentCache(window.fetch.bind(window), `${import.meta.env.BASE_URL}api/`);

createRoot(document.getElementById("root")!).render(<AuthGate><App /></AuthGate>);
