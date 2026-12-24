import { FlatCompat } from "@eslint/eslintrc";
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "dist/**",
      ".open-next/**",
      "next-env.d.ts",
      // Ported walkthrough page, kept identical to its source.
      "public/latchkey/**",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
];

export default config;
