import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../core/authorization/directives/has-permission.directive';
import { AuthorizationService } from '../../core/authorization/services/authorization.service';
import { SeoService } from '../../core/services/seo.service';

@Component({
  selector: 'app-route-foundation',
  standalone: true,
  imports: [RouterLink, HasPermissionDirective],
  templateUrl: './route-foundation.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RouteFoundationPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly seoService = inject(SeoService);
  protected readonly authorization = inject(AuthorizationService);

  protected readonly sectionTitle = signal<string>('Protected Area');

  public ngOnInit(): void {
    const label =
      (this.route.snapshot.data['sectionTitle'] as string | undefined) ?? 'Protected Area';
    this.sectionTitle.set(label);

    this.seoService.updateMetadata({
      title: `${label} | Aurelia Commerce`,
      description: 'Role and permission protected route foundation.',
      robots: 'noindex, nofollow',
    });
  }
}
