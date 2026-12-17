import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

@Component({
  selector: 'app-newsletter',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './newsletter.html',
  styleUrl: './newsletter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Newsletter {
  protected readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
  });

  protected readonly submittedEmail = signal<string | null>(null);
  protected readonly hasAttemptedSubmit = signal(false);

  protected get emailControl(): FormControl<string> {
    return this.form.controls.email;
  }

  protected onSubmit(): void {
    this.hasAttemptedSubmit.set(true);
    this.submittedEmail.set(null);

    if (this.form.invalid) {
      this.emailControl.markAsTouched();
      return;
    }

    const email = this.emailControl.value.trim();
    this.submittedEmail.set(email);
    this.form.reset();
    this.hasAttemptedSubmit.set(false);
  }
}
