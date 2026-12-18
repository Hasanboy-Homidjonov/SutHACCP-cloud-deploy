import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { validateDesiredLogin } from '@/lib/validation/enterprise';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawLogin = (searchParams.get('login') || '').trim();
  const check = validateDesiredLogin(rawLogin);
  if (!check.valid) {
    return NextResponse.json({ available: false, error: check.error }, { status: 200 });
  }

  const existingUser = await dbQuery<{ id: string }>(
    `SELECT id FROM users WHERE LOWER(login) = $1 LIMIT 1`,
    [check.sanitized]
  );
  if (existingUser.rows[0]) {
    return NextResponse.json({
      available: false,
      error: 'Ushbu login bilan korxona allaqachon ro‘yxatdan o‘tgan. Boshqa login kiriting.',
    });
  }

  const existingReq = await dbQuery<{ id: string }>(
    `SELECT id FROM registration_requests
     WHERE LOWER(desired_login) = $1 AND status IN ('PENDING', 'APPROVED')
     LIMIT 1`,
    [check.sanitized]
  );
  if (existingReq.rows[0]) {
    return NextResponse.json({
      available: false,
      error: 'Ushbu login bo‘yicha faol ariza allaqachon mavjud. Boshqa login tanlang.',
    });
  }

  return NextResponse.json({ available: true, login: check.sanitized });
}
