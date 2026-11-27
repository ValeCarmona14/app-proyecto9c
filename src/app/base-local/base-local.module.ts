import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { BaseLocalPageRoutingModule } from './base-local-routing.module';
import { BaseLocalPage } from './base-local.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, BaseLocalPageRoutingModule],
  declarations: [BaseLocalPage],
})
export class BaseLocalPageModule {}
