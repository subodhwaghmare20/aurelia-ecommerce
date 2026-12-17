import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-account-stat-card',
  standalone: true,
  templateUrl: './account-stat-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountStatCard {
  public readonly label = input.required<string>();
  public readonly value = input<number | null>(null);
  public readonly moduleAvailable = input<boolean>(false);
  public readonly unavailableLabel = input<string>('Available in an upcoming module');
}
