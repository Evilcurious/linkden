import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gold: {
          50: '#FDF9EC',
          100: '#FAF0D2',
          200: '#F3E0A6',
          300: '#E9C96D',
          400: '#DFB443',
          500: '#D4AF37',
          600: '#B8912A',
          700: '#936E22',
          800: '#7A5922',
          900: '#674A21',
        },
        ink: {
          50: '#F7F7F5',
          100: '#EFEFEC',
          200: '#E2E2DD',
          300: '#C9C9C2',
          400: '#9A9A92',
          500: '#6E6E67',
          600: '#4C4C47',
          700: '#3A3A36',
          800: '#262623',
          900: '#171716',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        serif: ['var(--font-serif)', 'ui-serif', 'Georgia', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(23,23,22,0.04), 0 4px 16px -4px rgba(23,23,22,0.06)',
        lift: '0 2px 6px rgba(23,23,22,0.06), 0 12px 32px -8px rgba(184,145,42,0.18)',
        gold: '0 0 0 1px rgba(212,175,55,0.35), 0 8px 24px -8px rgba(212,175,55,0.35)',
      },
      backgroundImage: {
        'gold-sheen': 'linear-gradient(135deg, #E9C96D 0%, #D4AF37 45%, #B8912A 100%)',
        'gold-soft': 'linear-gradient(180deg, #FDF9EC 0%, #FFFFFF 60%)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'none' } },
        shimmer: { '0%': { backgroundPosition: '-500px 0' }, '100%': { backgroundPosition: '500px 0' } },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.15' } },
      },
      animation: {
        'fade-up': 'fade-up .28s ease-out both',
        shimmer: 'shimmer 1.6s linear infinite',
        blink: 'blink 1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
