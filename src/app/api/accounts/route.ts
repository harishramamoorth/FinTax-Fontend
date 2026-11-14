import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';
import type { FinTaxUser } from '@/types/api';

export async function GET() {
  const db = getDatabase();
  return NextResponse.json(db.users);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = getDatabase();

    const tempPassword = `temp-${Math.random().toString(36).substring(2, 8)}!`;
    const newUser: FinTaxUser = {
      id: `usr-${Date.now()}`,
      username: body.username,
      email: body.email || null,
      role: body.role,
      client_id: body.role === 'client' ? `cli-${Date.now()}` : null,
      client_number: body.client_number || (body.role === 'client' ? `FT-2026-${Math.floor(100 + Math.random() * 900)}` : null),
      company_name: body.company_name || null,
      must_change_password: true,
      enabled: true,
      assigned_client_ids: [],
    };

    db.users.push(newUser);

    if (body.role === 'client' && newUser.client_id) {
      db.clients.push({
        id: newUser.client_id,
        client_number: newUser.client_number!,
        company_name: newUser.company_name || newUser.username,
        email: newUser.email,
        created_at: new Date().toISOString(),
      });
    }

    db.auditLogs.unshift({
      id: db.auditLogs.length + 1,
      action: 'account.create',
      user_id: null,
      client_id: newUser.client_id,
      target_id: newUser.id,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ user: newUser, temporary_password: tempPassword }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'account_create_failed', message: err.message } }, { status: 400 });
  }
}
