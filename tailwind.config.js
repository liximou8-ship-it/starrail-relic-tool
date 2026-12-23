/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#07090d',
          900: '#0b0e14',
          850: '#10141c',
          800: '#141924',
          750: '#191f2c',
          700: '#222a3a',
          600: '#2f394c',
        },
        gold: {
          300: '#f0dcae',
          400: '#e3c98f',
          500: '#d3b273',
          600: '#b9964f',
          700: '#8d6f36',
        },
        jade: '#7ad1b0',
        iris: '#9d8cf5',
      },
      fontFamily: {
        sans: ['"Segoe UI"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        num: ['"Bahnschrift"', '"DIN Alternate"', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 20px 45px -25px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
        gold: '0 0 0 1px rgba(211, 178, 115, 0.35), 0 12px 30px -18px rgba(211, 178, 115, 0.55)',
      },
      animation: {
        'fade-in': 'fade-in 0.25s ease-out both',
        'pop-in': 'pop-in 0.22s cubic-bezier(0.34, 1.56, 0.64, 1) both',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'pop-in': {
          from: { opacity: '0', transform: 'scale(0.85)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
}
