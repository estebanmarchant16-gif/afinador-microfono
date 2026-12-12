import { defineConfig } from 'vite';

// base relativo para que el build funcione tanto en GitHub Pages
// (https://usuario.github.io/afinador-microfono/) como en Vercel.
export default defineConfig({
  base: './',
});
