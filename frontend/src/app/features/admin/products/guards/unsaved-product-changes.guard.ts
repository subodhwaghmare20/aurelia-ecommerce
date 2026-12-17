import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';

export interface UnsavedChangesAware {
  hasUnsavedChanges(): boolean;
}

export const unsavedProductChangesGuard: CanDeactivateFn<UnsavedChangesAware> = (component) => {
  const platformService = inject(PlatformService);
  if (!platformService.isBrowser || !component.hasUnsavedChanges()) {
    return true;
  }
  const win = platformService.getWindow();
  if (!win) {
    return true;
  }
  return win.confirm('You have unsaved product changes. Leave this page without saving?');
};
