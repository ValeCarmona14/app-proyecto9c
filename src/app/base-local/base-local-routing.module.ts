import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { BaseLocalPage } from './base-local.page';

const routes: Routes = [{ path: '', component: BaseLocalPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class BaseLocalPageRoutingModule {}
