import { ChangeDetectionStrategy, Component, HostListener, input, signal } from '@angular/core';
import { AdminHeaderComponent } from './admin-header';
import { AdminSidebarComponent } from './admin-sidebar';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [AdminSidebarComponent, AdminHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-shell">
      <a class="skip-link" href="#admin-main-content">Skip to admin content</a>

      <app-admin-sidebar
        [isOpen]="sidebarOpen()"
        (closeRequested)="sidebarOpen.set(false)"
        (navigate)="sidebarOpen.set(false)"
      />

      @if (sidebarOpen()) {
        <button
          type="button"
          class="admin-shell__backdrop"
          aria-label="Close sidebar overlay"
          (click)="sidebarOpen.set(false)"
        ></button>
      }

      <div class="admin-shell__workspace">
        <app-admin-header
          [sectionTitle]="sectionTitle()"
          [pageTitle]="pageTitle()"
          (toggleSidebar)="toggleSidebar()"
        />

        <main id="admin-main-content" class="admin-shell__main" tabindex="-1">
          <ng-content />
        </main>
      </div>
    </div>
  `,
})
export class AdminLayoutComponent {
  public readonly sectionTitle = input<string>('Overview');
  public readonly pageTitle = input<string>('Admin Dashboard');

  protected readonly sidebarOpen = signal<boolean>(false);

  protected toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.sidebarOpen.set(false);
  }
}
