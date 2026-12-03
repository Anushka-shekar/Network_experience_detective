/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"]
      },
      colors: {
        canvas: "#0b1020",
        panel: "#11182a",
        line: "#222c40",
        muted: "#8490a6",
        accent: "#72e0c0"
      },
      boxShadow: {
        glow: "0 0 28px rgba(114, 224, 192, 0.12)"
      }
    }
  },
  plugins: []
};