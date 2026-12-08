import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appointments,
  auditLogs,
  availabilityExceptions,
  businessMembers,
  businessSettings,
  businesses,
  customers,
  notifications,
  payments,
  reviews,
  services,
  staff,
  staffServices,
  subscriptionPlans,
  subscriptions,
  users,
  workingHours,
} from './schema.ts';
import { hashPassword } from '../lib/security.ts';
import { localDateTimeToUtc } from '../lib/scheduling.ts';
import { buildTransactionalEmail } from '../lib/emailTemplates.ts';

let seedPromise: Promise<void> | null = null;
let seededFlag = false;

function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function ensureSeeded(): Promise<void> {
  if (seededFlag) return;
  if (!seedPromise) {
    seedPromise = runSeedIfEmpty()
      .then(() => {
        seededFlag = true;
      })
      .catch((err) => {
        seedPromise = null;
        throw err;
      });
  }
  return seedPromise;
}

export async function runSeedIfEmpty(): Promise<void> {
  const existingPlans = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(subscriptionPlans);
  if ((existingPlans[0]?.count ?? 0) > 0) {
    return;
  }

  console.log('Seeding BookEase initial multi-tenant demo dataset...');

  // 1. Subscription Plans
  const insertedPlans = await db
    .insert(subscriptionPlans)
    .values([
      {
        slug: 'starter',
        name: 'Starter',
        tagline: 'For solo practitioners & new studios',
        description: 'Everything an independent provider needs to accept online appointments.',
        priceInr: 999,
        maxBookingsPerMonth: 50,
        maxServices: 3,
        maxStaff: 1,
        hasEmailNotifications: false,
        hasAnalytics: false,
        hasCustomBranding: false,
        hasPrioritySupport: false,
        features: [
          'Up to 50 bookings / month',
          'Up to 3 active services',
          '1 staff calendar',
          'Branded public booking link',
          'Razorpay & Pay Later support',
        ],
        sortOrder: 1,
      },
      {
        slug: 'professional',
        name: 'Professional',
        tagline: 'For growing salons, clinics & gyms',
        description: 'Automated reminders, multi-staff scheduling, and revenue analytics.',
        priceInr: 2999,
        maxBookingsPerMonth: 500,
        maxServices: null,
        maxStaff: 10,
        hasEmailNotifications: true,
        hasAnalytics: true,
        hasCustomBranding: false,
        hasPrioritySupport: false,
        features: [
          'Up to 500 bookings / month',
          'Unlimited services',
          'Up to 10 staff members',
          'Transactional email notifications',
          'Revenue & booking analytics',
        ],
        sortOrder: 2,
      },
      {
        slug: 'business',
        name: 'Business',
        tagline: 'For high-volume multi-specialist practices',
        description: 'Fair-use unlimited bookings, custom branding, and priority support.',
        priceInr: 6999,
        maxBookingsPerMonth: null,
        maxServices: null,
        maxStaff: null,
        hasEmailNotifications: true,
        hasAnalytics: true,
        hasCustomBranding: true,
        hasPrioritySupport: true,
        features: [
          'Unlimited bookings (fair-use policy)',
          'Unlimited services & categories',
          'Unlimited staff schedules',
          'Advanced analytics & exports',
          'Custom branding & priority support',
        ],
        sortOrder: 3,
      },
    ])
    .returning();

  const starterPlan = insertedPlans.find((p) => p.slug === 'starter')!;
  const proPlan = insertedPlans.find((p) => p.slug === 'professional')!;
  const bizPlan = insertedPlans.find((p) => p.slug === 'business')!;

  // 2. Demo Users (all share demo password BookEase@2026 for easy testing; Google Sign-In also supported)
  const demoPassHash = hashPassword('BookEase@2026');
  const insertedUsers = await db
    .insert(users)
    .values([
      {
        uid: 'local:super-admin',
        email: 'admin@bookease.app',
        name: 'Aarav Kulkarni',
        phone: '+91 98200 10001',
        passwordHash: demoPassHash,
        role: 'SUPER_ADMIN',
      },
      {
        uid: 'local:urban-salon-owner',
        email: 'owner@urbansalon.in',
        name: 'Maya Nair',
        phone: '+91 98450 22110',
        passwordHash: demoPassHash,
        role: 'BUSINESS_ADMIN',
        avatarUrl: '/src/assets/images/staff_stylist_maya_1796617325309.jpg',
      },
      {
        uid: 'local:meridian-owner',
        email: 'dr.arjun@meridianclinic.in',
        name: 'Dr. Arjun Mehta',
        phone: '+91 98201 33445',
        passwordHash: demoPassHash,
        role: 'BUSINESS_ADMIN',
        avatarUrl: '/src/assets/images/staff_doctor_arjun_1796617326285.jpg',
      },
      {
        uid: 'local:apex-owner',
        email: 'vikram@apexstudio.in',
        name: 'Vikram Joshi',
        phone: '+91 98490 55441',
        passwordHash: demoPassHash,
        role: 'BUSINESS_ADMIN',
      },
      {
        uid: 'local:customer-priya',
        email: 'priya.sharma@example.com',
        name: 'Priya Sharma',
        phone: '+91 98801 77621',
        passwordHash: demoPassHash,
        role: 'CUSTOMER',
      },
    ])
    .returning();

  const superAdmin = insertedUsers[0];
  const urbanOwner = insertedUsers[1];
  const meridianOwner = insertedUsers[2];
  const apexOwner = insertedUsers[3];
  const customerUser = insertedUsers[4];

  // 3. Businesses
  const insertedBusinesses = await db
    .insert(businesses)
    .values([
      {
        slug: 'urban-salon',
        name: 'Urban Salon & Studio',
        businessType: 'Salon',
        description:
          'Architectural hair design, botanical scalp care, and unhurried styling in Indiranagar. Every appointment includes a tailored consultation.',
        email: 'concierge@urbansalon.in',
        phone: '+91 80 4123 8900',
        address: '100 Feet Road, HAL 2nd Stage, Indiranagar',
        city: 'Bengaluru',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        coverUrl: '/src/assets/images/hero_salon_studio_1796617323951.jpg',
        accentColor: '#4F46E5',
        status: 'ACTIVE',
        onboardingCompleted: true,
      },
      {
        slug: 'meridian-clinic',
        name: 'Meridian Health Clinic',
        businessType: 'Clinic',
        description:
          'Evidence-based preventive medicine and specialist dermatology with transparent scheduling and zero waiting-room friction.',
        email: 'care@meridianclinic.in',
        phone: '+91 22 6741 2200',
        address: 'Pali Hill, Bandra West',
        city: 'Mumbai',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        coverUrl: '/src/assets/images/business_clinic_space_1796617324422.jpg',
        accentColor: '#4F46E5',
        status: 'ACTIVE',
        onboardingCompleted: true,
      },
      {
        slug: 'apex-studio',
        name: 'Apex Performance Studio',
        businessType: 'Gym',
        description:
          'Private Reformer Pilates, biomechanical mobility assessments, and strength coaching tailored for longevity and sport.',
        email: 'train@apexstudio.in',
        phone: '+91 40 2355 9100',
        address: 'Road No. 36, Jubilee Hills',
        city: 'Hyderabad',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        coverUrl: '/src/assets/images/business_gym_studio_1796617326145.jpg',
        accentColor: '#4F46E5',
        status: 'ACTIVE',
        onboardingCompleted: true,
      },
    ])
    .returning();

  const urbanSalon = insertedBusinesses[0];
  const meridianClinic = insertedBusinesses[1];
  const apexStudio = insertedBusinesses[2];

  // Memberships
  await db.insert(businessMembers).values([
    { businessId: urbanSalon.id, userId: urbanOwner.id, memberRole: 'OWNER' },
    { businessId: meridianClinic.id, userId: meridianOwner.id, memberRole: 'OWNER' },
    { businessId: apexStudio.id, userId: apexOwner.id, memberRole: 'OWNER' },
  ]);

  // Settings
  await db.insert(businessSettings).values([
    {
      businessId: urbanSalon.id,
      minAdvanceMinutes: 30,
      maxAdvanceDays: 45,
      bookingIntervalMinutes: 30,
      cancellationWindowHours: 12,
      cancellationPolicy: 'Free cancellation up to 12 hours before your appointment.',
      rescheduleWindowHours: 6,
      reschedulingPolicy: 'Reschedule once free of charge up to 6 hours prior.',
      paymentRequirement: 'OPTIONAL',
      advancePaymentPercent: 30,
      holdDurationMinutes: 15,
      autoConfirm: true,
      customBannerText: 'Complimentary herbal tea & scalp analysis with every hair appointment.',
      showReviews: true,
      razorpayEnabled: true,
    },
    {
      businessId: meridianClinic.id,
      minAdvanceMinutes: 60,
      maxAdvanceDays: 60,
      bookingIntervalMinutes: 30,
      cancellationWindowHours: 24,
      cancellationPolicy: 'Cancel or reschedule up to 24 hours before your consultation.',
      rescheduleWindowHours: 12,
      reschedulingPolicy: 'Rescheduling available up to 12 hours prior.',
      paymentRequirement: 'FULL',
      advancePaymentPercent: 100,
      holdDurationMinutes: 15,
      autoConfirm: true,
      customBannerText: 'Bring recent lab reports for preventive wellness consultations.',
      showReviews: true,
      razorpayEnabled: true,
    },
    {
      businessId: apexStudio.id,
      minAdvanceMinutes: 60,
      maxAdvanceDays: 30,
      bookingIntervalMinutes: 30,
      cancellationWindowHours: 12,
      cancellationPolicy: 'Please cancel at least 12 hours ahead so another athlete can book.',
      rescheduleWindowHours: 6,
      reschedulingPolicy: 'Free rescheduling up to 6 hours before your session.',
      paymentRequirement: 'ADVANCE',
      advancePaymentPercent: 25,
      holdDurationMinutes: 15,
      autoConfirm: true,
      customBannerText: 'Grip socks provided on-site for all Reformer Pilates sessions.',
      showReviews: true,
      razorpayEnabled: true,
    },
  ]);

  // Subscriptions
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const insertedSubs = await db
    .insert(subscriptions)
    .values([
      {
        businessId: urbanSalon.id,
        planId: proPlan.id,
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: nextMonth,
      },
      {
        businessId: meridianClinic.id,
        planId: bizPlan.id,
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: nextMonth,
      },
      {
        businessId: apexStudio.id,
        planId: starterPlan.id,
        status: 'TRIALING',
        trialEndsAt: trialEnd,
        currentPeriodStart: now,
        currentPeriodEnd: nextMonth,
      },
    ])
    .returning();

  // Working hours for all 3 businesses (Mon-Sat open, Sun closed for Clinic/Gym; Salon open Tue-Sun)
  for (const biz of insertedBusinesses) {
    const days = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      businessId: biz.id,
      staffId: null,
      dayOfWeek,
      isOpen: biz.id === urbanSalon.id ? true : dayOfWeek !== 0,
      startTime: '09:00',
      endTime: '19:00',
      breaks: [{ start: '13:30', end: '14:15' }],
    }));
    await db.insert(workingHours).values(days);
  }

  // Holiday exception (upcoming holiday 18 days out for Urban Salon)
  await db.insert(availabilityExceptions).values([
    {
      businessId: urbanSalon.id,
      staffId: null,
      date: dateOffset(18),
      isClosed: true,
      reason: 'Studio Team Training Day',
    },
  ]);

  // Services
  const urbanServices = await db
    .insert(services)
    .values([
      {
        businessId: urbanSalon.id,
        name: 'Signature Haircut & Styling',
        description: 'Bespoke precision cut, clarifying wash, scalp massage, and architectural blowout.',
        category: 'Hair Design',
        durationMinutes: 45,
        bufferMinutes: 15,
        priceInr: 1200,
      },
      {
        businessId: urbanSalon.id,
        name: 'Botanical Scalp Therapy',
        description: 'Micro-mist hydration and rosemary-cedarwood lymphatic treatment to restore balance.',
        category: 'Scalp & Rituals',
        durationMinutes: 60,
        bufferMinutes: 15,
        priceInr: 2400,
      },
      {
        businessId: urbanSalon.id,
        name: 'Express Blowout & Gloss',
        description: 'Luminous shine glaze and brush finish designed for events and meetings.',
        category: 'Styling',
        durationMinutes: 30,
        bufferMinutes: 10,
        priceInr: 900,
      },
      {
        businessId: urbanSalon.id,
        name: 'Global Color & Bond Repair',
        description: 'Ammonia-free dimensional color paired with peptide bond reconstruction.',
        category: 'Color',
        durationMinutes: 90,
        bufferMinutes: 15,
        priceInr: 4800,
      },
    ])
    .returning();

  const meridianServices = await db
    .insert(services)
    .values([
      {
        businessId: meridianClinic.id,
        name: 'Preventive Health Consultation',
        description: 'Comprehensive 30-minute physician consultation covering biomarkers and care plan.',
        category: 'General Medicine',
        durationMinutes: 30,
        bufferMinutes: 10,
        priceInr: 1500,
      },
      {
        businessId: meridianClinic.id,
        name: 'Dermatology & Skin Assessment',
        description: 'Dermoscopy evaluation and evidence-based medical skincare regimen.',
        category: 'Dermatology',
        durationMinutes: 45,
        bufferMinutes: 15,
        priceInr: 2200,
      },
      {
        businessId: meridianClinic.id,
        name: 'Follow-Up Review',
        description: 'Lab result walkthrough and prescription adjustment.',
        category: 'General Medicine',
        durationMinutes: 20,
        bufferMinutes: 10,
        priceInr: 800,
      },
    ])
    .returning();

  const apexServices = await db
    .insert(services)
    .values([
      {
        businessId: apexStudio.id,
        name: '1-on-1 Reformer Pilates',
        description: 'Private 60-minute reformer session focused on core stability and posture.',
        category: 'Pilates',
        durationMinutes: 60,
        bufferMinutes: 15,
        priceInr: 1800,
      },
      {
        businessId: apexStudio.id,
        name: 'Mobility & Gait Assessment',
        description: 'Joint range-of-motion screening and custom corrective programming.',
        category: 'Assessment',
        durationMinutes: 45,
        bufferMinutes: 15,
        priceInr: 1500,
      },
    ])
    .returning();

  // Staff
  const urbanStaff = await db
    .insert(staff)
    .values([
      {
        businessId: urbanSalon.id,
        userId: urbanOwner.id,
        name: 'Maya Nair',
        email: 'maya@urbansalon.in',
        phone: '+91 98450 22110',
        roleTitle: 'Creative Director',
        bio: '11 years specializing in low-maintenance architectural cuts and scalp wellness.',
        avatarUrl: '/src/assets/images/staff_stylist_maya_1796617325309.jpg',
      },
      {
        businessId: urbanSalon.id,
        name: 'Rohan Deshmukh',
        email: 'rohan@urbansalon.in',
        phone: '+91 98450 22111',
        roleTitle: 'Senior Colorist',
        bio: 'Dimensional color specialist trained in Milan and Mumbai.',
      },
      {
        businessId: urbanSalon.id,
        name: 'Ananya Rao',
        email: 'ananya@urbansalon.in',
        phone: '+91 98450 22112',
        roleTitle: 'Scalp & Styling Specialist',
        bio: 'Certified trichology therapist focused on holistic scalp rituals.',
      },
    ])
    .returning();

  const meridianStaff = await db
    .insert(staff)
    .values([
      {
        businessId: meridianClinic.id,
        userId: meridianOwner.id,
        name: 'Dr. Arjun Mehta',
        email: 'dr.arjun@meridianclinic.in',
        phone: '+91 98201 33445',
        roleTitle: 'Lead Physician (MD)',
        bio: 'Internal medicine specialist focused on metabolic and preventive healthcare.',
        avatarUrl: '/src/assets/images/staff_doctor_arjun_1796617326285.jpg',
      },
      {
        businessId: meridianClinic.id,
        name: 'Dr. Kavita Iyer',
        email: 'dr.kavita@meridianclinic.in',
        phone: '+91 98201 33446',
        roleTitle: 'Consultant Dermatologist',
        bio: 'Clinical dermatology and non-invasive skin barrier restoration.',
      },
    ])
    .returning();

  const apexStaff = await db
    .insert(staff)
    .values([
      {
        businessId: apexStudio.id,
        userId: apexOwner.id,
        name: 'Vikram Joshi',
        email: 'vikram@apexstudio.in',
        phone: '+91 98490 55441',
        roleTitle: 'Head Performance Coach',
        bio: 'CSCS & STOTT Pilates instructor working with runners and founders.',
      },
    ])
    .returning();

  // Assign staff to services
  const assignments = [
    // Urban Salon
    ...urbanServices.map((s) => ({ businessId: urbanSalon.id, staffId: urbanStaff[0].id, serviceId: s.id })),
    { businessId: urbanSalon.id, staffId: urbanStaff[1].id, serviceId: urbanServices[0].id },
    { businessId: urbanSalon.id, staffId: urbanStaff[1].id, serviceId: urbanServices[3].id },
    { businessId: urbanSalon.id, staffId: urbanStaff[2].id, serviceId: urbanServices[1].id },
    { businessId: urbanSalon.id, staffId: urbanStaff[2].id, serviceId: urbanServices[2].id },
    // Meridian Clinic
    { businessId: meridianClinic.id, staffId: meridianStaff[0].id, serviceId: meridianServices[0].id },
    { businessId: meridianClinic.id, staffId: meridianStaff[0].id, serviceId: meridianServices[2].id },
    { businessId: meridianClinic.id, staffId: meridianStaff[1].id, serviceId: meridianServices[1].id },
    // Apex Studio
    ...apexServices.map((s) => ({ businessId: apexStudio.id, staffId: apexStaff[0].id, serviceId: s.id })),
  ];
  await db.insert(staffServices).values(assignments);

  // Customers for Urban Salon
  const urbanCustomers = await db
    .insert(customers)
    .values([
      {
        businessId: urbanSalon.id,
        userId: customerUser.id,
        name: 'Priya Sharma',
        email: 'priya.sharma@example.com',
        phone: '+91 98801 77621',
        notes: 'Prefers sulfate-free botanical cleanser and morning slots.',
        totalSpentInr: 4800,
        bookingsCount: 3,
        lastAppointmentAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      },
      {
        businessId: urbanSalon.id,
        name: 'Siddharth Verma',
        email: 'siddharth.v@example.com',
        phone: '+91 99001 44520',
        notes: 'Regular haircut every 5 weeks.',
        totalSpentInr: 2400,
        bookingsCount: 2,
        lastAppointmentAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      },
      {
        businessId: urbanSalon.id,
        name: 'Meera Krishnan',
        email: 'meera.k@example.com',
        phone: '+91 98455 11290',
        notes: 'Sensitive scalp; use botanical mist.',
        totalSpentInr: 7200,
        bookingsCount: 2,
        lastAppointmentAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
      },
      {
        businessId: urbanSalon.id,
        name: 'Kabir Malhotra',
        email: 'kabir.m@example.com',
        phone: '+91 98860 99812',
        notes: 'Booked express styling ahead of conference.',
        totalSpentInr: 900,
        bookingsCount: 1,
        lastAppointmentAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      },
    ])
    .returning();

  const meridianCustomers = await db
    .insert(customers)
    .values([
      {
        businessId: meridianClinic.id,
        userId: customerUser.id,
        name: 'Priya Sharma',
        email: 'priya.sharma@example.com',
        phone: '+91 98801 77621',
        notes: 'Annual preventive checkup patient.',
        totalSpentInr: 1500,
        bookingsCount: 1,
        lastAppointmentAt: now,
      },
    ])
    .returning();

  // Seed realistic appointments across past 6 days, today, and upcoming days for rich dashboards & calendar
  const apptSeeds = [
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB1-9042',
      serviceId: urbanServices[0].id,
      staffId: urbanStaff[0].id,
      customerId: urbanCustomers[0].id,
      userId: customerUser.id,
      customerName: urbanCustomers[0].name,
      customerEmail: urbanCustomers[0].email,
      customerPhone: urbanCustomers[0].phone,
      date: dateOffset(0),
      startTime: '10:00',
      endTime: '10:45',
      durationMinutes: 45,
      bufferMinutes: 15,
      priceInr: 1200,
      amountPaidInr: 1200,
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      internalNotes: 'Returning client — prepare organic scalp oil.',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB2-3318',
      serviceId: urbanServices[1].id,
      staffId: urbanStaff[2].id,
      customerId: urbanCustomers[2].id,
      userId: null,
      customerName: urbanCustomers[2].name,
      customerEmail: urbanCustomers[2].email,
      customerPhone: urbanCustomers[2].phone,
      date: dateOffset(0),
      startTime: '11:30',
      endTime: '12:30',
      durationMinutes: 60,
      bufferMinutes: 15,
      priceInr: 2400,
      amountPaidInr: 2400,
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      internalNotes: 'Requested quiet room.',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB3-7741',
      serviceId: urbanServices[3].id,
      staffId: urbanStaff[1].id,
      customerId: urbanCustomers[1].id,
      userId: null,
      customerName: urbanCustomers[1].name,
      customerEmail: urbanCustomers[1].email,
      customerPhone: urbanCustomers[1].phone,
      date: dateOffset(1),
      startTime: '14:30',
      endTime: '16:00',
      durationMinutes: 90,
      bufferMinutes: 15,
      priceInr: 4800,
      amountPaidInr: 1440,
      status: 'PENDING',
      paymentStatus: 'PARTIAL',
      internalNotes: '30% advance paid via Razorpay.',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB4-6120',
      serviceId: urbanServices[2].id,
      staffId: urbanStaff[0].id,
      customerId: urbanCustomers[0].id,
      userId: customerUser.id,
      customerName: urbanCustomers[0].name,
      customerEmail: urbanCustomers[0].email,
      customerPhone: urbanCustomers[0].phone,
      date: dateOffset(2),
      startTime: '15:00',
      endTime: '15:30',
      durationMinutes: 30,
      bufferMinutes: 10,
      priceInr: 900,
      amountPaidInr: 900,
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      internalNotes: '',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB5-1190',
      serviceId: urbanServices[0].id,
      staffId: urbanStaff[0].id,
      customerId: urbanCustomers[1].id,
      userId: null,
      customerName: urbanCustomers[1].name,
      customerEmail: urbanCustomers[1].email,
      customerPhone: urbanCustomers[1].phone,
      date: dateOffset(-1),
      startTime: '10:30',
      endTime: '11:15',
      durationMinutes: 45,
      bufferMinutes: 15,
      priceInr: 1200,
      amountPaidInr: 1200,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      internalNotes: 'Completed on time.',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB6-5504',
      serviceId: urbanServices[1].id,
      staffId: urbanStaff[2].id,
      customerId: urbanCustomers[0].id,
      userId: customerUser.id,
      customerName: urbanCustomers[0].name,
      customerEmail: urbanCustomers[0].email,
      customerPhone: urbanCustomers[0].phone,
      date: dateOffset(-2),
      startTime: '16:00',
      endTime: '17:00',
      durationMinutes: 60,
      bufferMinutes: 15,
      priceInr: 2400,
      amountPaidInr: 2400,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      internalNotes: '',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB7-8821',
      serviceId: urbanServices[2].id,
      staffId: urbanStaff[2].id,
      customerId: urbanCustomers[3].id,
      userId: null,
      customerName: urbanCustomers[3].name,
      customerEmail: urbanCustomers[3].email,
      customerPhone: urbanCustomers[3].phone,
      date: dateOffset(-3),
      startTime: '11:00',
      endTime: '11:30',
      durationMinutes: 30,
      bufferMinutes: 10,
      priceInr: 900,
      amountPaidInr: 0,
      status: 'CANCELLED',
      paymentStatus: 'REFUNDED',
      cancelReason: 'Flight delayed',
      internalNotes: 'Cancelled within policy window.',
    },
    {
      businessId: urbanSalon.id,
      referenceCode: 'BK-URB8-4410',
      serviceId: urbanServices[3].id,
      staffId: urbanStaff[1].id,
      customerId: urbanCustomers[2].id,
      userId: null,
      customerName: urbanCustomers[2].name,
      customerEmail: urbanCustomers[2].email,
      customerPhone: urbanCustomers[2].phone,
      date: dateOffset(-4),
      startTime: '14:30',
      endTime: '16:00',
      durationMinutes: 90,
      bufferMinutes: 15,
      priceInr: 4800,
      amountPaidInr: 4800,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      internalNotes: '',
    },
    {
      businessId: meridianClinic.id,
      referenceCode: 'BK-MRD1-2091',
      serviceId: meridianServices[0].id,
      staffId: meridianStaff[0].id,
      customerId: meridianCustomers[0].id,
      userId: customerUser.id,
      customerName: meridianCustomers[0].name,
      customerEmail: meridianCustomers[0].email,
      customerPhone: meridianCustomers[0].phone,
      date: dateOffset(1),
      startTime: '10:30',
      endTime: '11:00',
      durationMinutes: 30,
      bufferMinutes: 10,
      priceInr: 1500,
      amountPaidInr: 1500,
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      internalNotes: 'Annual preventive checkup.',
    },
  ];

  const insertedAppts = await db
    .insert(appointments)
    .values(
      apptSeeds.map((a) => ({
        ...a,
        startAtUtc: localDateTimeToUtc(a.date, a.startTime, 'Asia/Kolkata'),
        endAtUtc: localDateTimeToUtc(a.date, a.endTime, 'Asia/Kolkata'),
        timezone: 'Asia/Kolkata',
      }))
    )
    .returning();

  // Payments
  await db.insert(payments).values([
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[0].id,
      customerId: urbanCustomers[0].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb1',
      razorpayPaymentId: 'pay_seed_urb1',
      amountInr: 1200,
      paymentMode: 'FULL',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261206-URB1',
    },
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[1].id,
      customerId: urbanCustomers[2].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb2',
      razorpayPaymentId: 'pay_seed_urb2',
      amountInr: 2400,
      paymentMode: 'FULL',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261206-URB2',
    },
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[2].id,
      customerId: urbanCustomers[1].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb3',
      razorpayPaymentId: 'pay_seed_urb3',
      amountInr: 1440,
      paymentMode: 'ADVANCE',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261206-URB3',
    },
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[4].id,
      customerId: urbanCustomers[1].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb5',
      razorpayPaymentId: 'pay_seed_urb5',
      amountInr: 1200,
      paymentMode: 'FULL',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261205-URB5',
    },
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[5].id,
      customerId: urbanCustomers[0].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb6',
      razorpayPaymentId: 'pay_seed_urb6',
      amountInr: 2400,
      paymentMode: 'FULL',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261204-URB6',
    },
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[7].id,
      customerId: urbanCustomers[2].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_seed_urb8',
      razorpayPaymentId: 'pay_seed_urb8',
      amountInr: 4800,
      paymentMode: 'FULL',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261202-URB8',
    },
    {
      businessId: urbanSalon.id,
      subscriptionId: insertedSubs[0].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_sub_urb_pro',
      razorpayPaymentId: 'pay_sub_urb_pro',
      amountInr: 2999,
      paymentMode: 'SUBSCRIPTION',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261201-SUB1',
    },
    {
      businessId: meridianClinic.id,
      subscriptionId: insertedSubs[1].id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: 'order_sub_mrd_biz',
      razorpayPaymentId: 'pay_sub_mrd_biz',
      amountInr: 6999,
      paymentMode: 'SUBSCRIPTION',
      status: 'CAPTURED',
      receiptNumber: 'RCP-20261201-SUB2',
    },
  ]);

  // Reviews
  await db.insert(reviews).values([
    {
      businessId: urbanSalon.id,
      customerName: 'Priya Sharma',
      serviceName: 'Botanical Scalp Therapy',
      rating: 5,
      comment:
        'Booked online in under a minute. Maya started right on schedule and the botanical ritual was deeply restorative.',
    },
    {
      businessId: urbanSalon.id,
      customerName: 'Siddharth Verma',
      serviceName: 'Signature Haircut & Styling',
      rating: 5,
      comment:
        'Zero waiting time, instant confirmation email, and the cleanest studio in Indiranagar.',
    },
    {
      businessId: meridianClinic.id,
      customerName: 'Anjali Deshpande',
      serviceName: 'Preventive Health Consultation',
      rating: 5,
      comment:
        'Dr. Mehta spent a full 30 minutes reviewing every marker without rushing. Seamless booking experience.',
    },
    {
      businessId: apexStudio.id,
      customerName: 'Karthik Reddy',
      serviceName: '1-on-1 Reformer Pilates',
      rating: 5,
      comment:
        'Easy rescheduling when travel came up and genuinely personalized coaching.',
    },
  ]);

  // Sample Transactional Email Notification Log
  const sampleEmail = buildTransactionalEmail({
    type: 'BOOKING_CONFIRMATION',
    businessName: urbanSalon.name,
    businessEmail: urbanSalon.email,
    businessPhone: urbanSalon.phone,
    businessAddress: `${urbanSalon.address}, ${urbanSalon.city}`,
    accentColor: urbanSalon.accentColor,
    customerName: 'Priya Sharma',
    serviceName: 'Signature Haircut & Styling',
    staffName: 'Maya Nair',
    date: dateOffset(0),
    startTime: '10:00',
    endTime: '10:45',
    timezone: 'Asia/Kolkata',
    referenceCode: 'BK-URB1-9042',
    amountInr: 1200,
    receiptNumber: 'RCP-20261206-URB1',
  });

  await db.insert(notifications).values([
    {
      businessId: urbanSalon.id,
      appointmentId: insertedAppts[0].id,
      recipientEmail: 'priya.sharma@example.com',
      recipientName: 'Priya Sharma',
      type: 'BOOKING_CONFIRMATION',
      subject: sampleEmail.subject,
      htmlBody: sampleEmail.html,
      provider: 'SANDBOX_OUTBOX',
      status: 'SENT',
    },
  ]);

  // Audit Log
  await db.insert(auditLogs).values([
    {
      actorUserId: superAdmin.id,
      actorEmail: superAdmin.email,
      businessId: urbanSalon.id,
      action: 'TENANT_PROVISIONED',
      entityType: 'business',
      entityId: String(urbanSalon.id),
      details: { slug: urbanSalon.slug, plan: 'professional' },
    },
  ]);

  // Ensure owner user role is synced
  await db.update(users).set({ updatedAt: new Date() }).where(eq(users.id, superAdmin.id));
}

// Allow standalone CLI execution: npx tsx src/db/seed.ts
if (process.argv[1]?.endsWith('seed.ts')) {
  runSeedIfEmpty()
    .then(() => {
      console.log('BookEase seed complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
