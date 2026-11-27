import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { GeocercasPageRoutingModule } from './geocercas-routing.module';
import { GeocercasPage } from './geocercas.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, GeocercasPageRoutingModule],
  declarations: [GeocercasPage],
})
export class GeocercasPageModule {}
