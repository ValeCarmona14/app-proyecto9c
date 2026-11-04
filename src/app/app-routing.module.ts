import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { AuthGuard } from './guards/auth.guard';

const routes: Routes = [
  // Al abrir la app vamos al calendario; si no hay sesión, el guard manda al login
  { path: '', redirectTo: 'inicio', pathMatch: 'full' },
  {
    path: 'login',
    loadChildren: () => import('./login/login.module').then(m => m.LoginPageModule),
  },
  {
    path: 'inicio',
    canActivate: [AuthGuard],
    loadChildren: () => import('./inicio/inicio.module').then(m => m.InicioPageModule),
  },
  // Progreso: las 3 gráficas hechas con D3.js
  {
    path: 'progreso',
    canActivate: [AuthGuard],
    loadChildren: () => import('./progreso/progreso.module').then(m => m.ProgresoPageModule),
  },
  // Mi perfil: editar datos del usuario + foto con su metadata (exifr)
  {
    path: 'perfil',
    canActivate: [AuthGuard],
    loadChildren: () => import('./perfil/perfil.module').then(m => m.PerfilPageModule),
  },
  // Editar foto: cámara → PhotoEditor SDK → guardar en el teléfono
  {
    path: 'editar-foto',
    canActivate: [AuthGuard],
    loadChildren: () => import('./editor-foto/editor-foto.module').then(m => m.EditorFotoPageModule),
  },
  // Mis hábitos: CRUD con la API REST, funciona con y sin internet
  {
    path: 'habitos',
    canActivate: [AuthGuard],
    loadChildren: () => import('./habitos/habitos.module').then(m => m.HabitosPageModule),
  },
  // Dónde entreno: geolocalización + mapa de los lugares donde entrenaste
  {
    path: 'lugares',
    canActivate: [AuthGuard],
    loadChildren: () => import('./lugares/lugares.module').then(m => m.LugaresPageModule),
  },
  // Origen de datos: se puede abrir desde el login (sin sesión) y desde el inicio
  {
    path: 'origen-datos',
    loadChildren: () => import('./origen-datos/origen-datos.module').then(m => m.OrigenDatosPageModule),
  },
  // Cualquier ruta vieja (como /tabs/tab1) cae al inicio.
  // IMPORTANTE: esta línea siempre va AL FINAL; las rutas de abajo nunca se usarían.
  { path: '**', redirectTo: 'inicio' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
