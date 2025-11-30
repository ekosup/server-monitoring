/** @type {import('tailwindcss').Config} */
module.exports = {
 content: ["./src/**/*.{html,js}", "./dist/**/*.html", "./index.html"],
 theme: {
  extend: {
   fontFamily: {
    mono: ["JetBrains Mono", "Fira Code", "SF Mono", "Consolas", "monospace"],
    sans: [
     "Inter",
     "SF Pro Display",
     "-apple-system",
     "BlinkMacSystemFont",
     "sans-serif",
    ],
   },
   colors: {
    "kuma-green": "#22c55e",
    "kuma-red": "#ef4444",
    "kuma-yellow": "#eab308",
    "kuma-gray": "#6b7280",
    "kuma-dark": "#18181b",
    "kuma-darker": "#09090b",
    "kuma-card": "#27272a",
   },
   borderRadius: {
    sm: "0.25rem",
    DEFAULT: "0.375rem",
    md: "0.5rem",
    lg: "0.5rem",
    xl: "0.625rem",
    "2xl": "0.75rem",
   },
  },
 },
 plugins: [],
};
