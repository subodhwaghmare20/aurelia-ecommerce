import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { AuthService } from './core/services/auth.service';
import { PlatformService } from './core/services/platform.service';
import { PerformanceMonitorService } from './core/services/performance-monitor.service';
import { SeoService } from './core/services/seo.service';
import { NotificationCenterService } from './features/notifications/services/notification-center.service';
import { MainLayout } from './layout/main-layout/main-layout';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [MainLayout],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly performanceMonitor = inject(PerformanceMonitorService);
  private readonly notificationCenter = inject(NotificationCenterService);

  constructor() {
    this.seoService.startRouteTracking();
    this.performanceMonitor.start();
    effect(() => {
      if (!this.platformService.isBrowser) {
        return;
      }
      const user = this.authService.user();
      if (user?.id && user.emailVerified) {
        this.notificationCenter.initializeForUser(user.id);
      } else {
        this.notificationCenter.resetSession();
      }
    });
  }
}
