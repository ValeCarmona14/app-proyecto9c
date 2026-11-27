import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular/lazy';
import { ContextoPageRoutingModule } from './contexto-routing.module';
import { ContextoPage } from './contexto.page';

@NgModule({
  imports: [CommonModule, IonicModule, ContextoPageRoutingModule],
  declarations: [ContextoPage],
})
export class ContextoPageModule {}
