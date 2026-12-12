import { defineConfig } from 'vite'
import { resolve } from 'path'

export default defineConfig({
  base: '/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        about: resolve(__dirname, 'about.html'),
        events: resolve(__dirname, 'events.html'),
        gallery: resolve(__dirname, 'gallery.html'),
        executives: resolve(__dirname, 'executives.html'),
        'former-executives': resolve(__dirname, 'former-executives.html'),
        contact: resolve(__dirname, 'contact.html'),
        join: resolve(__dirname, 'join.html'),
        notfound: resolve(__dirname, '404.html'),
      },
    },
  },
})
