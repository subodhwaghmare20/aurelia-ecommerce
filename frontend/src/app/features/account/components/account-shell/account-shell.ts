import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { PlatformService } from '../../../../core/services/platform.service';
import { AuthService } from '../../../../core/services/auth.service';
import type { AccountSummary } from '../../models/account.models';
import { AccountService } from '../../services/account.service';
import { AccountHeader } from '../account-header/account-header';
import { AccountSidebar } from '../account-sidebar/account-sidebar';

@Component({
  selector: 'app-account-shell',
  standalone: true,
  imports: [AccountHeader, AccountSidebar],
  templateUrl: './account-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountShell {
  private readonly document = inject(DOCUMENT);
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly accountService = inject(AccountService);
  private readonly toastService = inject(StorefrontPreviewService);
  protected readonly authService = inject(AuthService);

  public readonly summary = input<AccountSummary | null>(null);
  public readonly loading = input<boolean>(false);

  protected readonly mobileDrawerOpen = signal<boolean>(false);
  protected readonly confirmLogoutOpen = signal<boolean>(false);
  protected readonly loggingOut = signal<boolean>(false);

  constructor() {
    effect(() => {
      if (!this.platformService.isBrowser || !this.document.body) {
        return;
      }
      this.document.body.style.overflow = this.mobileDrawerOpen() ? 'hidden' : '';
    });

    this.destroyRef.onDestroy(() => {
      if (this.platformService.isBrowser && this.document.body) {
        this.document.body.style.overflow = '';
      }
    });
  }

  protected confirmLogout(): void {
    if (this.loggingOut()) {
      return;
    }
    this.loggingOut.set(true);
    this.accountService.logoutCurrentSession().subscribe({
      next: () => {
        this.loggingOut.set(false);
        this.confirmLogoutOpen.set(false);
        this.toastService.showToast('You have been signed out securely.');
      },
      error: () => {
        this.loggingOut.set(false);
        this.confirmLogoutOpen.set(false);
      },
    });
  }
}
