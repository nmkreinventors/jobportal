/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e40af',
          900: '#1e3a8a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.06)',
        'card-hover': '0 8px 24px 0 rgba(37,99,235,0.12), 0 2px 8px 0 rgba(0,0,0,0.08)',
        'nav': '0 1px 0 0 rgba(0,0,0,0.06)',
        'glow-brand': '0 0 0 3px rgba(37,99,235,0.15)',
      },
      backgroundImage: {
        'gradient-brand': 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
        'gradient-page': 'linear-gradient(160deg, #f8faff 0%, #eef2ff 50%, #f0f9ff 100%)',
        'gradient-sidebar': 'linear-gradient(180deg, #ffffff 0%, #f8faff 100%)',
        'gradient-card': 'linear-gradient(135deg, #ffffff 0%, #f8faff 100%)',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        slideIn: { from: { opacity: '0', transform: 'translateX(-12px)' }, to: { opacity: '1', transform: 'translateX(0)' } },
        shimmer: { from: { backgroundPosition: '-200% 0' }, to: { backgroundPosition: '200% 0' } },
        pulse2: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.7' } },
      },
      animation: {
        'fade-in': 'fadeIn 0.25s ease-out both',
        'slide-in': 'slideIn 0.2s ease-out both',
        'shimmer': 'shimmer 2s linear infinite',
      },
    },
  },
  plugins: [],
};
