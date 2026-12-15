import { and, eq, notLike, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { roles, userRoles, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, fullName = '') {
  try {
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanName = String(fullName || cleanEmail.split('@')[0] || 'Người dùng Google').trim();
    if (!cleanUid) {
      throw new Error('Firebase UID is required.');
    }

    // Check if user already exists by uid
    const existingByUid = await db
      .select({ id: users.id, isSuperAdmin: users.isSuperAdmin })
      .from(users)
      .where(eq(users.uid, cleanUid))
      .limit(1);

    if (existingByUid.length > 0) {
      const updated = await db
        .insert(users)
        .values({
          id: existingByUid[0].id,
          uid: cleanUid,
          username: cleanEmail || cleanUid,
          email: cleanEmail,
          fullName: cleanName,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: cleanEmail,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          },
        })
        .returning();
      return updated[0];
    }

    // First Firebase user signing in gets initial Super Admin privileges
    const existingFirebaseUsers = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(users)
      .where(and(notLike(users.uid, 'local_%'), eq(users.status, 'active')));

    const isFirstFirebaseAdmin = (existingFirebaseUsers[0]?.count ?? 0) === 0;
    const generatedId = `user_fb_${cleanUid.slice(0, 40)}`;
    const candidateUsername = cleanEmail || `google_${cleanUid.slice(0, 16)}`;

    // Ensure username uniqueness if a local user already shares the email string
    const usernameTaken = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, candidateUsername))
      .limit(1);

    const finalUsername =
      usernameTaken.length > 0 ? `${candidateUsername}_${cleanUid.slice(0, 6)}` : candidateUsername;

    const inserted = await db
      .insert(users)
      .values({
        id: generatedId,
        uid: cleanUid,
        username: finalUsername,
        passwordHash: '',
        fullName: cleanName,
        email: cleanEmail,
        isSuperAdmin: isFirstFirebaseAdmin,
        status: 'active',
        createdBy: 'firebase_auth',
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    const userRow = inserted[0];

    // Assign default role in user_roles so RBAC listings stay consistent
    const targetRoleCode = isFirstFirebaseAdmin ? 'SUPER_ADMIN' : 'HR_STAFF';
    const roleRow = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, targetRoleCode))
      .limit(1);

    if (roleRow.length > 0) {
      await db
        .insert(userRoles)
        .values({
          id: `ur_fb_${userRow.id}`,
          userId: userRow.id,
          roleId: roleRow[0].id,
          assignedBy: 'firebase_auth',
        })
        .onConflictDoNothing();
    }

    return userRow;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
