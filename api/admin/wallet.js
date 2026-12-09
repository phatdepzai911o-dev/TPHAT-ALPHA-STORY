import { requireUser, requireAdmin, methodNotAllowed } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.error.status).json({ error: auth.error.message });
    const check = await requireAdmin(auth.user.id);
    if (check.error) return res.status(check.error.status).json({ error: check.error.message });
    const db = check.admin;
    const { action } = req.body || {};

    if (action === 'list') {
      const { data: profiles, error: profileError } = await db
        .from('profiles').select('id,email,created_at').order('created_at', { ascending: false }).limit(500);
      if (profileError) throw profileError;
      const ids = (profiles || []).map(profile => profile.id);
      let ledger = [];
      if (ids.length) {
        const { data, error } = await db.from('wallet_transactions').select('user_id,amount').in('user_id', ids);
        if (error) throw error;
        ledger = data || [];
      }
      const balances = new Map();
      for (const row of ledger) balances.set(row.user_id, (balances.get(row.user_id) || 0) + Number(row.amount));
      return res.status(200).json({ members: (profiles || []).map(profile => ({
        ...profile, balance: balances.get(profile.id) || 0
      })) });
    }

    if (action === 'adjust') {
      const { user_id: userId, amount, note = '' } = req.body || {};
      const numericAmount = Number(amount);
      if (typeof userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(userId))
        return res.status(400).json({ error: 'Tài khoản được chọn không hợp lệ.' });
      if (!Number.isSafeInteger(numericAmount) || numericAmount === 0 || Math.abs(numericAmount) > 100000000)
        return res.status(400).json({ error: 'Số tiền điều chỉnh không hợp lệ (tối đa 100 triệu).' });
      if (typeof note !== 'string' || note.length > 120)
        return res.status(400).json({ error: 'Ghi chú tối đa 120 ký tự.' });
      const { data: target, error: targetError } = await db.from('profiles').select('id').eq('id', userId).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản khách.' });
      const { data: ledger, error: ledgerError } = await db.from('wallet_transactions').select('amount').eq('user_id', userId);
      if (ledgerError) throw ledgerError;
      const balance = (ledger || []).reduce((sum, row) => sum + Number(row.amount), 0);
      if (balance + numericAmount < 0) return res.status(400).json({ error: 'Không thể trừ quá số dư hiện tại.' });
      const { error: insertError } = await db.from('wallet_transactions').insert({
        user_id: userId,
        amount: numericAmount,
        transaction_type: 'adjustment',
        note: note.trim() || (numericAmount > 0 ? 'Admin cộng tiền thủ công' : 'Admin trừ tiền thủ công')
      });
      if (insertError) throw insertError;
      return res.status(200).json({ ok: true, balance: balance + numericAmount });
    }
    return res.status(400).json({ error: 'Thao tác không hợp lệ.' });
  } catch (error) {
    console.error('admin wallet endpoint:', error.message);
    return res.status(500).json({ error: 'Không thể quản lý ví. Kiểm tra cấu hình máy chủ.' });
  }
}
