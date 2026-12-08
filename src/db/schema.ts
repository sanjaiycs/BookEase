import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface BreakPeriod {
  start: string; // HH:MM
  end: string; // HH:MM
}

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    phone: text('phone').default(''),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('CUSTOMER'), // SUPER_ADMIN | BUSINESS_ADMIN | CUSTOMER
    avatarUrl: text('avatar_url').default(''),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_idx').on(table.role)]
);

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // starter | professional | business
  name: text('name').notNull(),
  tagline: text('tagline').notNull().default(''),
  description: text('description').notNull().default(''),
  priceInr: integer('price_inr').notNull(), // monthly price in INR
  maxBookingsPerMonth: integer('max_bookings_per_month'), // null = unlimited (fair-use)
  maxServices: integer('max_services'), // null = unlimited
  maxStaff: integer('max_staff'), // null = unlimited
  hasEmailNotifications: boolean('has_email_notifications').notNull().default(false),
  hasAnalytics: boolean('has_analytics').notNull().default(false),
  hasCustomBranding: boolean('has_custom_branding').notNull().default(false),
  hasPrioritySupport: boolean('has_priority_support').notNull().default(false),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const businesses = pgTable(
  'businesses',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    businessType: text('business_type').notNull().default('Salon'), // Clinic | Salon | Gym | Consultant | Other
    description: text('description').notNull().default(''),
    email: text('email').notNull(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    city: text('city').notNull().default(''),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    currency: text('currency').notNull().default('INR'),
    logoUrl: text('logo_url').default(''),
    coverUrl: text('cover_url').default(''),
    accentColor: text('accent_color').notNull().default('#4F46E5'),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | DEACTIVATED
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('businesses_status_idx').on(table.status),
    index('businesses_type_idx').on(table.businessType),
  ]
);

export const businessMembers = pgTable(
  'business_members',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    memberRole: text('member_role').notNull().default('OWNER'), // OWNER | MANAGER | STAFF
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('business_members_business_user_uidx').on(table.businessId, table.userId),
    index('business_members_user_idx').on(table.userId),
  ]
);

export const businessSettings = pgTable('business_settings', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .unique()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  minAdvanceMinutes: integer('min_advance_minutes').notNull().default(60),
  maxAdvanceDays: integer('max_advance_days').notNull().default(60),
  bookingIntervalMinutes: integer('booking_interval_minutes').notNull().default(30),
  cancellationWindowHours: integer('cancellation_window_hours').notNull().default(12),
  cancellationPolicy: text('cancellation_policy')
    .notNull()
    .default('Free cancellation up to 12 hours before your appointment.'),
  rescheduleWindowHours: integer('reschedule_window_hours').notNull().default(6),
  reschedulingPolicy: text('rescheduling_policy')
    .notNull()
    .default('Appointments may be rescheduled up to 6 hours in advance.'),
  paymentRequirement: text('payment_requirement').notNull().default('OPTIONAL'), // FULL | ADVANCE | OPTIONAL | PAY_LATER
  advancePaymentPercent: integer('advance_payment_percent').notNull().default(25),
  holdDurationMinutes: integer('hold_duration_minutes').notNull().default(15),
  autoConfirm: boolean('auto_confirm').notNull().default(true),
  customBannerText: text('custom_banner_text').default(''),
  showReviews: boolean('show_reviews').notNull().default(true),
  razorpayEnabled: boolean('razorpay_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const services = pgTable(
  'services',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('General'),
    imageUrl: text('image_url').default(''),
    durationMinutes: integer('duration_minutes').notNull().default(45),
    bufferMinutes: integer('buffer_minutes').notNull().default(15),
    priceInr: integer('price_inr').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('services_business_idx').on(table.businessId)]
);

export const staff = pgTable(
  'staff',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    roleTitle: text('role_title').notNull().default('Specialist'),
    bio: text('bio').default(''),
    avatarUrl: text('avatar_url').default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('staff_business_idx').on(table.businessId)]
);

export const staffServices = pgTable(
  'staff_services',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('staff_services_staff_service_uidx').on(table.staffId, table.serviceId),
    index('staff_services_business_idx').on(table.businessId),
  ]
);

export const workingHours = pgTable(
  'working_hours',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    staffId: integer('staff_id').references(() => staff.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(), // 0 (Sun) - 6 (Sat)
    isOpen: boolean('is_open').notNull().default(true),
    startTime: text('start_time').notNull().default('09:00'),
    endTime: text('end_time').notNull().default('18:00'),
    breaks: jsonb('breaks').$type<BreakPeriod[]>().notNull().default([]),
  },
  (table) => [index('working_hours_business_staff_idx').on(table.businessId, table.staffId)]
);

export const availabilityExceptions = pgTable(
  'availability_exceptions',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    staffId: integer('staff_id').references(() => staff.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    isClosed: boolean('is_closed').notNull().default(true),
    startTime: text('start_time'), // optional partial day override
    endTime: text('end_time'),
    reason: text('reason').notNull().default('Unavailable'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('availability_exceptions_business_date_idx').on(table.businessId, table.date),
  ]
);

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    notes: text('notes').default(''),
    totalSpentInr: integer('total_spent_inr').notNull().default(0),
    bookingsCount: integer('bookings_count').notNull().default(0),
    lastAppointmentAt: timestamp('last_appointment_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('customers_business_email_uidx').on(table.businessId, table.email),
    index('customers_business_idx').on(table.businessId),
  ]
);

export const appointments = pgTable(
  'appointments',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    referenceCode: text('reference_code').notNull().unique(),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'restrict' }),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'restrict' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerEmail: text('customer_email').notNull(),
    customerPhone: text('customer_phone').default(''),
    date: text('date').notNull(), // YYYY-MM-DD in business timezone
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    startAtUtc: timestamp('start_at_utc').notNull(),
    endAtUtc: timestamp('end_at_utc').notNull(),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    durationMinutes: integer('duration_minutes').notNull(),
    bufferMinutes: integer('buffer_minutes').notNull().default(0),
    priceInr: integer('price_inr').notNull().default(0),
    amountPaidInr: integer('amount_paid_inr').notNull().default(0),
    status: text('status').notNull().default('PENDING'), // PENDING | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW
    paymentStatus: text('payment_status').notNull().default('UNPAID'), // UNPAID | PARTIAL | PAID | REFUNDED | FAILED
    holdExpiresAt: timestamp('hold_expires_at'),
    internalNotes: text('internal_notes').default(''),
    customerNotes: text('customer_notes').default(''),
    cancelReason: text('cancel_reason').default(''),
    reminderSentAt: timestamp('reminder_sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('appointments_business_date_idx').on(table.businessId, table.date),
    index('appointments_staff_date_idx').on(table.staffId, table.date),
    index('appointments_customer_email_idx').on(table.customerEmail),
    index('appointments_status_idx').on(table.status),
  ]
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .unique()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    planId: integer('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('ACTIVE'), // TRIALING | ACTIVE | PAST_DUE | CANCELLED | EXPIRED
    trialEndsAt: timestamp('trial_ends_at'),
    currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
    currentPeriodEnd: timestamp('current_period_end').notNull(),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('subscriptions_status_idx').on(table.status)]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    appointmentId: integer('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    customerId: integer('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull().default('RAZORPAY_SANDBOX'), // RAZORPAY | RAZORPAY_SANDBOX | PAY_LATER
    razorpayOrderId: text('razorpay_order_id').unique(),
    razorpayPaymentId: text('razorpay_payment_id').unique(),
    razorpaySignature: text('razorpay_signature'),
    amountInr: integer('amount_inr').notNull(),
    currency: text('currency').notNull().default('INR'),
    paymentMode: text('payment_mode').notNull().default('FULL'), // FULL | ADVANCE | PAY_LATER | SUBSCRIPTION
    status: text('status').notNull().default('CREATED'), // CREATED | CAPTURED | FAILED | REFUNDED
    refundId: text('refund_id'),
    refundedAmountInr: integer('refunded_amount_inr').notNull().default(0),
    receiptNumber: text('receipt_number').notNull().unique(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_business_idx').on(table.businessId),
    index('payments_appointment_idx').on(table.appointmentId),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id').references(() => businesses.id, {
      onDelete: 'cascade',
    }),
    appointmentId: integer('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    recipientEmail: text('recipient_email').notNull(),
    recipientName: text('recipient_name').default(''),
    type: text('type').notNull(), // BOOKING_CONFIRMATION | BOOKING_CANCELLATION | APPOINTMENT_RESCHEDULED | APPOINTMENT_REMINDER | PAYMENT_CONFIRMATION | PAYMENT_FAILURE
    subject: text('subject').notNull(),
    htmlBody: text('html_body').notNull(),
    provider: text('provider').notNull().default('SANDBOX_OUTBOX'), // RESEND | SANDBOX_OUTBOX
    status: text('status').notNull().default('SENT'), // SENT | QUEUED | FAILED
    externalId: text('external_id'),
    errorMessage: text('error_message'),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_business_idx').on(table.businessId)]
);

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    appointmentId: integer('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    customerName: text('customer_name').notNull(),
    serviceName: text('service_name').default(''),
    rating: integer('rating').notNull().default(5),
    comment: text('comment').notNull(),
    isVisible: boolean('is_visible').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reviews_business_idx').on(table.businessId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').notNull(),
    businessId: integer('business_id').references(() => businesses.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    details: jsonb('details').$type<Record<string, unknown>>().default({}),
    ipAddress: text('ip_address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)]
);

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(businessMembers),
  appointments: many(appointments),
}));

export const businessesRelations = relations(businesses, ({ one, many }) => ({
  settings: one(businessSettings, {
    fields: [businesses.id],
    references: [businessSettings.businessId],
  }),
  subscription: one(subscriptions, {
    fields: [businesses.id],
    references: [subscriptions.businessId],
  }),
  members: many(businessMembers),
  services: many(services),
  staff: many(staff),
  workingHours: many(workingHours),
  exceptions: many(availabilityExceptions),
  customers: many(customers),
  appointments: many(appointments),
  payments: many(payments),
  reviews: many(reviews),
}));

export const businessMembersRelations = relations(businessMembers, ({ one }) => ({
  business: one(businesses, {
    fields: [businessMembers.businessId],
    references: [businesses.id],
  }),
  user: one(users, {
    fields: [businessMembers.userId],
    references: [users.id],
  }),
}));

export const servicesRelations = relations(services, ({ one, many }) => ({
  business: one(businesses, {
    fields: [services.businessId],
    references: [businesses.id],
  }),
  staffAssignments: many(staffServices),
  appointments: many(appointments),
}));

export const staffRelations = relations(staff, ({ one, many }) => ({
  business: one(businesses, {
    fields: [staff.businessId],
    references: [businesses.id],
  }),
  serviceAssignments: many(staffServices),
  workingHours: many(workingHours),
  exceptions: many(availabilityExceptions),
  appointments: many(appointments),
}));

export const staffServicesRelations = relations(staffServices, ({ one }) => ({
  staff: one(staff, {
    fields: [staffServices.staffId],
    references: [staff.id],
  }),
  service: one(services, {
    fields: [staffServices.serviceId],
    references: [services.id],
  }),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  business: one(businesses, {
    fields: [appointments.businessId],
    references: [businesses.id],
  }),
  service: one(services, {
    fields: [appointments.serviceId],
    references: [services.id],
  }),
  staff: one(staff, {
    fields: [appointments.staffId],
    references: [staff.id],
  }),
  customer: one(customers, {
    fields: [appointments.customerId],
    references: [customers.id],
  }),
  payments: many(payments),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  business: one(businesses, {
    fields: [subscriptions.businessId],
    references: [businesses.id],
  }),
  plan: one(subscriptionPlans, {
    fields: [subscriptions.planId],
    references: [subscriptionPlans.id],
  }),
}));
