import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
  type OnChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthorizationService } from '../../../../core/authorization/services/authorization.service';
import { AuthService } from '../../../../core/services/auth.service';
import { PlatformService } from '../../../../core/services/platform.service';
import type { AnswerAuthorType } from '../../models/review.models';
import { QuestionService } from '../../services/question.service';

@Component({
  selector: 'app-product-qa-section',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule],
  templateUrl: './product-qa-section.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductQaSection implements OnChanges {
  protected readonly questionService = inject(QuestionService);
  protected readonly authService = inject(AuthService);
  protected readonly authorization = inject(AuthorizationService);
  private readonly platformService = inject(PlatformService);

  public readonly productId = input.required<string>();
  public readonly productName = input.required<string>();

  protected readonly page = signal(1);
  protected readonly showAskForm = signal(false);
  protected readonly questionDraft = signal('');
  protected readonly questionValidation = signal<string | null>(null);
  protected readonly activeAnswerQuestionId = signal<string | null>(null);
  protected readonly answerDraft = signal('');
  protected readonly answerValidation = signal<string | null>(null);

  public ngOnChanges(): void {
    const pid = this.productId();
    if (!pid || !this.platformService.isBrowser) {
      return;
    }
    this.page.set(1);
    this.questionService.loadQuestions(pid, 1, 6).subscribe({ error: () => undefined });
  }

  protected onAskSubmit(): void {
    const text = this.questionDraft().trim();
    if (text.length < 10) {
      this.questionValidation.set('Please enter a question of at least 10 characters.');
      return;
    }
    this.questionValidation.set(null);
    this.questionService.submitQuestion(this.productId(), text).subscribe({
      next: () => {
        this.questionDraft.set('');
        this.showAskForm.set(false);
      },
      error: () => undefined,
    });
  }

  protected openAnswerBox(questionId: string): void {
    this.activeAnswerQuestionId.set(
      this.activeAnswerQuestionId() === questionId ? null : questionId,
    );
    this.answerDraft.set('');
    this.answerValidation.set(null);
  }

  protected onAnswerSubmit(questionId: string): void {
    const text = this.answerDraft().trim();
    if (text.length < 5) {
      this.answerValidation.set('Answer must be at least 5 characters long.');
      return;
    }
    this.answerValidation.set(null);
    this.questionService.submitAnswer(questionId, text).subscribe({
      next: () => {
        this.activeAnswerQuestionId.set(null);
        this.answerDraft.set('');
      },
      error: () => undefined,
    });
  }

  protected onPageChange(nextPage: number): void {
    this.page.set(nextPage);
    this.questionService
      .loadQuestions(this.productId(), nextPage, 6)
      .subscribe({ error: () => undefined });
  }

  protected formatAuthorBadge(type: AnswerAuthorType): string {
    switch (type) {
      case 'admin':
        return 'Store Admin';
      case 'support':
        return 'Support Team';
      case 'verified_purchaser':
        return 'Verified Purchaser';
      default:
        return 'Customer';
    }
  }
}
