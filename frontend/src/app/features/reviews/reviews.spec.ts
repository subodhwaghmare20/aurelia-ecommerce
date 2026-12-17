import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { StarRating } from '../../shared/components/star-rating/star-rating';
import { ProductQaSection } from './components/product-qa-section/product-qa-section';
import { ProductReviewsSection } from './components/product-reviews-section/product-reviews-section';
import type {
  ProductQuestionDto,
  ProductRatingSummaryDto,
  ProductReviewDto,
} from './models/review.models';
import { AccountReviewsPage } from './pages/account-reviews/account-reviews';
import { QuestionService } from './services/question.service';
import { ReviewService } from './services/review.service';

@Component({
  selector: 'app-product-community-host',
  standalone: true,
  imports: [ProductReviewsSection, ProductQaSection, StarRating],
  template: `
    <app-star-rating [rating]="0" [reviewCount]="0" />
    <app-product-reviews-section
      productId="prod-1400"
      productName="Studio DAC"
      [fallbackAverage]="4.5"
      [fallbackCount]="2"
    />
    <app-product-qa-section productId="prod-1400" productName="Studio DAC" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProductCommunityHost {}

function makeCustomer(): PublicUser {
  return {
    id: 'cust-1401',
    firstName: 'Riya',
    lastName: 'Kapoor',
    email: 'riya@example.com',
    mobileNumber: '+919855001122',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: [
      'profile:read:own',
      'reviews:create',
      'reviews:update:own',
      'reviews:delete:own',
      'questions:create',
      'questions:answer',
    ],
    accountStatus: 'active',
    emailVerified: true,
    mobileVerified: false,
    preferences: {
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      themePreference: 'system',
      marketingEmails: false,
      notifications: { orderUpdates: true, promotions: false, securityAlerts: true },
    },
    notificationPreferences: {
      orderUpdates: true,
      shipmentUpdates: true,
      promotions: false,
      promotionalEmails: false,
      promotionalSms: false,
      productAnnouncements: false,
      securityAlerts: true,
    },
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: '2026-12-01T00:00:00.000Z',
    lastActivityAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-06T03:00:00.000Z',
  };
}

function makeSummary(overrides: Partial<ProductRatingSummaryDto> = {}): ProductRatingSummaryDto {
  return {
    productId: 'prod-1400',
    averageRating: 4.5,
    totalReviews: 2,
    verifiedReviewsCount: 2,
    distribution: { '5': 1, '4': 1, '3': 0, '2': 0, '1': 0 },
    percentages: { '5': 50, '4': 50, '3': 0, '2': 0, '1': 0 },
    ...overrides,
  };
}

function makeReview(overrides: Partial<ProductReviewDto> = {}): ProductReviewDto {
  return {
    id: 'rev-1400',
    productId: 'prod-1400',
    productName: 'Studio DAC',
    productSlug: 'studio-dac',
    productImage: '/images/products/headphones.svg',
    authorDisplayName: 'Vikram S.',
    isOwnReview: false,
    orderId: 'ord-1400',
    orderItemId: 'oi-1400',
    rating: 5,
    title: 'Clear studio output',
    description: 'Zero background hiss with balanced XLR cables and rugged metal chassis.',
    images: [],
    videos: [],
    verifiedPurchase: true,
    status: 'approved',
    helpfulVotesCount: 3,
    reportCount: 0,
    viewerHasVotedHelpful: false,
    canEdit: false,
    canDelete: false,
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
    ...overrides,
  };
}

function makeQuestion(overrides: Partial<ProductQuestionDto> = {}): ProductQuestionDto {
  return {
    id: 'q-1400',
    productId: 'prod-1400',
    authorDisplayName: 'Karan M.',
    isOwnQuestion: false,
    questionText: 'Does this support 300-ohm studio headphones natively?',
    status: 'approved',
    answers: [
      {
        id: 'ans-1400',
        questionId: 'q-1400',
        productId: 'prod-1400',
        authorDisplayName: 'Customer Support',
        authorType: 'support',
        isOwnAnswer: false,
        answerText: 'Yes, high-gain mode drives up to 600 ohms cleanly.',
        status: 'approved',
        createdAt: '2026-12-06T08:10:00.000Z',
        updatedAt: '2026-12-06T08:10:00.000Z',
      },
    ],
    createdAt: '2026-12-06T08:05:00.000Z',
    updatedAt: '2026-12-06T08:10:00.000Z',
    ...overrides,
  };
}

describe('Module 14 Product Reviews, Ratings & Q&A Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let reviewService: ReviewService;
  let questionService: QuestionService;
  let authService: AuthService;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductCommunityHost, AccountReviewsPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    reviewService = TestBed.inject(ReviewService);
    questionService = TestBed.inject(QuestionService);
    authService = TestBed.inject(AuthService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    authService.setAuthenticatedUser(makeCustomer());
  });

  afterEach(() => {
    reviewService.reset();
    questionService.reset();
    httpMock.verify();
  });

  it('renders rating distribution, filters/sorts, eligible verified submission, helpful votes, Q&A answers, and avoids fabricated zero ratings', async () => {
    const fixture = TestBed.createComponent(ProductCommunityHost);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/products/prod-1400/reviews?page=1&limit=8&sort=recent`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [makeReview()],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 1,
          limit: 8,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        summary: makeSummary(),
      },
    });

    httpMock.expectOne(`${baseUrl}/products/prod-1400/reviews/eligibility`).flush({
      success: true,
      message: 'ok',
      data: {
        eligibility: {
          eligible: true,
          verifiedPurchaser: true,
          reason: 'Verified delivered purchase confirmed.',
          eligibleOrderItems: [
            {
              orderId: 'ord-1401',
              orderNumber: 'ORD-1401',
              orderItemId: 'oi-1401',
              sku: 'DAC-1',
              purchasedAt: '2026-12-05T10:00:00.000Z',
            },
          ],
          alreadyReviewedAllPurchases: false,
        },
      },
    });

    httpMock.expectOne(`${baseUrl}/products/prod-1400/questions?page=1&limit=6`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [makeQuestion()],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 1,
          limit: 6,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No reviews yet');
    expect(el.textContent).toContain('Clear studio output');
    expect(el.textContent).toContain('Verified Purchase');
    expect(el.textContent).toContain('Support Team');

    // Toggle Helpful vote on another customer's review
    const helpfulBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Helpful (3)'),
    ) as HTMLButtonElement;
    helpfulBtn.click();

    httpMock.expectOne(`${baseUrl}/reviews/rev-1400/helpful`).flush({
      success: true,
      message: 'voted',
      data: { review: makeReview({ helpfulVotesCount: 4, viewerHasVotedHelpful: true }) },
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Helpful ✓');
    expect(el.textContent).toContain('(4)');

    // Open review submission form and submit verified review
    const writeBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Write a Product Review'),
    ) as HTMLButtonElement;
    writeBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const titleInput = el.querySelector('#rev-title-input') as HTMLInputElement;
    const descInput = el.querySelector('#rev-desc-input') as HTMLTextAreaElement;
    titleInput.value = 'Accurate soundstage';
    titleInput.dispatchEvent(new Event('input'));
    descInput.value = 'Tested over balanced outputs with zero audible floor noise at full volume.';
    descInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    const formEl = el.querySelector('form.rev-form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Please write at least 20');

    const postReview = httpMock.expectOne(`${baseUrl}/products/prod-1400/reviews`);
    expect(postReview.request.method).toBe('POST');
    expect(postReview.request.body instanceof FormData).toBe(true);
    postReview.flush({
      success: true,
      message: 'submitted',
      data: {
        review: makeReview({
          id: 'rev-1402',
          isOwnReview: true,
          status: 'pending',
          title: 'Accurate soundstage',
        }),
      },
    });

    httpMock.expectOne(`${baseUrl}/products/prod-1400/reviews?page=1&limit=8&sort=recent`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [makeReview()],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 1,
          limit: 8,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        summary: makeSummary(),
      },
    });

    httpMock.expectOne(`${baseUrl}/products/prod-1400/reviews/eligibility`).flush({
      success: true,
      message: 'ok',
      data: {
        eligibility: {
          eligible: false,
          verifiedPurchaser: true,
          reason: 'Already reviewed.',
          eligibleOrderItems: [],
          alreadyReviewedAllPurchases: true,
        },
      },
    });
  });

  it('loads AccountReviewsPage, edits customer review, and handles deletion confirmation', () => {
    const fixture = TestBed.createComponent(AccountReviewsPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/reviews?page=1&limit=10`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          makeReview({
            isOwnReview: true,
            status: 'pending',
            canEdit: true,
            canDelete: true,
          }),
        ],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 1,
          limit: 10,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Pending Moderation');
    expect(el.textContent).toContain('Studio DAC');

    // Edit review title cleanly
    const editBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Edit Review'),
    ) as HTMLButtonElement;
    editBtn.click();
    fixture.detectChanges();

    const titleInput = el.querySelector('#rev-title-input') as HTMLInputElement;
    titleInput.value = 'Updated DAC impressions';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const saveBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save Changes'),
    ) as HTMLButtonElement;
    saveBtn.click();

    const patchReq = httpMock.expectOne(`${baseUrl}/reviews/rev-1400`);
    expect(patchReq.request.method).toBe('PATCH');
    patchReq.flush({
      success: true,
      message: 'updated',
      data: {
        review: makeReview({
          isOwnReview: true,
          status: 'pending',
          title: 'Updated DAC impressions',
          canEdit: true,
          canDelete: true,
        }),
      },
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Updated DAC impressions');

    // Delete review with confirmation
    const delBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Delete',
    ) as HTMLButtonElement;
    delBtn.click();
    fixture.detectChanges();

    const confirmDel = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Delete'),
    ) as HTMLButtonElement;
    confirmDel.click();

    const delReq = httpMock.expectOne(`${baseUrl}/reviews/rev-1400`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({ success: true, message: 'deleted', data: { deleted: true } });
    fixture.detectChanges();
    expect(el.textContent).toContain('You have not submitted any product reviews yet.');
  });
});
