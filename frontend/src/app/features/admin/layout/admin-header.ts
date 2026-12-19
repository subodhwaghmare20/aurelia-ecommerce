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
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <button
          type="button"
          class="admin-header__collapse-btn"
          [attr.aria-label]="
            sidebarCollapsed() ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'
          "
          [attr.aria-expanded]="!sidebarCollapsed()"
          (click)="toggleDesktopSidebar.emit()"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>

        <div class="admin-header__title-group">
          <nav class="admin-header__breadcrumbs" aria-label="Admin breadcrumb">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span>{{ sectionTitle() }}</span>
          </nav>
          <h1 class="admin-header__title">{{ pageTitle() }}</h1>
          @if (pageSubtitle()) {
            <p class="admin-header__subtitle">{{ pageSubtitle() }}</p>
          }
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
  public readonly pageSubtitle = input<string>('');
  public readonly sidebarCollapsed = input<boolean>(false);
  public readonly toggleSidebar = output<void>();
  public readonly toggleDesktopSidebar = output<void>();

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
