export interface BreakWindow {
  start: string; // HH:MM
  end: string; // HH:MM
}

export interface ScheduleDayRule {
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  isOpen: boolean;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  breaks: BreakWindow[];
}

export interface ExceptionRule {
  date: string; // YYYY-MM-DD
  staffId: number | null;
  isClosed: boolean;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string;
}

export interface ExistingBooking {
  id?: number;
  staffId: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  bufferMinutes: number;
  status: string; // PENDING | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW
  holdExpiresAt?: Date | string | null;
}

export interface StaffCandidate {
  id: number;
  name: string;
  roleTitle?: string;
  workingHours: ScheduleDayRule[];
}

export interface SlotComputationInput {
  date: string; // YYYY-MM-DD in business timezone
  timezone: string; // e.g. 'Asia/Kolkata'
  nowUtc: Date;
  durationMinutes: number;
  bufferMinutes: number;
  bookingIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  businessHours: ScheduleDayRule[];
  exceptions: ExceptionRule[];
  staffList: StaffCandidate[];
  existingBookings: ExistingBooking[];
  preferredStaffId?: number | null;
}

export interface ComputedSlot {
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  startAtUtc: string; // ISO string
  endAtUtc: string; // ISO string
  availableStaffIds: number[];
  assignedStaffId: number;
}

const TIMEZONE_OFFSETS_MINUTES: Record<string, number> = {
  'Asia/Kolkata': 330,
  'Asia/Calcutta': 330,
  'Asia/Singapore': 480,
  'Asia/Dubai': 240,
  'Europe/London': 0,
  'America/New_York': -300,
  'America/Los_Angeles': -480,
  UTC: 0,
};

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid time format: ${hhmm}`);
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Time out of range: ${hhmm}`);
  }
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTimezoneOffsetMinutes(timezone: string, referenceDate: Date = new Date()): number {
  if (timezone in TIMEZONE_OFFSETS_MINUTES) {
    return TIMEZONE_OFFSETS_MINUTES[timezone];
  }
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(referenceDate);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour') === 24 ? 0 : get('hour'),
      get('minute'),
      get('second')
    );
    return Math.round((asUtc - referenceDate.getTime()) / 60000);
  } catch {
    return 330; // Default to IST if invalid timezone supplied
  }
}

/**
 * Converts a local date ('YYYY-MM-DD') and local time ('HH:MM') in the given IANA timezone
 * into a precise UTC Date object.
 */
export function localDateTimeToUtc(dateStr: string, timeStr: string, timezone: string): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!dateMatch) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const mins = parseTimeToMinutes(timeStr);
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;

  const naiveUtc = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0, 0));
  const offsetMinutes = getTimezoneOffsetMinutes(timezone, naiveUtc);
  return new Date(naiveUtc.getTime() - offsetMinutes * 60000);
}

/**
 * Returns dayOfWeek (0 = Sun ... 6 = Sat) for a YYYY-MM-DD calendar date.
 */
export function getDayOfWeekForDate(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return d.getUTCDay();
}

export function formatUtcToLocalDate(utcDate: Date, timezone: string): string {
  const offsetMinutes = getTimezoneOffsetMinutes(timezone, utcDate);
  const shifted = new Date(utcDate.getTime() + offsetMinutes * 60000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isBookingBlockingSlot(booking: ExistingBooking, nowUtc: Date): boolean {
  if (booking.status === 'CANCELLED' || booking.status === 'NO_SHOW') {
    return false;
  }
  if (booking.status === 'PENDING' && booking.holdExpiresAt) {
    const expiry =
      booking.holdExpiresAt instanceof Date
        ? booking.holdExpiresAt
        : new Date(booking.holdExpiresAt);
    if (!Number.isNaN(expiry.getTime()) && expiry.getTime() <= nowUtc.getTime()) {
      // Expired unpaid reservation releases its slot automatically
      return false;
    }
  }
  return true;
}

export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function getEffectiveWindowForStaff(
  date: string,
  dayOfWeek: number,
  businessHours: ScheduleDayRule[],
  staff: StaffCandidate,
  exceptions: ExceptionRule[]
): { start: number; end: number; breaks: BreakWindow[] } | null {
  const businessDay = businessHours.find((h) => h.dayOfWeek === dayOfWeek);
  const businessException = exceptions.find((e) => e.date === date && e.staffId === null);

  if (businessException) {
    if (businessException.isClosed) {
      return null;
    }
  } else if (!businessDay || !businessDay.isOpen) {
    return null;
  }

  const bizStart = parseTimeToMinutes(
    businessException?.startTime || businessDay?.startTime || '09:00'
  );
  const bizEnd = parseTimeToMinutes(
    businessException?.endTime || businessDay?.endTime || '18:00'
  );
  const bizBreaks = businessDay?.breaks || [];

  const staffException = exceptions.find((e) => e.date === date && e.staffId === staff.id);
  if (staffException && staffException.isClosed) {
    return null;
  }

  const staffDay = staff.workingHours.find((h) => h.dayOfWeek === dayOfWeek);
  if (staff.workingHours.length > 0 && !staffException) {
    if (!staffDay || !staffDay.isOpen) {
      return null;
    }
  }

  const staffStart = staffException?.startTime
    ? parseTimeToMinutes(staffException.startTime)
    : staffDay
      ? parseTimeToMinutes(staffDay.startTime)
      : bizStart;
  const staffEnd = staffException?.endTime
    ? parseTimeToMinutes(staffException.endTime)
    : staffDay
      ? parseTimeToMinutes(staffDay.endTime)
      : bizEnd;

  const effectiveStart = Math.max(bizStart, staffStart);
  const effectiveEnd = Math.min(bizEnd, staffEnd);

  if (effectiveEnd <= effectiveStart) {
    return null;
  }

  return {
    start: effectiveStart,
    end: effectiveEnd,
    breaks: [...bizBreaks, ...(staffDay?.breaks || [])],
  };
}

/**
 * Computes genuinely available, non-overlapping booking slots for a given date, service,
 * and optional staff selection.
 */
export function computeAvailableSlots(input: SlotComputationInput): ComputedSlot[] {
  const {
    date,
    timezone,
    nowUtc,
    durationMinutes,
    bufferMinutes,
    bookingIntervalMinutes,
    minAdvanceMinutes,
    maxAdvanceDays,
    businessHours,
    exceptions,
    staffList,
    existingBookings,
    preferredStaffId,
  } = input;

  if (durationMinutes <= 0 || bookingIntervalMinutes <= 0) {
    return [];
  }

  const targetStaff = preferredStaffId
    ? staffList.filter((s) => s.id === preferredStaffId)
    : staffList;

  if (targetStaff.length === 0) {
    return [];
  }

  const todayLocal = formatUtcToLocalDate(nowUtc, timezone);
  if (date < todayLocal) {
    return [];
  }

  const startOfDateUtc = localDateTimeToUtc(date, '00:00', timezone);
  const startOfTodayUtc = localDateTimeToUtc(todayLocal, '00:00', timezone);
  const daysAhead = Math.round(
    (startOfDateUtc.getTime() - startOfTodayUtc.getTime()) / (24 * 60 * 60 * 1000)
  );
  if (daysAhead < 0 || daysAhead > maxAdvanceDays) {
    return [];
  }

  const dayOfWeek = getDayOfWeekForDate(date);
  const earliestAllowedUtc = nowUtc.getTime() + minAdvanceMinutes * 60 * 1000;

  // Map startMinute -> list of available staff IDs
  const slotMap = new Map<number, number[]>();

  for (const member of targetStaff) {
    const window = getEffectiveWindowForStaff(
      date,
      dayOfWeek,
      businessHours,
      member,
      exceptions
    );
    if (!window) {
      continue;
    }

    const staffBookings = existingBookings.filter(
      (b) => b.staffId === member.id && b.date === date && isBookingBlockingSlot(b, nowUtc)
    );

    for (
      let startMin = window.start;
      startMin + durationMinutes <= window.end;
      startMin += bookingIntervalMinutes
    ) {
      const endMin = startMin + durationMinutes;
      const blockedEndMin = endMin + Math.max(0, bufferMinutes);

      // Check breaks (service itself cannot overlap a break)
      const hitsBreak = window.breaks.some((br) => {
        const brStart = parseTimeToMinutes(br.start);
        const brEnd = parseTimeToMinutes(br.end);
        return intervalsOverlap(startMin, endMin, brStart, brEnd);
      });
      if (hitsBreak) {
        continue;
      }

      // Check existing bookings including buffer windows on both sides
      const hitsBooking = staffBookings.some((b) => {
        const bStart = parseTimeToMinutes(b.startTime);
        const bEndWithBuffer = parseTimeToMinutes(b.endTime) + Math.max(0, b.bufferMinutes || 0);
        return intervalsOverlap(startMin, blockedEndMin, bStart, bEndWithBuffer);
      });
      if (hitsBooking) {
        continue;
      }

      const startAtUtc = localDateTimeToUtc(date, formatMinutesToTime(startMin), timezone);
      if (startAtUtc.getTime() < earliestAllowedUtc) {
        continue;
      }

      const existingStaffIds = slotMap.get(startMin) || [];
      existingStaffIds.push(member.id);
      slotMap.set(startMin, existingStaffIds);
    }
  }

  const sortedStarts = Array.from(slotMap.keys()).sort((a, b) => a - b);
  return sortedStarts.map((startMin) => {
    const startTime = formatMinutesToTime(startMin);
    const endTime = formatMinutesToTime(startMin + durationMinutes);
    const startAtUtc = localDateTimeToUtc(date, startTime, timezone);
    const endAtUtc = new Date(startAtUtc.getTime() + durationMinutes * 60000);
    const availableStaffIds = slotMap.get(startMin) || [];
    return {
      startTime,
      endTime,
      startAtUtc: startAtUtc.toISOString(),
      endAtUtc: endAtUtc.toISOString(),
      availableStaffIds,
      assignedStaffId: availableStaffIds[0],
    };
  });
}

export function formatTimeDisplay(hhmm: string): string {
  const mins = parseTimeToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}
