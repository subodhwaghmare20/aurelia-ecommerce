import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API_CONFIG } from '../../../../core/config/api.config';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayout {
  protected readonly apiConfig = inject(API_CONFIG);

  public readonly heading = input.required<string>();
  public readonly subheading = input.required<string>();
  public readonly badgeText = input<string>('Customer Account');
}
