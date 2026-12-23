/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        primary: {
          DEFAULT: "rgb(var(--mv-primary-rgb) / <alpha-value>)",
          hover: "rgb(var(--mv-primary-hover-rgb) / <alpha-value>)",
          soft: "var(--mv-primary-soft)",
          accent: "var(--mv-accent)",
        },
        secondary: "rgb(var(--mv-secondary-rgb) / <alpha-value>)",
        canvas: "var(--mv-bg)",
        surface: "var(--mv-card)",
        ink: "var(--mv-text)",
        muted: "var(--mv-text-muted)",
        line: "var(--mv-border)",
        risk: {
          low: "#16A34A",
          medium: "#F59E0B",
          high: "#DC2626",
        },
      },
    },
  },
  plugins: [],
};
