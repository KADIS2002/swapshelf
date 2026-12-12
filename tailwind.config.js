/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: '#F8F6F0',
        forest: '#09251B',
        'forest-dark': '#102D22',
        primary: '#244B3B',
        sage: '#E7E8DF',
        gold: '#D9B45B',
        white: '#FFFFFF',
        charcoal: '#242820',
        orange: '#D9B45B',
        'ink-muted': '#898B84',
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
        soft: '0 8px 28px -10px rgba(9, 37, 27, 0.14)',
        card: '0 18px 45px -20px rgba(9, 37, 27, 0.26)',
        editorial: '0 24px 70px -35px rgba(9, 37, 27, 0.4)',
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
