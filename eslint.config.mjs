import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextCoreWebVitals,
  {
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "@next/next/no-img-element": "warn"
    }
  },
  globalIgnores([".next/**", "out/**", "build/**", "public/**", ".firebase/**", "next-env.d.ts"]),
]);
