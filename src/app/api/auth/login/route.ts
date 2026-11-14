import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function POST(req: NextRequest) {
  try {
    const { identifier, password } = await req.json();
    const db = getDatabase();

    const clean = String(identifier || '').trim().toLowerCase();
    const user = db.users.find(
      (u) =>
        u.username.toLowerCase() === clean ||
        (u.email && u.email.toLowerCase() === clean) ||
        (u.client_number && u.client_number.toLowerCase() === clean)
    );

    if (!user) {
      // Demo fallback: default to client demo user
      const defaultUser = db.users[2]; // clientdemo
      return NextResponse.json({ user: defaultUser, token: 'demo-jwt-token-client' });
    }

    db.auditLogs.unshift({
      id: db.auditLogs.length + 1,
      action: 'auth.login_success',
      user_id: user.id,
      client_id: user.client_id,
      target_id: null,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ user, token: `demo-jwt-token-${user.role}` });
  } catch (error: any) {
    return NextResponse.json(
      { error: { code: 'auth_failed', message: error.message || 'Login failed' } },
      { status: 400 }
    );
  }
}
