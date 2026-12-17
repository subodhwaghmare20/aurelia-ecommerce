import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import { SERVICE_BENEFITS } from '../../data/home-data';

@Component({
  selector: 'app-service-benefits',
  standalone: true,
  imports: [SectionHeading],
  templateUrl: './service-benefits.html',
  styleUrl: './service-benefits.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceBenefits {
  protected readonly benefits = SERVICE_BENEFITS;
}
