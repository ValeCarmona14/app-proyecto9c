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
  // Base local: fh_habitos en SQLite (primera carga desde .sql), offline + sincronización GraphQL
  {
    path: 'base-local',
    canActivate: [AuthGuard],
    loadChildren: () => import('./base-local/base-local.module').then(m => m.BaseLocalPageModule),
  },
  // Movimiento: acelerómetro, orientación y contador de pasos (@capacitor/motion)
  {
    path: 'movimiento',
    canActivate: [AuthGuard],
    loadChildren: () => import('./movimiento/movimiento.module').then(m => m.MovimientoPageModule),
  },
  // Contexto: reglas que cambian la app según zona, conexión y hora
  {
    path: 'contexto',
    canActivate: [AuthGuard],
    loadChildren: () => import('./contexto/contexto.module').then(m => m.ContextoPageModule),
  },
  // Geocercas: vallas perimetrales dibujadas con nodos sobre el mapa (Leaflet)
  {
    path: 'geocercas',
    canActivate: [AuthGuard],
    loadChildren: () => import('./geocercas/geocercas.module').then(m => m.GeocercasPageModule),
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
