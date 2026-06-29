import { RegistryProvider } from "@effect-atom/atom-react/RegistryContext"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import "./styles.css"

const root = document.getElementById("root")

if (root === null) {
  throw new Error("Root element not found")
}

createRoot(root).render(
  <StrictMode>
    <RegistryProvider>
      <App />
    </RegistryProvider>
  </StrictMode>
)
