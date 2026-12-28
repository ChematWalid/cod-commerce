import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { I18nService } from '@vendure/core';
import ar from './i18n/ar.json';
import en from './i18n/en.json';

@Injectable()
export class InventoryTranslations implements OnApplicationBootstrap {
  constructor(private readonly i18n: I18nService) {}

  onApplicationBootstrap(): void {
    this.i18n.addTranslation('en', en);
    this.i18n.addTranslation('ar', ar);
  }
}
