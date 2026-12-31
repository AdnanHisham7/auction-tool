/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        pitch: {
          900: '#080c0e',
          800: '#0d1117',
          700: '#161b22',
          600: '#1f2937',
          500: '#2d3748',
        },
        volt: {
          400: '#ccff00',
          500: '#aadd00',
          600: '#88bb00',
        },
        field: {
          400: '#00ff88',
          500: '#00dd70',
          600: '#00bb58',
        },
        ice: {
          400: '#00d4ff',
          500: '#00b4d8',
          600: '#0090b0',
        },
        ember: {
          400: '#ff6b35',
          500: '#dd5520',
          600: '#bb4410',
        },
        gold: {
          400: '#ffd700',
          500: '#e6c200',
          600: '#ccad00',
        },
      },
      fontFamily: {
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.4s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'countdown': 'countdown 1s linear',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'bid-flash': 'bidFlash 0.5s ease-out',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        slideUp: { from: { transform: 'translateY(20px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        slideInRight: { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        glow: { from: { boxShadow: '0 0 5px #ccff0040' }, to: { boxShadow: '0 0 20px #ccff0080, 0 0 40px #ccff0020' } },
        bidFlash: { '0%': { backgroundColor: 'rgba(204,255,0,0.3)' }, '100%': { backgroundColor: 'transparent' } },
      },
      backgroundImage: {
        'pitch-gradient': 'linear-gradient(135deg, #080c0e 0%, #0d1117 50%, #080c0e 100%)',
        'volt-gradient': 'linear-gradient(135deg, #ccff00, #88bb00)',
        'field-gradient': 'linear-gradient(135deg, #00ff88, #00bb58)',
      },
    },
  },
  plugins: [],
}
