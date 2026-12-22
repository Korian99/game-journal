import js from "@eslint/js";
import ts from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
// Which folder can use which. Without these limits, a change in one screen can
// break something that looks unrelated to it.
const functions = {
  group: ["**/supabase/functions/**"],
  message:
    "The app doesn't import from the Edge Functions. Write it in src, and copy it with scripts/sync-worker-domain.mjs.",
};
const features = {
  group: ["@/features/**", "@/app/**", "**/../features/**", "**/../app/**"],
  message:
    "Shared code can't depend on a feature or a page. Move the shared part here, or this file to the feature.",
};
const pages = {
  group: ["@/app/**", "**/../app/**"],
  message: "A feature can't depend on a page or an API route.",
};
const limit = (...patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
});

export default ts.config(
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}", "supabase/functions/**/*.ts"],
    extends: [js.configs.recommended, ...ts.configs.recommended],
    plugins: { "react-hooks": reactHooks },
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  { files: ["src/**/*.{ts,tsx}"], rules: limit(functions) },
  { files: ["src/features/**/*.{ts,tsx}"], rules: limit(functions, pages) },
  {
    files: ["src/{components,hooks,lib}/**/*.{ts,tsx}"],
    rules: limit(functions, features),
  },
);
