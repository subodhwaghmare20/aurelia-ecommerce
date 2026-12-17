import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { CustomerAddress } from '../../models/address.models';

@Component({
  selector: 'app-address-card',
  standalone: true,
  templateUrl: './address-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressCard {
  public readonly address = input.required<CustomerAddress>();
  public readonly selectable = input<boolean>(false);
  public readonly selected = input<boolean>(false);
  public readonly busy = input<boolean>(false);

  public readonly selectClicked = output<CustomerAddress>();
  public readonly editClicked = output<CustomerAddress>();
  public readonly deleteClicked = output<CustomerAddress>();
  public readonly setDefaultClicked = output<CustomerAddress>();
}
