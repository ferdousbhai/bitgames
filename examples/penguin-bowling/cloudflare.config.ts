import { defineConfig } from "cf/config";

// The game is plain static files in public/, which `cf deploy public` uploads as they are.
// Each deploy is a new version with its own preview URL, which BitGames pins once it is reviewed.
export default defineConfig({
  worker: {
    name: "bitgames-penguin-bowling",
    compatibilityDate: "2026-10-01",
    previewUrls: true,
  },
});
