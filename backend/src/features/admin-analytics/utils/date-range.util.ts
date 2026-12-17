import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  ANALYTICS_BUSINESS_TIMEZONE,
  ANALYTICS_MAX_RANGE_DAYS,
} from '../config/analytics-rules.config';
import type {
  AnalyticsGranularity,
  DateRangeMetadataDto,
  DateRangePreset,
  ResolvedDateRange,
} from '../types/analytics.types';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

interface LocalDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

export function resolveSafeTimezone(rawTimezone?: string): string {
  const candidate = (rawTimezone ?? ANALYTICS_BUSINESS_TIMEZONE).trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

function getLocalPartsInTimezone(date: Date, timezone: string): LocalDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type)?.value;
    return found ? Number.parseInt(found, 10) : 0;
  };
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

/**
 * Converts a wall-clock date/time in an IANA timezone to the exact UTC Date instant.
 */
export function zonedWallClockToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timezone: string,
): Date {
  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  let guessMs = targetAsUtcMs;

  for (let i = 0; i < 2; i += 1) {
    const localParts = getLocalPartsInTimezone(new Date(guessMs), timezone);
    const localAsUtcMs = Date.UTC(
      localParts.year,
      localParts.month - 1,
      localParts.day,
      localParts.hour,
      localParts.minute,
      localParts.second,
      ms,
    );
    const offsetMs = localAsUtcMs - guessMs;
    guessMs = targetAsUtcMs - offsetMs;
  }

  return new Date(guessMs);
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseYmdDate(
  raw: string,
  fieldName: string,
): { year: number; month: number; day: number } {
  const trimmed = raw.trim();
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    const year = Number.parseInt(ymdMatch[1] ?? '0', 10);
    const month = Number.parseInt(ymdMatch[2] ?? '0', 10);
    const day = Number.parseInt(ymdMatch[3] ?? '0', 10);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() + 1 !== month ||
      probe.getUTCDate() !== day
    ) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid calendar date for "${fieldName}".`, [
        { field: fieldName, message: 'Expected valid YYYY-MM-DD date' },
      ]);
    }
    return { year, month, day };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid date value for "${fieldName}".`, [
      { field: fieldName, message: 'Expected valid ISO-8601 or YYYY-MM-DD date' },
    ]);
  }

  return {
    year: parsed.getUTCFullYear(),
    month: parsed.getUTCMonth() + 1,
    day: parsed.getUTCDate(),
  };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function resolveDateRange(options: {
  preset?: DateRangePreset;
  startDate?: string;
  endDate?: string;
  granularity?: AnalyticsGranularity;
  timezone?: string;
  now?: Date;
}): ResolvedDateRange {
  const timezone = resolveSafeTimezone(options.timezone);
  const now = options.now ?? new Date();
  const todayLocal = getLocalPartsInTimezone(now, timezone);

  let preset: DateRangePreset = options.preset ?? '30d';
  if ((options.startDate || options.endDate) && !options.preset) {
    preset = 'custom';
  }

  let startDate: Date;
  let endDate: Date;
  let previousStartDate: Date;
  let previousEndDate: Date;
  let label: string;

  if (preset === 'custom') {
    if (!options.startDate || !options.endDate) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Custom date range requires both "startDate" and "endDate".',
        [
          { field: 'startDate', message: 'Required for custom preset' },
          { field: 'endDate', message: 'Required for custom preset' },
        ],
      );
    }
    const startParts = parseYmdDate(options.startDate, 'startDate');
    const endParts = parseYmdDate(options.endDate, 'endDate');
    startDate = zonedWallClockToUtcDate(
      startParts.year,
      startParts.month,
      startParts.day,
      0,
      0,
      0,
      0,
      timezone,
    );
    endDate = zonedWallClockToUtcDate(
      endParts.year,
      endParts.month,
      endParts.day,
      23,
      59,
      59,
      999,
      timezone,
    );
    if (startDate.getTime() > endDate.getTime()) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        '"startDate" must be earlier than or equal to "endDate".',
        [{ field: 'startDate', message: 'startDate cannot exceed endDate' }],
      );
    }
    const durationMs = endDate.getTime() - startDate.getTime() + 1;
    const spanDays = Math.ceil(durationMs / MS_PER_DAY);
    if (spanDays > ANALYTICS_MAX_RANGE_DAYS) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Date range cannot exceed ${ANALYTICS_MAX_RANGE_DAYS} days.`,
        [
          {
            field: 'endDate',
            message: `Max allowed date span is ${ANALYTICS_MAX_RANGE_DAYS} days`,
          },
        ],
      );
    }
    previousEndDate = new Date(startDate.getTime() - 1);
    previousStartDate = new Date(previousEndDate.getTime() - durationMs + 1);
    label = `${formatYmd(startParts.year, startParts.month, startParts.day)} to ${formatYmd(
      endParts.year,
      endParts.month,
      endParts.day,
    )}`;
  } else {
    switch (preset) {
      case 'today': {
        startDate = zonedWallClockToUtcDate(
          todayLocal.year,
          todayLocal.month,
          todayLocal.day,
          0,
          0,
          0,
          0,
          timezone,
        );
        endDate = now;
        const yest = addCalendarDays(todayLocal.year, todayLocal.month, todayLocal.day, -1);
        previousStartDate = zonedWallClockToUtcDate(
          yest.year,
          yest.month,
          yest.day,
          0,
          0,
          0,
          0,
          timezone,
        );
        previousEndDate = zonedWallClockToUtcDate(
          yest.year,
          yest.month,
          yest.day,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = 'Today';
        break;
      }
      case 'yesterday': {
        const yest = addCalendarDays(todayLocal.year, todayLocal.month, todayLocal.day, -1);
        const dayBefore = addCalendarDays(todayLocal.year, todayLocal.month, todayLocal.day, -2);
        startDate = zonedWallClockToUtcDate(yest.year, yest.month, yest.day, 0, 0, 0, 0, timezone);
        endDate = zonedWallClockToUtcDate(
          yest.year,
          yest.month,
          yest.day,
          23,
          59,
          59,
          999,
          timezone,
        );
        previousStartDate = zonedWallClockToUtcDate(
          dayBefore.year,
          dayBefore.month,
          dayBefore.day,
          0,
          0,
          0,
          0,
          timezone,
        );
        previousEndDate = zonedWallClockToUtcDate(
          dayBefore.year,
          dayBefore.month,
          dayBefore.day,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = 'Yesterday';
        break;
      }
      case '7d':
      case '30d': {
        const days = preset === '7d' ? 7 : 30;
        const startCal = addCalendarDays(
          todayLocal.year,
          todayLocal.month,
          todayLocal.day,
          -(days - 1),
        );
        startDate = zonedWallClockToUtcDate(
          startCal.year,
          startCal.month,
          startCal.day,
          0,
          0,
          0,
          0,
          timezone,
        );
        endDate = zonedWallClockToUtcDate(
          todayLocal.year,
          todayLocal.month,
          todayLocal.day,
          23,
          59,
          59,
          999,
          timezone,
        );
        const prevEndCal = addCalendarDays(startCal.year, startCal.month, startCal.day, -1);
        const prevStartCal = addCalendarDays(startCal.year, startCal.month, startCal.day, -days);
        previousStartDate = zonedWallClockToUtcDate(
          prevStartCal.year,
          prevStartCal.month,
          prevStartCal.day,
          0,
          0,
          0,
          0,
          timezone,
        );
        previousEndDate = zonedWallClockToUtcDate(
          prevEndCal.year,
          prevEndCal.month,
          prevEndCal.day,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = preset === '7d' ? 'Last 7 days' : 'Last 30 days';
        break;
      }
      case 'this_month': {
        startDate = zonedWallClockToUtcDate(
          todayLocal.year,
          todayLocal.month,
          1,
          0,
          0,
          0,
          0,
          timezone,
        );
        endDate = now;
        const prevMonth = todayLocal.month === 1 ? 12 : todayLocal.month - 1;
        const prevYear = todayLocal.month === 1 ? todayLocal.year - 1 : todayLocal.year;
        const prevDays = getDaysInMonth(prevYear, prevMonth);
        previousStartDate = zonedWallClockToUtcDate(prevYear, prevMonth, 1, 0, 0, 0, 0, timezone);
        previousEndDate = zonedWallClockToUtcDate(
          prevYear,
          prevMonth,
          prevDays,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = 'This month';
        break;
      }
      case 'last_month': {
        const lastMonth = todayLocal.month === 1 ? 12 : todayLocal.month - 1;
        const lastYear = todayLocal.month === 1 ? todayLocal.year - 1 : todayLocal.year;
        const lastDays = getDaysInMonth(lastYear, lastMonth);
        startDate = zonedWallClockToUtcDate(lastYear, lastMonth, 1, 0, 0, 0, 0, timezone);
        endDate = zonedWallClockToUtcDate(lastYear, lastMonth, lastDays, 23, 59, 59, 999, timezone);

        const priorMonth = lastMonth === 1 ? 12 : lastMonth - 1;
        const priorYear = lastMonth === 1 ? lastYear - 1 : lastYear;
        const priorDays = getDaysInMonth(priorYear, priorMonth);
        previousStartDate = zonedWallClockToUtcDate(priorYear, priorMonth, 1, 0, 0, 0, 0, timezone);
        previousEndDate = zonedWallClockToUtcDate(
          priorYear,
          priorMonth,
          priorDays,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = 'Last month';
        break;
      }
      case 'this_year': {
        startDate = zonedWallClockToUtcDate(todayLocal.year, 1, 1, 0, 0, 0, 0, timezone);
        endDate = now;
        previousStartDate = zonedWallClockToUtcDate(
          todayLocal.year - 1,
          1,
          1,
          0,
          0,
          0,
          0,
          timezone,
        );
        previousEndDate = zonedWallClockToUtcDate(
          todayLocal.year - 1,
          12,
          31,
          23,
          59,
          59,
          999,
          timezone,
        );
        label = 'This year';
        break;
      }
    }
  }

  const spanDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime() + 1) / MS_PER_DAY),
  );
  const autoGranularity: AnalyticsGranularity =
    spanDays <= 2 ? 'hour' : spanDays > 90 ? 'month' : 'day';
  const granularity = options.granularity ?? autoGranularity;

  return {
    preset,
    startDate,
    endDate,
    previousStartDate,
    previousEndDate,
    timezone,
    granularity,
    spanDays,
    label,
  };
}

export function serializeDateRange(range: ResolvedDateRange): DateRangeMetadataDto {
  return {
    preset: range.preset,
    startDate: range.startDate.toISOString(),
    endDate: range.endDate.toISOString(),
    previousStartDate: range.previousStartDate.toISOString(),
    previousEndDate: range.previousEndDate.toISOString(),
    timezone: range.timezone,
    granularity: range.granularity,
    spanDays: range.spanDays,
    label: range.label,
  };
}

export function getMongoDateBucketFormat(granularity: AnalyticsGranularity): string {
  switch (granularity) {
    case 'hour':
      return '%Y-%m-%d %H:00';
    case 'month':
      return '%Y-%m';
    case 'day':
    default:
      return '%Y-%m-%d';
  }
}

export function generateDateBucketSeries(
  range: ResolvedDateRange,
): { readonly bucket: string; readonly label: string }[] {
  const results: { bucket: string; label: string }[] = [];
  const seen = new Set<string>();
  const startMs = range.startDate.getTime();
  const endMs = range.endDate.getTime();

  if (range.granularity === 'hour') {
    const stepMs = MS_PER_HOUR;
    for (let cursor = startMs; cursor <= endMs && results.length < 72; cursor += stepMs) {
      const parts = getLocalPartsInTimezone(new Date(cursor), range.timezone);
      const bucket = `${formatYmd(parts.year, parts.month, parts.day)} ${String(parts.hour).padStart(2, '0')}:00`;
      if (!seen.has(bucket)) {
        seen.add(bucket);
        results.push({
          bucket,
          label: `${String(parts.hour).padStart(2, '0')}:00`,
        });
      }
    }
    return results;
  }

  if (range.granularity === 'month') {
    const startParts = getLocalPartsInTimezone(range.startDate, range.timezone);
    const endParts = getLocalPartsInTimezone(range.endDate, range.timezone);
    let y = startParts.year;
    let m = startParts.month;
    while (
      (y < endParts.year || (y === endParts.year && m <= endParts.month)) &&
      results.length < 36
    ) {
      const bucket = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
        new Date(Date.UTC(y, m - 1, 1)),
      );
      results.push({ bucket, label });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return results;
  }

  for (
    let cursor = startMs;
    cursor <= endMs + MS_PER_DAY / 2 && results.length < 400;
    cursor += MS_PER_DAY
  ) {
    const clamped = new Date(Math.min(cursor, endMs));
    const parts = getLocalPartsInTimezone(clamped, range.timezone);
    const bucket = formatYmd(parts.year, parts.month, parts.day);
    if (!seen.has(bucket)) {
      seen.add(bucket);
      const label = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
      results.push({ bucket, label });
    }
  }

  return results;
}
