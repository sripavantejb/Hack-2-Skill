import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    coverage: {
      thresholds: {
        'src/domain/**': { lines: 90 },
        'src/agents/**': { lines: 90 },
      },
    },
  },
});
