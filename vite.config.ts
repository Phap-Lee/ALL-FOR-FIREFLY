import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The UI entry point is index.html at the project root, which loads src/ui/main.tsx.
export default defineConfig({
  plugins: [react()],
});
