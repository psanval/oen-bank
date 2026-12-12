import { ApplicationConfig } from '@angular/core';
import { provideGlassOptics } from './shared/glass/glass-optics';

export const appConfig: ApplicationConfig = {
  providers: [provideGlassOptics()],
};