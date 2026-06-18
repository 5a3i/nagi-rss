export default {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1b1f1d',
        fog: '#f5f0e8',
        moss: '#7b8f7a',
        leaf: '#40634a',
        clay: '#c46e49'
      },
      boxShadow: {
        soft: '0 18px 40px rgba(49, 55, 45, 0.08)'
      }
    }
  },
  plugins: []
};
