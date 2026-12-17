import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import type { ThemePreference } from '../../../../core/models/auth.model';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { AccountShell } from '../../components/account-shell/account-shell';
import { PreferenceToggle } from '../../components/preference-toggle/preference-toggle';
import type { PreferencesOptionItem } from '../../models/account.models';
import { PreferencesService } from '../../services/preferences.service';

@Component({
  selector: 'app-account-preferences-page',
  standalone: true,
  imports: [ReactiveFormsModule, AccountShell, PreferenceToggle],
  templateUrl: './preferences.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPreferencesPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly preferencesService = inject(PreferencesService);
  private readonly seoService = inject(SeoService);
  private readonly toastService = inject(StorefrontPreviewService);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saveMessage = signal<string | null>(null);
  protected readonly languages = signal<readonly PreferencesOptionItem[]>([]);
  protected readonly currencies = signal<readonly PreferencesOptionItem[]>([]);
  protected readonly themes = signal<readonly ThemePreference[]>([]);
  protected readonly marketingConsent = signal<boolean>(false);

  protected readonly form = this.fb.nonNullable.group({
    preferredLanguage: ['en', [Validators.required]],
    preferredCurrency: ['INR', [Validators.required]],
    themePreference: ['system' as ThemePreference, [Validators.required]],
  });

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Account Preferences | Aurelia Commerce',
      description: 'Configure language, display currency, theme, and privacy consent.',
      canonicalPath: '/account/preferences',
      robots: 'noindex, nofollow',
    });

    this.loadPreferences();
  }

  protected loadPreferences(): void {
    this.loading.set(true);
    this.error.set(null);

    this.preferencesService.getPreferences().subscribe({
      next: (res) => {
        this.languages.set(res.supportedOptions.languages);
        this.currencies.set(res.supportedOptions.currencies);
        this.themes.set(res.supportedOptions.themes);
        this.marketingConsent.set(res.preferences.marketingEmails);

        this.form.reset({
          preferredLanguage: res.preferences.preferredLanguage,
          preferredCurrency: res.preferences.preferredCurrency,
          themePreference: res.preferences.themePreference ?? 'system',
        });
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Unable to load account preferences.');
        this.loading.set(false);
      },
    });
  }

  protected onMarketingToggle(enabled: boolean): void {
    this.marketingConsent.set(enabled);
  }

  protected onSave(): void {
    if (this.form.invalid || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.saveMessage.set(null);
    const raw = this.form.getRawValue();

    this.preferencesService
      .updatePreferences({
        preferredLanguage: raw.preferredLanguage,
        preferredCurrency: raw.preferredCurrency,
        themePreference: raw.themePreference,
        marketingEmails: this.marketingConsent(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saveMessage.set('Preferences updated successfully.');
          this.toastService.showToast('Account preferences saved.');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.error.set(body?.message || 'Unable to save preferences.');
        },
      });
  }
}
