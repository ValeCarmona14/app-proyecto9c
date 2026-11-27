import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular/lazy';
import { MovimientoPageRoutingModule } from './movimiento-routing.module';
import { MovimientoPage } from './movimiento.page';

@NgModule({
  imports: [CommonModule, IonicModule, MovimientoPageRoutingModule],
  declarations: [MovimientoPage],
})
export class MovimientoPageModule {}
