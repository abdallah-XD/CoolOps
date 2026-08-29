/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      minHeight: {
        dvh: '100dvh',
        screen: '100vh',
      },

      colors: {
        // ── CoolOps Command Center Palette ─────────────────────────
        // Deep navy-charcoal backgrounds (not pure black)
        surface: {
          950: '#070c18',  // app background
          900: '#0b1220',  // panel background
          850: '#0f1a2e',  // elevated panel
          800: '#152038',  // input background
          700: '#1d2d4a',  // borders
          600: '#26395e',  // hover borders
          500: '#304870',  // subtle dividers

        },
        // Text / mist hierarchy
        ink: {
          100: '#f0f4fa',  // primary text
          200: '#d8e0ee',  // secondary text
          300: '#b0bdd4',  // muted text
          400: '#8595b0',  // placeholder
          500: '#5e7090',  // disabled / very muted
          600: '#3d4e68',  // border-range text
        },
        // Primary system accent — restrained teal (action, selected, intelligence)
        teal: {
          400: '#2dd4bf',
          500: '#14b8a6',
          DEFAULT: '#2dd4bf',
        },
        // Heat-risk semantic scale (data-only, not decorative)
        risk: {
          low:      '#34d399',  // muted emerald
          moderate: '#fbbf24',  // amber
          high:     '#f97316',  // warm orange
          severe:   '#ef4444',  // red
        },
        // Alert severity (matches risk but for UI affordances)
        alert: {
          info:     '#38bdf8',  // sky
          caution:  '#fbbf24',  // amber
          warning:  '#f97316',  // orange
          critical: '#ef4444',  // red
        },
        // Legacy aliases — used in existing components
        abyss: {
          950: '#070c18',
          900: '#0b1220',
          850: '#0f1a2e',
          800: '#152038',
          700: '#1d2d4a',
          600: '#26395e',
        },
        mist: {
          100: '#f0f4fa',
          200: '#d8e0ee',
          300: '#b0bdd4',
          400: '#8595b0',
          500: '#5e7090',
          600: '#3d4e68',
        },
        ember: {
          low:      '#34d399',
          moderate: '#fbbf24',
          high:     '#f97316',
          severe:   '#ef4444',
        },
        accent: {
          DEFAULT: '#2dd4bf',
          soft:    '#5eead4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.65rem', { lineHeight: '1rem' }],
        xs:    ['0.75rem', { lineHeight: '1.125rem' }],
      },
      boxShadow: {
        panel:  '0 1px 0 0 rgba(255,255,255,0.035) inset, 0 8px 32px -12px rgba(0,0,0,0.65)',
        card:   '0 1px 0 0 rgba(255,255,255,0.025) inset, 0 4px 16px -8px rgba(0,0,0,0.55)',
        glow:   '0 0 20px -4px rgba(45,212,191,0.28)',
        'glow-severe': '0 0 16px -4px rgba(239,68,68,0.35)',
      },
      borderRadius: {
        xl:  '0.75rem',
        '2xl': '1rem',
      },
      animation: {
        'pulse-soft':    'pulseSoft 2.4s ease-in-out infinite',
        'fade-in':       'fadeIn 0.2s ease-out',
        'slide-up':      'slideUp 0.25s ease-out',
        'score-fill':    'scoreFill 0.8s ease-out forwards',
      },
      keyframes: {
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%':      { opacity: '0.5' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        scoreFill: {
          from: { strokeDashoffset: '283' },
          to:   { strokeDashoffset: 'var(--score-offset)' },
        },
      },
      backgroundImage: {
        'gradient-panel': 'linear-gradient(135deg, rgba(45,212,191,0.04) 0%, transparent 60%)',
        'gradient-severe': 'linear-gradient(135deg, rgba(239,68,68,0.06) 0%, transparent 60%)',
      },
    },
  },
  plugins: [],
};
