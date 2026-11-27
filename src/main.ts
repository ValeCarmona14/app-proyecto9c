import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { defineCustomElements } from '@ionic/pwa-elements/loader';
import { defineCustomElements as definirJeepSqlite } from 'jeep-sqlite/loader';
import { Capacitor } from '@capacitor/core';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
}

// Cargar los custom elements de Ionic PWA antes de arrancar
defineCustomElements(window);

// SQLite en el navegador (ionic serve): el plugin usa el componente <jeep-sqlite>
// con sql.js (WebAssembly) y guarda la base en IndexedDB. En Android no hace falta.
if (!Capacitor.isNativePlatform()) {
  definirJeepSqlite(window);
  const jeep = document.createElement('jeep-sqlite');
  document.body.appendChild(jeep);
}

platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch((err: any) => console.error(err));
