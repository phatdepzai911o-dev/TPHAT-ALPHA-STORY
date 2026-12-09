import { requireUser, methodNotAllowed } from '../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.error.status).json({ error: auth.error.message });
    const productId = req.body?.product_id;
    if (typeof productId !== 'string' || !/^[0-9a-f-]{36}$/i.test(productId)) {
      return res.status(400).json({ error: 'Mã sản phẩm không hợp lệ.' });
    }
    const { data, error } = await auth.client.rpc('purchase_product', { p_product_id: productId });
    if (error) return res.status(400).json({ error: error.message || 'Không thể hoàn tất đơn hàng.' });
    return res.status(200).json({ ok: true, order: data });
  } catch (error) {
    console.error('buy endpoint:', error.message);
    return res.status(500).json({ error: 'Máy chủ gặp lỗi. Vui lòng thử lại sau.' });
  }
}
