import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-preference-toggle',
  standalone: true,
  templateUrl: './preference-toggle.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreferenceToggle {
  public readonly toggleId = input.required<string>();
  public readonly label = input.required<string>();
  public readonly description = input<string>('');
  public readonly checked = input<boolean>(false);
  public readonly disabled = input<boolean>(false);

  public readonly toggled = output<boolean>();

  protected onToggle(): void {
    if (this.disabled()) {
      return;
    }
    this.toggled.emit(!this.checked());
  }
}
