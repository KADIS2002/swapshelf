/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Warm brown palette. Values live in :root in src/index.css so the
        // whole site can be re-themed from one place.
        cream: 'rgb(var(--page) / <alpha-value>)',
        page: 'rgb(var(--page) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        forest: 'rgb(var(--primary) / <alpha-value>)',
        'forest-dark': 'rgb(var(--primary-hover) / <alpha-value>)',
        primary: 'rgb(var(--primary) / <alpha-value>)',
        'primary-hover': 'rgb(var(--primary-hover) / <alpha-value>)',
        sage: 'rgb(var(--tint) / <alpha-value>)',
        gold: 'rgb(var(--gold) / <alpha-value>)',
        white: 'rgb(var(--surface) / <alpha-value>)',
        charcoal: 'rgb(var(--text) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        orange: 'rgb(var(--accent) / <alpha-value>)',
        'ink-muted': 'rgb(var(--text-secondary) / <alpha-value>)',
        line: 'rgb(var(--border) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        serif: ['Playfair Display', 'serif'],
      },
      borderRadius: {
        xl: '1rem',
        '2xl': '1.5rem',
        '3xl': '2rem',
      },
      boxShadow: {
        soft: '0 8px 28px -10px rgb(var(--primary-hover) / 0.14)',
        card: '0 18px 45px -20px rgb(var(--primary-hover) / 0.26)',
        editorial: '0 24px 70px -35px rgb(var(--primary-hover) / 0.4)',
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out',
        'slide-up': 'slideUp 0.6s ease-out',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp: { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
    },
  },
  plugins: [],
}
