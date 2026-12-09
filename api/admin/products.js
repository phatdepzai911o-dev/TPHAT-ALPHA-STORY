import { requireUser, requireAdmin, methodNotAllowed } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.error.status).json({ error: auth.error.message });
    const adminCheck = await requireAdmin(auth.user.id);
    if (adminCheck.error) return res.status(adminCheck.error.status).json({ error: adminCheck.error.message });

    const { name, description = '', category = 'other', price, image_url = '', stock } = req.body || {};
    const numericPrice = Number(price);
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({ error: 'Tên sản phẩm phải từ 2 đến 100 ký tự.' });
    }
    if (!Number.isSafeInteger(numericPrice) || numericPrice < 1000) {
      return res.status(400).json({ error: 'Giá bán phải từ 1.000đ trở lên.' });
    }
    if (!['account', 'item', 'other'].includes(category)) return res.status(400).json({ error: 'Danh mục không hợp lệ.' });
    if (typeof description !== 'string' || description.length > 500) return res.status(400).json({ error: 'Mô tả quá dài.' });
    if (image_url && (typeof image_url !== 'string' || !/^https:\/\//i.test(image_url))) return res.status(400).json({ error: 'Link ảnh phải bắt đầu bằng https://.' });
    if (typeof stock !== 'string' || stock.length > 50000) return res.status(400).json({ error: 'Kho sản phẩm không hợp lệ.' });
    const stockItems = stock.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (stockItems.length < 1 || stockItems.length > 500) return res.status(400).json({ error: 'Cần có từ 1 đến 500 dòng dữ liệu kho.' });
    if (stockItems.some(x => x.length > 2000)) return res.status(400).json({ error: 'Mỗi dòng dữ liệu kho tối đa 2.000 ký tự.' });

    const db = adminCheck.admin;
    const { data: product, error: productError } = await db.from('products').insert({
      name: name.trim(), description: description.trim(), category, price: numericPrice,
      image_url: image_url || null, stock_count: 0, active: true
    }).select('id').single();
    if (productError) throw productError;

    const rows = stockItems.map(delivery_data => ({ product_id: product.id, delivery_data }));
    const { error: stockError } = await db.from('product_stock').insert(rows);
    if (stockError) {
      await db.from('products').delete().eq('id', product.id);
      throw stockError;
    }
    const { error: countError } = await db.from('products').update({ stock_count: stockItems.length }).eq('id', product.id);
    if (countError) throw countError;
    return res.status(201).json({ ok: true, message: 'Đã thêm sản phẩm.', product_id: product.id, stock_count: stockItems.length });
  } catch (error) {
    console.error('admin products endpoint:', error.message);
    return res.status(500).json({ error: 'Không thể thêm sản phẩm. Kiểm tra cấu hình máy chủ.' });
  }
}
