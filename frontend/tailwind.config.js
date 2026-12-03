/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: { 50: '#EEF4FA', 100: '#DCE8F4', 200: '#C2D4E6', 300: '#A5BCD5', 400: '#7897B8', 500: '#4F6E91', 600: '#36536F', 700: '#243E57', 800: '#1C3046', 900: '#16243A' },
        accent: { 50: '#FFF0EB', 100: '#FFD9CC', 200: '#FFB9A3', 300: '#FF9576', 400: '#FF704D', 500: '#F4512C', 600: '#DF3E1C', 700: '#C93317', 800: '#A92A16', 900: '#842313' },
        cream: { 50: '#FFFDFC', 100: '#FFF8ED', 200: '#F5EBDD', 300: '#E7D9C5' },
        sky: { 100: '#EFF7FF', 200: '#DCEEFF', 300: '#BBDFFF' },
        success: { 50: '#EFF9F2', 100: '#D9F0E0', 500: '#4EAA78', 700: '#28784E' },
      },
      boxShadow: { soft: '0 12px 35px rgba(22, 36, 58, 0.08)', lift: '0 18px 48px rgba(22, 36, 58, 0.13)' },
      borderRadius: { '4xl': '2rem' },
    },
  },
  plugins: [],
};
