import animate from 'tailwindcss-animate';
import forms from '@tailwindcss/forms';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#FFD400',
          50: '#FFFBEA',
          100: '#FFF6C2',
          200: '#FFED8A',
          300: '#FFE24D',
          400: '#FFD400',
          500: '#F2C400',
          600: '#D9A800',
          700: '#A67F00',
          800: '#6B5200',
          900: '#332700',
        },
        ink: { DEFAULT: '#0C0C0C', soft: '#2A2A2A', muted: '#6B6B6B' },
        surface: { DEFAULT: '#F6F5F2', raised: '#FFFFFF', sunken: '#EFEDE7' },
        line: { DEFAULT: '#E7E4DC', strong: '#D4D0C6' },
        success: { DEFAULT: '#16A34A', soft: '#E8F7EE' },
        danger: { DEFAULT: '#DC2626', soft: '#FDECEC' },
        route: '#2563EB',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: { xl: '14px', '2xl': '18px', '3xl': '26px', '4xl': '34px' },
      boxShadow: {
        card: '0 1px 2px rgba(12,12,12,0.04), 0 8px 24px -12px rgba(12,12,12,0.18)',
        float: '0 6px 28px -8px rgba(12,12,12,0.28)',
        sheet: '0 -12px 40px -12px rgba(12,12,12,0.35)',
        glow: '0 10px 30px -10px rgba(255,212,0,0.65)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.6)', opacity: '0.75' },
          '100%': { transform: 'scale(2.4)', opacity: '0' },
        },
        shimmer: { '0%': { backgroundPosition: '-500px 0' }, '100%': { backgroundPosition: '500px 0' } },
        'slide-up': { from: { transform: 'translateY(18px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        'pop-in': { from: { transform: 'scale(0.94)', opacity: '0' }, to: { transform: 'scale(1)', opacity: '1' } },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(0.2,0.6,0.3,1) infinite',
        shimmer: 'shimmer 1.6s linear infinite',
        'slide-up': 'slide-up 0.32s cubic-bezier(0.2,0.8,0.2,1)',
        'pop-in': 'pop-in 0.22s cubic-bezier(0.2,0.8,0.2,1)',
      },
    },
  },
  plugins: [animate, forms({ strategy: 'class' })],
};
