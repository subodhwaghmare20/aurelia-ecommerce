import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';

@Component({
  selector: 'app-unauthorized-page',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './unauthorized.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnauthorizedPage implements OnInit {
  private readonly seoService = inject(SeoService);

  public ngOnInit(): void {
    this.seoService.setSsrStatus(403);
    this.seoService.updateMetadata({
      title: 'Access Denied',
      description: 'You do not have permission to view this restricted page.',
      canonicalPath: '/unauthorized',
      robots: 'noindex, nofollow',
    });
  }
}
