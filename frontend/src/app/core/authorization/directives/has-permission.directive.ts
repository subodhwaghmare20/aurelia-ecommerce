import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import type { Permission } from '../models/authorization.models';
import { AuthorizationService } from '../services/authorization.service';

@Directive({
  selector: '[appHasPermission]',
  standalone: true,
})
export class HasPermissionDirective {
  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly authorizationService = inject(AuthorizationService);

  private hasEmbeddedView = false;

  public readonly appHasPermission = input.required<Permission | readonly Permission[]>();
  public readonly appHasPermissionMode = input<'all' | 'any'>('all');

  constructor() {
    effect(() => {
      const target = this.appHasPermission();
      const mode = this.appHasPermissionMode();
      // Read signal dependency reactively
      this.authorizationService.permissions();

      const required = Array.isArray(target) ? target : [target];
      const allowed =
        mode === 'any'
          ? this.authorizationService.hasAnyPermission(required)
          : this.authorizationService.hasAllPermissions(required);

      if (allowed && !this.hasEmbeddedView) {
        this.viewContainer.createEmbeddedView(this.templateRef);
        this.hasEmbeddedView = true;
      } else if (!allowed && this.hasEmbeddedView) {
        this.viewContainer.clear();
        this.hasEmbeddedView = false;
      }
    });
  }
}
