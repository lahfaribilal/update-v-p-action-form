import foundryWidget from "@osdk/widget.vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [foundryWidget()],
  build: {
    rollupOptions: {
      input: ["./widget/index.html"],
    },
  },
});
