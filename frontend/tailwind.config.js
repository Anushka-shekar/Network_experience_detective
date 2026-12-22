/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"]
      },
      colors: {
        canvas: "var(--bg-canvas)",
        panel: "var(--bg-panel)",
        elevated: "var(--bg-elevated)",
        line: "var(--border-line)",
        muted: "var(--text-muted)",
        ink: "var(--text-primary)",
        subtle: "var(--text-secondary)",
        accent: "var(--accent)"
      },
      boxShadow: {
        glow: "0 0 24px var(--accent-glow)"
      }
    }
  },
  plugins: []
};
