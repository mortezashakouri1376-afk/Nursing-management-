import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().default(''),
  displayName: text('display_name').notNull().default(''),
  wardName: text('ward_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const paymentTransactions = pgTable('payment_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  firebaseUid: text('firebase_uid').notNull(),
  email: text('email').notNull().default(''),
  authority: text('authority').notNull().unique(),
  refId: text('ref_id').notNull().default(''),
  gateway: text('gateway').notNull().default('zarinpal'),
  amountToman: integer('amount_toman').notNull(),
  amountRials: integer('amount_rials').notNull(),
  status: text('status').notNull().default('pending'),
  cardPan: text('card_pan').notNull().default(''),
  sandbox: boolean('sandbox').notNull().default(false),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  verifiedAt: timestamp('verified_at'),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  firebaseUid: text('firebase_uid').notNull(),
  email: text('email').notNull().default(''),
  plan: text('plan').notNull().default('pro'),
  status: text('status').notNull().default('active'),
  source: text('source').notNull().default('zarinpal'),
  priceToman: integer('price_toman').notNull().default(250000),
  durationDays: integer('duration_days').notNull().default(30),
  transactionId: integer('transaction_id').references(() => paymentTransactions.id),
  refId: text('ref_id').notNull().default(''),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clinicalAuditLogs = pgTable('clinical_audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  firebaseUid: text('firebase_uid').notNull(),
  category: text('category').notNull(),
  specialtyId: text('specialty_id').notNull().default('cardio'),
  severity: text('severity').notNull().default('info'),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  jalaliDate: text('jalali_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  paymentTransactions: many(paymentTransactions),
  subscriptions: many(subscriptions),
  clinicalAuditLogs: many(clinicalAuditLogs),
}));

export const paymentTransactionsRelations = relations(paymentTransactions, ({ one, many }) => ({
  user: one(users, {
    fields: [paymentTransactions.userId],
    references: [users.id],
  }),
  subscriptions: many(subscriptions),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
  transaction: one(paymentTransactions, {
    fields: [subscriptions.transactionId],
    references: [paymentTransactions.id],
  }),
}));

export const clinicalAuditLogsRelations = relations(clinicalAuditLogs, ({ one }) => ({
  user: one(users, {
    fields: [clinicalAuditLogs.userId],
    references: [users.id],
  }),
}));
