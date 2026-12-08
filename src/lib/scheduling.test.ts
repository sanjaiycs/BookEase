import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAvailableSlots,
  localDateTimeToUtc,
  parseTimeToMinutes,
  formatMinutesToTime,
} from './scheduling';

const baseBusinessHours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek,
  isOpen: dayOfWeek !== 0, // Closed Sunday
  startTime: '09:00',
  endTime: '17:00',
  breaks: [{ start: '13:00', end: '14:00' }],
}));

const staffA = {
  id: 1,
  name: 'Maya',
  workingHours: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    isOpen: dayOfWeek !== 0,
    startTime: '09:00',
    endTime: '17:00',
    breaks: [],
  })),
};

const staffB = {
  id: 2,
  name: 'Arjun',
  workingHours: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    isOpen: dayOfWeek >= 1 && dayOfWeek <= 5,
    startTime: '10:00',
    endTime: '15:00',
    breaks: [],
  })),
};

test('time parsing and formatting round-trip accurately', () => {
  assert.equal(parseTimeToMinutes('09:30'), 570);
  assert.equal(formatMinutesToTime(570), '09:30');
});

test('excludes lunch breaks, holidays, and respects duration + buffer time', () => {
  // 2026-12-08 is a Tuesday
  const nowUtc = localDateTimeToUtc('2026-12-07', '08:00', 'Asia/Kolkata');
  const slots = computeAvailableSlots({
    date: '2026-12-08',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 60,
    bufferMinutes: 15,
    bookingIntervalMinutes: 30,
    minAdvanceMinutes: 60,
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [],
    staffList: [staffA],
    existingBookings: [],
    preferredStaffId: 1,
  });

  const times = slots.map((s) => s.startTime);
  assert.ok(times.includes('09:00'));
  assert.ok(times.includes('12:00'));
  // 12:30 would end at 13:30, overlapping lunch break 13:00-14:00
  assert.ok(!times.includes('12:30'));
  assert.ok(!times.includes('13:00'));
  assert.ok(!times.includes('13:30'));
  assert.ok(times.includes('14:00'));
  assert.ok(times.includes('16:00'));
  // 16:30 would end at 17:30, beyond closing time 17:00
  assert.ok(!times.includes('16:30'));
});

test('prevents double bookings and accounts for buffer time on existing appointments', () => {
  const nowUtc = localDateTimeToUtc('2026-12-07', '08:00', 'Asia/Kolkata');
  const slots = computeAvailableSlots({
    date: '2026-12-08',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 45,
    bufferMinutes: 15,
    bookingIntervalMinutes: 30,
    minAdvanceMinutes: 60,
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [],
    staffList: [staffA],
    existingBookings: [
      {
        staffId: 1,
        date: '2026-12-08',
        startTime: '10:00',
        endTime: '10:45',
        bufferMinutes: 15, // blocks up to 11:00
        status: 'CONFIRMED',
      },
    ],
    preferredStaffId: 1,
  });

  const times = slots.map((s) => s.startTime);
  assert.ok(times.includes('09:00')); // 09:00-09:45 + 15m buffer = 10:00 (exact fit!)
  assert.ok(!times.includes('09:30')); // 09:30-10:15 + 15m buffer overlaps 10:00
  assert.ok(!times.includes('10:00'));
  assert.ok(!times.includes('10:30'));
  assert.ok(times.includes('11:00')); // starts right after 10:45 + 15m buffer
});

test('expired unpaid PENDING reservations automatically release their slots', () => {
  const nowUtc = localDateTimeToUtc('2026-12-08', '08:00', 'Asia/Kolkata');
  const expiredHold = new Date(nowUtc.getTime() - 5 * 60 * 1000);
  const activeHold = new Date(nowUtc.getTime() + 10 * 60 * 1000);

  const slots = computeAvailableSlots({
    date: '2026-12-08',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 30,
    bufferMinutes: 0,
    bookingIntervalMinutes: 30,
    minAdvanceMinutes: 30,
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [],
    staffList: [staffA],
    existingBookings: [
      {
        staffId: 1,
        date: '2026-12-08',
        startTime: '10:00',
        endTime: '10:30',
        bufferMinutes: 0,
        status: 'PENDING',
        holdExpiresAt: expiredHold,
      },
      {
        staffId: 1,
        date: '2026-12-08',
        startTime: '11:00',
        endTime: '11:30',
        bufferMinutes: 0,
        status: 'PENDING',
        holdExpiresAt: activeHold,
      },
    ],
    preferredStaffId: 1,
  });

  const times = slots.map((s) => s.startTime);
  assert.ok(times.includes('10:00'), 'Expired hold slot should be released');
  assert.ok(!times.includes('11:00'), 'Active hold slot should stay blocked');
});

test('any available staff mode assigns another free staff member when one is booked', () => {
  const nowUtc = localDateTimeToUtc('2026-12-07', '08:00', 'Asia/Kolkata');
  const slots = computeAvailableSlots({
    date: '2026-12-08',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 60,
    bufferMinutes: 0,
    bookingIntervalMinutes: 60,
    minAdvanceMinutes: 60,
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [],
    staffList: [staffA, staffB],
    existingBookings: [
      {
        staffId: 1,
        date: '2026-12-08',
        startTime: '10:00',
        endTime: '11:00',
        bufferMinutes: 0,
        status: 'CONFIRMED',
      },
    ],
    preferredStaffId: null,
  });

  const tenAm = slots.find((s) => s.startTime === '10:00');
  assert.ok(tenAm);
  assert.deepEqual(tenAm.availableStaffIds, [2]);
  assert.equal(tenAm.assignedStaffId, 2);
});

test('holidays and minimum advance notice block slots properly', () => {
  const nowUtc = localDateTimeToUtc('2026-12-08', '10:00', 'Asia/Kolkata');
  const holidaySlots = computeAvailableSlots({
    date: '2026-12-09',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 30,
    bufferMinutes: 0,
    bookingIntervalMinutes: 30,
    minAdvanceMinutes: 120,
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [{ date: '2026-12-09', staffId: null, isClosed: true, reason: 'Public Holiday' }],
    staffList: [staffA],
    existingBookings: [],
  });
  assert.equal(holidaySlots.length, 0);

  const sameDaySlots = computeAvailableSlots({
    date: '2026-12-08',
    timezone: 'Asia/Kolkata',
    nowUtc,
    durationMinutes: 30,
    bufferMinutes: 0,
    bookingIntervalMinutes: 30,
    minAdvanceMinutes: 120, // earliest allowed 12:00
    maxAdvanceDays: 30,
    businessHours: baseBusinessHours,
    exceptions: [],
    staffList: [staffA],
    existingBookings: [],
  });
  assert.ok(!sameDaySlots.some((s) => s.startTime < '12:00'));
  assert.ok(sameDaySlots.some((s) => s.startTime === '12:00'));
});
