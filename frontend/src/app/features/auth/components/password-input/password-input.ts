import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { type FormControl, ReactiveFormsModule } from '@angular/forms';
import { evaluatePasswordStrength } from '../../validators/auth-form.validators';

@Component({
  selector: 'app-password-input',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './password-input.html',
  styleUrl: './password-input.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordInput {
  public readonly inputId = input.required<string>();
  public readonly label = input.required<string>();
  public readonly control = input.required<FormControl<string>>();
  public readonly autocomplete = input<string>('current-password');
  public readonly placeholder = input<string>('Enter password');
  public readonly showStrength = input<boolean>(false);
  public readonly mismatchError = input<boolean>(false);

  protected readonly visible = signal<boolean>(false);
  protected readonly strength = computed(() =>
    evaluatePasswordStrength(this.control().value ?? ''),
  );

  protected toggleVisibility(): void {
    this.visible.update((prev) => !prev);
  }
}
