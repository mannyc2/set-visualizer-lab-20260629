import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

process.env.VITE_PUBLIC_URL ??= "https://mannyc2.github.io/set-visualizer-lab-20260629/"

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react()]
})
