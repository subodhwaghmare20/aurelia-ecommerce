import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './not-found.html',
  styleUrl: './not-found.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound implements OnInit {
  private readonly seoService = inject(SeoService);

  public ngOnInit(): void {
    this.seoService.setSsrStatus(404);
    this.seoService.updateMetadata({
      title: 'Page Not Found',
      description: 'The requested page could not be found on this storefront.',
      canonicalPath: '/not-found',
      robots: 'noindex, nofollow',
    });
  }
}
