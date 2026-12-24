import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { FIREBASE_RUNTIME_ENABLED } from './services/firebase.client';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: FIREBASE_RUNTIME_ENABLED, useValue: true },
  ],
};
