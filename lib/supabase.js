import { createClient } from '@supabase/supabase-js';

export function getPublicClient(authorization) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Server is missing SUPABASE_URL or SUPABASE_ANON_KEY.');
  return createClient(url, key, {
    global: { headers: authorization ? { Authorization: authorization } : {} },
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export function getAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Server is missing SUPABASE_URL or SUPABASE_SERVICE_KEY.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function requireUser(req) {
  const authorization = req.headers.authorization || '';
  if (!authorization.startsWith('Bearer ')) {
    return { error: { status: 401, message: 'Bạn cần đăng nhập.' } };
  }
  const client = getPublicClient(authorization);
  const token = authorization.slice(7);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return { error: { status: 401, message: 'Phiên đăng nhập không hợp lệ.' } };
  return { user: data.user, client };
}

export async function requireAdmin(userId) {
  const admin = getAdminClient();
  const { data, error } = await admin.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  if (error) throw new Error('Không kiểm tra được quyền quản trị.');
  if (!data?.is_admin) return { error: { status: 403, message: 'Bạn không có quyền quản trị.' } };
  return { admin };
}

export function methodNotAllowed(res, allowed = 'POST') {
  res.setHeader('Allow', allowed);
  return res.status(405).json({ error: 'Method not allowed.' });
}
