import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { PublicUser } from '../../../../core/models/auth.model';
import type { AccountSummary } from '../../models/account.models';

@Component({
  selector: 'app-account-header',
  standalone: true,
  templateUrl: './account-header.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountHeader {
  private readonly apiConfig = inject(API_CONFIG);

  public readonly user = input.required<PublicUser>();
  public readonly summary = input<AccountSummary | null>(null);

  protected get initials(): string {
    const u = this.user();
    const first = u.firstName.trim().charAt(0).toUpperCase();
    const last = u.lastName.trim().charAt(0).toUpperCase();
    return `${first}${last}` || 'AC';
  }

  protected get avatarUrl(): string | null {
    const raw = this.user().profileImage?.trim();
    if (!raw) {
      return null;
    }
    if (raw.startsWith('/uploads/')) {
      const apiOrigin = this.apiConfig.baseUrl.replace(/\/api\/v\d+$/i, '');
      return `${apiOrigin}${raw}`;
    }
    return raw;
  }
}
