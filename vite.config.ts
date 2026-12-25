import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The address of the site on GitHub Pages: https://mwmckenzie.github.io/markov-chain-sim-explorer-v3/
  base: '/markov-chain-sim-explorer-v3/',
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
