/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        adp: {
          red: "#C8102E",
          darkred: "#9E0C24",
          gray: "#F4F4F4",
        },
      },
    },
  },
  plugins: [],
};
