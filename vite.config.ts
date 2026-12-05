import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/* The commit the bundle was built from, printed in proof mode's slug line.
   A trailing "+" means the working tree had uncommitted changes, so the
   hash is never passed off as the exact source. Empty when git cannot be
   asked (a tarball, a CI image without git); the slug then leaves the
   field out rather than invent one. */
const git = (command: string) =>
  execSync(`git ${command}`, { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim()
const commit = (() => {
  try {
    const hash = git('rev-parse --short HEAD')
    return hash && git('status --porcelain') ? `${hash}+` : hash
  } catch {
    return ''
  }
})()

export default defineConfig({
  plugins: [react()],
  define: {
    __COMMIT__: JSON.stringify(commit),
  },
  server: {
    port: 5173,
    open: false,
  },
})
