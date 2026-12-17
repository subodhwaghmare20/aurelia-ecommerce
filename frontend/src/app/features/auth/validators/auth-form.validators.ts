import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export interface PasswordStrengthResult {
  readonly score: 0 | 1 | 2 | 3 | 4;
  readonly label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return { score: 0, label: 'Empty' };
  }
  let checks = 0;
  if (password.length >= 8) checks += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) checks += 1;
  if (/\d/.test(password)) checks += 1;
  if (/[^A-Za-z0-9]/.test(password)) checks += 1;

  if (checks <= 1) return { score: 1, label: 'Weak' };
  if (checks === 2) return { score: 2, label: 'Fair' };
  if (checks === 3) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}

export function strongPasswordValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = typeof control.value === 'string' ? control.value : '';
    if (!value) {
      return null;
    }
    const errors: Record<string, boolean> = {};
    if (value.length < 8) errors['minlength'] = true;
    if (!/[A-Z]/.test(value)) errors['uppercase'] = true;
    if (!/[a-z]/.test(value)) errors['lowercase'] = true;
    if (!/\d/.test(value)) errors['digit'] = true;
    if (!/[^A-Za-z0-9]/.test(value)) errors['special'] = true;

    return Object.keys(errors).length > 0 ? errors : null;
  };
}

export function mobileNumberValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = typeof control.value === 'string' ? control.value.trim() : '';
    if (!raw) {
      return null;
    }
    const cleaned = raw.replace(/[\s\-()]/g, '');
    return /^\+?[1-9]\d{7,14}$/.test(cleaned) ? null : { invalidMobile: true };
  };
}

export function fieldsMatchValidator(sourceKey: string, targetKey: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const source = group.get(sourceKey)?.value;
    const target = group.get(targetKey)?.value;
    if (typeof source !== 'string' || typeof target !== 'string' || !target) {
      return null;
    }
    return source === target ? null : { passwordMismatch: true };
  };
}
