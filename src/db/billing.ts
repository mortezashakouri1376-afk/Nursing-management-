import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import {
  clinicalAuditLogs,
  paymentTransactions,
  subscriptions,
  users,
} from './schema.ts';

export { isSqlConfigured };

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  wardName = '',
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        wardName,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
          ...(wardName ? { wardName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('خطا در ثبت اطلاعات کاربر در پایگاه داده.', { cause: error });
  }
}

export async function recordPendingZarinpalTransaction(params: {
  uid: string;
  email: string;
  authority: string;
  amountToman: number;
  amountRials: number;
  sandbox: boolean;
  note?: string;
}) {
  try {
    let userId: number | null = null;
    if (params.uid && params.uid !== 'guest_device') {
      const userRow = await getOrCreateUser(params.uid, params.email || '');
      userId = userRow?.id ?? null;
    }

    const result = await db
      .insert(paymentTransactions)
      .values({
        userId,
        firebaseUid: params.uid,
        email: params.email || '',
        authority: params.authority,
        gateway: 'zarinpal',
        amountToman: params.amountToman,
        amountRials: params.amountRials,
        status: 'pending',
        sandbox: params.sandbox,
        note: params.note || '',
      })
      .onConflictDoUpdate({
        target: paymentTransactions.authority,
        set: {
          email: params.email || '',
          status: 'pending',
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to record pending ZarinPal transaction:', error);
    throw new Error('خطا در ذخیره تراکنش در پایگاه داده.', { cause: error });
  }
}

export async function findTransactionByAuthority(authority: string) {
  try {
    const rows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.authority, authority))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to query transaction by authority:', error);
    throw new Error('خطا در استعلام تراکنش از پایگاه داده.', { cause: error });
  }
}

export async function markTransactionFailed(authority: string, note: string) {
  try {
    await db
      .update(paymentTransactions)
      .set({
        status: 'failed',
        note: note.slice(0, 240),
      })
      .where(eq(paymentTransactions.authority, authority));
  } catch (error) {
    console.error('Failed to mark transaction failed:', error);
  }
}

export async function finalizeZarinpalPaymentAndSubscription(params: {
  authority: string;
  refId: string;
  cardPan: string;
  uid: string;
  email: string;
  amountToman: number;
  amountRials: number;
  durationDays: number;
  sandbox: boolean;
}) {
  try {
    let userId: number | null = null;
    if (params.uid && params.uid !== 'guest_device') {
      const userRow = await getOrCreateUser(params.uid, params.email || '');
      userId = userRow?.id ?? null;
    }

    const now = new Date();
    const existingActive = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.firebaseUid, params.uid),
          eq(subscriptions.status, 'active'),
          gt(subscriptions.expiresAt, now),
        ),
      )
      .orderBy(desc(subscriptions.expiresAt))
      .limit(1);

    const baseTimeMs =
      existingActive[0] && existingActive[0].expiresAt.getTime() > now.getTime()
        ? existingActive[0].expiresAt.getTime()
        : now.getTime();
    const expiresAt = new Date(baseTimeMs + params.durationDays * 24 * 60 * 60 * 1000);

    const txRows = await db
      .insert(paymentTransactions)
      .values({
        userId,
        firebaseUid: params.uid,
        email: params.email || '',
        authority: params.authority,
        refId: params.refId,
        gateway: 'zarinpal',
        amountToman: params.amountToman,
        amountRials: params.amountRials,
        status: 'verified',
        cardPan: params.cardPan || '',
        sandbox: params.sandbox,
        note: 'پرداخت آنلاین تاییدشده زرین‌پال',
        verifiedAt: now,
      })
      .onConflictDoUpdate({
        target: paymentTransactions.authority,
        set: {
          userId,
          firebaseUid: params.uid,
          email: params.email || '',
          refId: params.refId,
          status: 'verified',
          cardPan: params.cardPan || '',
          note: 'پرداخت آنلاین تاییدشده زرین‌پال',
          verifiedAt: now,
        },
      })
      .returning();

    const txRow = txRows[0];

    const subRows = await db
      .insert(subscriptions)
      .values({
        userId,
        firebaseUid: params.uid,
        email: params.email || '',
        plan: 'pro',
        status: 'active',
        source: 'zarinpal',
        priceToman: params.amountToman,
        durationDays: params.durationDays,
        transactionId: txRow?.id ?? null,
        refId: params.refId,
        startedAt: now,
        expiresAt,
      })
      .returning();

    return {
      transaction: txRow,
      subscription: subRows[0],
      startedAtMs: now.getTime(),
      expiresAtMs: expiresAt.getTime(),
    };
  } catch (error) {
    console.error('Failed to finalize ZarinPal payment and subscription:', error);
    throw new Error('خطا در ثبت نهایی اشتراک در پایگاه داده.', { cause: error });
  }
}

export async function getUserBillingHistory(uid: string) {
  try {
    const now = new Date();
    const [txRows, subRows] = await Promise.all([
      db
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.firebaseUid, uid))
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(30),
      db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.firebaseUid, uid))
        .orderBy(desc(subscriptions.expiresAt))
        .limit(15),
    ]);

    const activeSub =
      subRows.find((s) => s.status === 'active' && s.expiresAt.getTime() > now.getTime()) || null;

    return {
      activeSubscription: activeSub
        ? {
            id: activeSub.id,
            plan: activeSub.plan,
            status: activeSub.status,
            source: activeSub.source,
            priceToman: activeSub.priceToman,
            durationDays: activeSub.durationDays,
            refId: activeSub.refId,
            startedAt: activeSub.startedAt.getTime(),
            expiresAt: activeSub.expiresAt.getTime(),
          }
        : null,
      transactions: txRows.map((t) => ({
        id: t.id,
        authority: t.authority,
        refId: t.refId,
        gateway: t.gateway,
        amountToman: t.amountToman,
        status: t.status,
        cardPan: t.cardPan,
        sandbox: t.sandbox,
        note: t.note,
        createdAt: t.createdAt.getTime(),
        verifiedAt: t.verifiedAt ? t.verifiedAt.getTime() : null,
      })),
    };
  } catch (error) {
    console.error('Failed to load user billing history:', error);
    throw new Error('خطا در دریافت سوابق پرداخت از پایگاه داده.', { cause: error });
  }
}

export async function getAdminSqlAnalytics() {
  try {
    const now = new Date();
    const [txSummary, activeSubsCount, recentTx, auditCounts] = await Promise.all([
      db
        .select({
          totalCount: sql<number>`count(*)::int`,
          verifiedCount: sql<number>`count(*) filter (where ${paymentTransactions.status} = 'verified')::int`,
          totalRevenueToman: sql<number>`coalesce(sum(${paymentTransactions.amountToman}) filter (where ${paymentTransactions.status} = 'verified'), 0)::int`,
        })
        .from(paymentTransactions),
      db
        .select({
          activeCount: sql<number>`count(distinct ${subscriptions.firebaseUid})::int`,
        })
        .from(subscriptions)
        .where(and(eq(subscriptions.status, 'active'), gt(subscriptions.expiresAt, now))),
      db
        .select()
        .from(paymentTransactions)
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(20),
      db
        .select({
          totalLogs: sql<number>`count(*)::int`,
        })
        .from(clinicalAuditLogs),
    ]);

    return {
      totalTransactions: txSummary[0]?.totalCount ?? 0,
      verifiedTransactions: txSummary[0]?.verifiedCount ?? 0,
      totalRevenueToman: txSummary[0]?.totalRevenueToman ?? 0,
      activeSubscribers: activeSubsCount[0]?.activeCount ?? 0,
      totalAuditLogs: auditCounts[0]?.totalLogs ?? 0,
      recentTransactions: recentTx.map((t) => ({
        id: t.id,
        firebaseUid: t.firebaseUid,
        email: t.email,
        authority: t.authority,
        refId: t.refId,
        gateway: t.gateway,
        amountToman: t.amountToman,
        status: t.status,
        sandbox: t.sandbox,
        createdAt: t.createdAt.getTime(),
        verifiedAt: t.verifiedAt ? t.verifiedAt.getTime() : null,
      })),
    };
  } catch (error) {
    console.error('Failed to load admin SQL analytics:', error);
    throw new Error('خطا در دریافت گزارش آماری از پایگاه داده.', { cause: error });
  }
}

export async function recordClinicalAuditLog(params: {
  uid: string;
  email: string;
  category: string;
  specialtyId: string;
  severity: string;
  title: string;
  summary: string;
  jalaliDate: string;
}) {
  try {
    const userRow = await getOrCreateUser(params.uid, params.email || '');
    const rows = await db
      .insert(clinicalAuditLogs)
      .values({
        userId: userRow?.id ?? null,
        firebaseUid: params.uid,
        category: params.category.slice(0, 40),
        specialtyId: params.specialtyId.slice(0, 40),
        severity: params.severity.slice(0, 32),
        title: params.title.slice(0, 200),
        summary: params.summary.slice(0, 1200),
        jalaliDate: params.jalaliDate.slice(0, 40),
      })
      .returning();
    return rows[0];
  } catch (error) {
    console.error('Failed to insert clinical audit log:', error);
    throw new Error('خطا در ثبت گزارش تحلیلی در پایگاه داده.', { cause: error });
  }
}

export async function listClinicalAuditLogs(uid: string, specialtyId = '') {
  try {
    const whereClause = specialtyId
      ? and(eq(clinicalAuditLogs.firebaseUid, uid), eq(clinicalAuditLogs.specialtyId, specialtyId))
      : eq(clinicalAuditLogs.firebaseUid, uid);

    const rows = await db
      .select()
      .from(clinicalAuditLogs)
      .where(whereClause)
      .orderBy(desc(clinicalAuditLogs.createdAt))
      .limit(50);

    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      specialtyId: r.specialtyId,
      severity: r.severity,
      title: r.title,
      summary: r.summary,
      jalaliDate: r.jalaliDate,
      createdAt: r.createdAt.getTime(),
    }));
  } catch (error) {
    console.error('Failed to list clinical audit logs:', error);
    throw new Error('خطا در دریافت گزارش‌های تحلیلی از پایگاه داده.', { cause: error });
  }
}
