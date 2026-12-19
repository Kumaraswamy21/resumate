import type { Config } from "tailwindcss";
import defaultTheme from "tailwindcss/defaultTheme";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#211c30",
        muted: "#625c70",
        line: "#e6e0eb",
        canvas: "#faf9fc",
        mist: "#f2edfb",
        action: "#5634b9",
        "action-hover": "#442691",
        danger: "#b4233d",
        success: "#16A34A",
      },
      fontFamily: {
        sans: ["var(--font-geist)", ...defaultTheme.fontFamily.sans],
      },
    },
  },
  plugins: [],
};
export default config;
