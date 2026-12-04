# Pruebas de integración (Playwright)

Recorren la app compilada como lo haría un usuario en un celular de 412 px.

```bash
ionic build
npm i -D playwright && npx playwright install chromium
node pruebas/e2e/serve.js www        # servidor local en http://localhost:8123
node pruebas/e2e/integracion.js      # en otra terminal
```

Los tiles del mapa se sustituyen por `tile.png` para no depender de internet.
