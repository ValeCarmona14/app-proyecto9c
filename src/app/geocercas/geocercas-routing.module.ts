import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { GeocercasPage } from './geocercas.page';

const routes: Routes = [{ path: '', component: GeocercasPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class GeocercasPageRoutingModule {}
