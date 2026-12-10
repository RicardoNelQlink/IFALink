import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue()],
  build: { sourcemap: false },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['src/test/setup.ts'],
    // Coverage (ADR-0036), measured when Vitest runs with --coverage (the gate's unit-tests step). The lcov
    // report is what SonarQube reads (sonar-project.properties); the directory can be changed on the command
    // line with --coverage.reportsDirectory.
    coverage: {
      provider: 'v8',
      reporter: ['lcov', 'text-summary'],
      reportsDirectory: 'coverage',
      include: ['src/**'],
      exclude: ['src/**/*.spec.ts', 'src/test/**', 'src/**/*.d.ts'],
    },
  },
})
