import { requireUser, methodNotAllowed } from '../lib/supabase.js';

// Intentionally fail closed until a card-gateway provider and its official API docs
// are supplied. This endpoint does not save, log, or forward card PINs/serials.
export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.error.status).json({ error: auth.error.message });

    if (!process.env.CARD_GATEWAY_NAME || !process.env.CARD_GATEWAY_API_KEY || !process.env.CARD_GATEWAY_SECRET) {
      return res.status(503).json({
        code: 'CARD_GATEWAY_NOT_CONFIGURED',
        error: 'Cổng thẻ cào chưa được kết nối. Chưa thể nhận hoặc xác minh thẻ thật.'
      });
    }

    // A provider-specific adapter must be implemented from the provider's official
    // documentation before enabling this branch. Never mark a top-up paid from a
    // browser response. Only a verified provider callback may credit the wallet.
    return res.status(503).json({
      code: 'CARD_GATEWAY_ADAPTER_REQUIRED',
      error: 'Đã có thông tin cổng thẻ nhưng chưa có bộ tích hợp phù hợp. Chưa nhận thẻ.'
    });
  } catch (error) {
    console.error('card-topup endpoint:', error.message);
    return res.status(500).json({ error: 'Máy chủ gặp lỗi. Vui lòng thử lại sau.' });
  }
}
