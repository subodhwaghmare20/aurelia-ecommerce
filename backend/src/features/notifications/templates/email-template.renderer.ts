import { envConfig } from '../../../config/env.config';
import type { NotificationMessageClass } from '../types/notification.types';
import { BUILTIN_TEMPLATE_MAP, type NotificationTemplateSeed } from './email-template.catalog';

export interface RenderEmailTemplateInput {
  readonly templateKey: string;
  readonly recipientName?: string;
  readonly vars: Record<string, string | number | boolean | null | undefined>;
  readonly subjectOverride?: string;
  readonly titleOverride?: string;
  readonly actionUrl?: string | null;
  readonly details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
  readonly unsubscribeUrl?: string | null;
  readonly preferencesUrl?: string | null;
  readonly messageClass?: NotificationMessageClass;
}

export interface RenderedEmailContent {
  readonly subject: string;
  readonly title: string;
  readonly message: string;
  readonly html: string;
  readonly text: string;
  readonly resolvedActionUrl: string | null;
}

export function escapeHtml(raw: unknown): string {
  const str =
    typeof raw === 'string'
      ? raw
      : typeof raw === 'number' || typeof raw === 'boolean'
        ? String(raw)
        : raw === null || raw === undefined
          ? ''
          : JSON.stringify(raw);
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function sanitizeActionUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return `${envConfig.primaryFrontendUrl}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function interpolatePlain(
  template: string,
  vars: Record<string, string | number | boolean | null | undefined>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const value = vars[key];
    if (value === null || value === undefined) {
      return '';
    }
    return String(value)
      .replace(/[\r\n]+/g, ' ')
      .trim();
  });
}

function interpolateEscapedHtml(
  template: string,
  vars: Record<string, string | number | boolean | null | undefined>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const value = vars[key];
    if (value === null || value === undefined) {
      return '';
    }
    return escapeHtml(String(value));
  });
}

export function renderNotificationTemplate(
  input: RenderEmailTemplateInput,
  seedOverride?: Partial<NotificationTemplateSeed>,
): RenderedEmailContent {
  const builtin = BUILTIN_TEMPLATE_MAP.get(input.templateKey);
  const template: NotificationTemplateSeed = {
    templateKey: input.templateKey,
    eventKey: builtin?.eventKey ?? 'system.announcement',
    name: builtin?.name ?? 'Notification',
    description: builtin?.description ?? '',
    category: builtin?.category ?? 'system',
    messageClass: input.messageClass ?? builtin?.messageClass ?? 'transactional',
    entityType: builtin?.entityType ?? 'system',
    priority: builtin?.priority ?? 'normal',
    channels: builtin?.channels ?? { inApp: true, email: true },
    subjectTemplate:
      input.subjectOverride ||
      seedOverride?.subjectTemplate ||
      builtin?.subjectTemplate ||
      '{{brandName}} Notification',
    titleTemplate:
      input.titleOverride ||
      seedOverride?.titleTemplate ||
      builtin?.titleTemplate ||
      'Account Update',
    messageTemplate: builtin?.messageTemplate ?? '{{message}}',
    ctaLabel: builtin?.ctaLabel ?? 'Open Storefront',
  };

  const brandName = envConfig.businessLegalName || envConfig.appName || 'Aurelia Commerce';
  const supportEmail = envConfig.businessSupportEmail || 'support@aureliacommerce.local';
  const mergedVars: Record<string, string | number | boolean | null | undefined> = {
    brandName,
    supportEmail,
    ...input.vars,
  };

  const subject =
    interpolatePlain(template.subjectTemplate, mergedVars) || `${brandName} Notification`;
  const title = interpolatePlain(template.titleTemplate, mergedVars) || subject;
  const message = interpolatePlain(template.messageTemplate, mergedVars);
  const resolvedActionUrl = sanitizeActionUrl(input.actionUrl);
  const preferencesUrl =
    sanitizeActionUrl(input.preferencesUrl) ??
    `${envConfig.primaryFrontendUrl}/account/notifications`;
  const unsubscribeUrl = sanitizeActionUrl(input.unsubscribeUrl);

  const greetingName = input.recipientName?.trim() || 'Customer';
  const detailRows = (input.details ?? []).filter((row) => row.value.trim().length > 0);

  const detailHtml =
    detailRows.length > 0
      ? `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
          ${detailRows
            .map(
              (row) => `
                <tr>
                  <td style="padding:10px 14px;font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;width:38%;font-weight:600;">${escapeHtml(row.label)}</td>
                  <td style="padding:10px 14px;font-size:13px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(row.value)}</td>
                </tr>`,
            )
            .join('')}
        </table>
      `
      : '';

  const buttonHtml = resolvedActionUrl
    ? `
      <p style="margin:24px 0;">
        <a href="${escapeHtml(resolvedActionUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
          ${escapeHtml(template.ctaLabel)}
        </a>
      </p>
    `
    : '';

  const unsubscribeHtml =
    template.messageClass === 'marketing' && unsubscribeUrl
      ? ` · <a href="${escapeHtml(unsubscribeUrl)}" style="color:#475569;text-decoration:underline;">Unsubscribe from promotional emails</a>`
      : '';

  const classificationNote =
    template.messageClass === 'security'
      ? 'This is a mandatory security notice related to your account.'
      : template.messageClass === 'marketing'
        ? 'You received this promotional offer because marketing communications are enabled on your account.'
        : 'This is a transactional service update related to your activity.';

  const escapedTitle =
    interpolateEscapedHtml(template.titleTemplate, mergedVars) || escapeHtml(subject);
  const escapedMessage =
    interpolateEscapedHtml(template.messageTemplate, mergedVars) || escapeHtml(message);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="padding:20px 28px;background:#0f172a;color:#ffffff;">
                <div style="font-size:16px;font-weight:700;letter-spacing:0.02em;">${escapeHtml(brandName)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#0f172a;">${escapedTitle}</h1>
                <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Hi ${escapeHtml(greetingName)},</p>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0f172a;">${escapedMessage}</p>
                ${detailHtml}
                ${buttonHtml}
                <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#64748b;">
                  ${escapeHtml(classificationNote)}
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">
                <div>Need help? Contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#0f172a;">${escapeHtml(supportEmail)}</a></div>
                <div style="margin-top:6px;">
                  <a href="${escapeHtml(preferencesUrl)}" style="color:#475569;text-decoration:underline;">Manage notification preferences</a>${unsubscribeHtml}
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [`${brandName} — ${title}`, '', `Hi ${greetingName},`, '', message];
  if (detailRows.length > 0) {
    textLines.push('', ...detailRows.map((row) => `${row.label}: ${row.value}`));
  }
  if (resolvedActionUrl) {
    textLines.push('', `${template.ctaLabel}: ${resolvedActionUrl}`);
  }
  textLines.push(
    '',
    `Support: ${supportEmail}`,
    `Preferences: ${preferencesUrl}`,
    ...(unsubscribeUrl ? [`Unsubscribe: ${unsubscribeUrl}`] : []),
  );

  return {
    subject,
    title,
    message,
    html,
    text: textLines.join('\n'),
    resolvedActionUrl,
  };
}
