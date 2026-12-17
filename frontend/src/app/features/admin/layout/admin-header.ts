import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationBellComponent } from '../../notifications/components/notification-bell/notification-bell';

@Component({
  selector: 'app-admin-header',
  standalone: true,
  imports: [NotificationBellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="admin-header">
      <div class="admin-header__left">
        <button
          type="button"
          class="admin-header__menu-btn"
          aria-label="Open admin navigation menu"
          (click)="toggleSidebar.emit()"
        >
          ☰
        </button>

        <div class="admin-header__title-group">
          <nav class="admin-header__breadcrumbs" aria-label="Admin breadcrumb">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span>{{ sectionTitle() }}</span>
          </nav>
          <h1 class="admin-header__title">{{ pageTitle() }}</h1>
        </div>
      </div>

      <div class="admin-header__right">
        <span
          class="admin-header__utility-pill"
          title="Global admin search arrives in a later module"
        >
          Search · Soon
        </span>
        <app-notification-bell [adminMode]="true" />

        @if (authService.user(); as currentUser) {
          <div class="admin-header__profile" aria-label="Signed in administrator">
            <span class="admin-header__avatar" aria-hidden="true">{{ initials() }}</span>
            <div class="admin-header__profile-meta">
              <span class="admin-header__profile-name">
                {{ currentUser.firstName }} {{ currentUser.lastName }}
              </span>
              <span class="admin-header__profile-role">{{ roleLabel() }}</span>
            </div>
          </div>
        }

        <button type="button" class="admin-btn admin-btn--secondary" (click)="logout()">
          Sign out
        </button>
      </div>
    </header>
  `,
})
export class AdminHeaderComponent {
  protected readonly authService = inject(AuthService);

  public readonly sectionTitle = input<string>('Overview');
  public readonly pageTitle = input<string>('Dashboard');
  public readonly toggleSidebar = output<void>();

  protected readonly initials = computed(() => {
    const u = this.authService.user();
    if (!u) {
      return 'AD';
    }
    return `${u.firstName.charAt(0)}${u.lastName.charAt(0)}`.toUpperCase();
  });

  protected readonly roleLabel = computed(() => {
    const u = this.authService.user();
    if (!u) {
      return '';
    }
    return u.role.replaceAll('_', ' ');
  });

  protected logout(): void {
    this.authService.logout().subscribe();
  }
}
