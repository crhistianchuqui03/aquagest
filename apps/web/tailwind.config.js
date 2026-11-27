/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Paleta de alto contraste (WCAG AA sobre blanco).
        agua: { 50: '#eef7fb', 600: '#0369a1', 700: '#075985', 900: '#0c2d48' },
      },
      fontSize: {
        // Base grande para accesibilidad.
        base: ['1.125rem', '1.75rem'],
      },
    },
  },
  plugins: [],
};
