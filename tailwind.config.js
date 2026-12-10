/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        brand: { DEFAULT: '#7C3AED', hover: '#6D28D9', tint: '#F3E8FF', 50: '#FAF5FF', 100: '#F3E8FF', 200: '#E9D5FF', 500: '#8B5CF6', 600: '#7C3AED', 700: '#6D28D9' },
        app: '#F4F4F5',
        ink: { DEFAULT: '#18181B', soft: '#52525B', muted: '#A1A1AA' },
        line: '#E9E9EC',
      },
      borderRadius: { card: '16px' },
      boxShadow: {
        card: '0 1px 2px rgba(16,16,20,0.04), 0 1px 1px rgba(16,16,20,0.02)',
        pop: '0 12px 32px -8px rgba(16,16,20,0.18), 0 2px 6px rgba(16,16,20,0.06)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'slide-in': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        swing: { '0%,100%': { transform: 'rotate(-1.2deg)' }, '50%': { transform: 'rotate(1.2deg)' } },
        'pop-in': { from: { opacity: '0', transform: 'translateY(6px) scale(.98)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        shimmer: 'shimmer 1.4s infinite',
        swing: 'swing 6s ease-in-out infinite',
        'slide-in': 'slide-in 220ms cubic-bezier(.2,.8,.2,1)',
        'fade-in': 'fade-in 180ms ease-out',
        'pop-in': 'pop-in 200ms cubic-bezier(.2,.8,.2,1)',
      },
    },
  },
  plugins: [],
}
