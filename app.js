(() => {
  'use strict';

  const config = window.APP_CONFIG || {};
  const configured = /^https:\/\//.test(config.SUPABASE_URL || '') &&
    config.SUPABASE_ANON_KEY && !String(config.SUPABASE_ANON_KEY).startsWith('YOUR_');
  const db = configured && window.supabase?.createClient
    ? window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY)
    : null;

  let currentUser = null;
  let accessToken = null;
  let isAdmin = false;
  let products = [];
  let selectedCategory = 'all';
  let isRegisterMode = false;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);
  const money = (value) => `${new Intl.NumberFormat('vi-VN').format(Number(value || 0))}đ`;
  const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const dateText = (value) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

  function toast(message) {
    const node = $('toast');
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 3200);
  }

  function openAuth() {
    $('authMessage').textContent = '';
    $('authDialog').showModal();
  }

  function setAuthMode(register) {
    isRegisterMode = register;
    $('authTitle').textContent = register ? 'Tạo tài khoản' : 'Đăng nhập';
    $('authSubtitle').textContent = register ? 'Đăng ký để tạo ví và theo dõi đơn hàng.' : 'Đăng nhập để tiếp tục sử dụng cửa hàng.';
    $('authSubmit').textContent = register ? 'Đăng ký' : 'Đăng nhập';
    $('switchAuth').textContent = register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký';
    $('authPassword').autocomplete = register ? 'new-password' : 'current-password';
  }

  async function requestJson(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body)
    });
    let result;
    try { result = await response.json(); } catch { result = {}; }
    if (!response.ok) throw new Error(result.error || 'Yêu cầu không thành công.');
    return result;
  }

  function setLoggedOut() {
    currentUser = null;
    accessToken = null;
    isAdmin = false;
    $('adminPanel').classList.add('hidden');
    $('authButton').textContent = 'Đăng nhập';
    $('accountAuthButton').textContent = 'Đăng nhập / Đăng ký';
    $('profileName').textContent = 'Chưa đăng nhập';
    $('profileEmail').textContent = 'Đăng nhập để quản lý tài khoản';
    $('profileAvatar').textContent = 'A';
    $('walletBalance').textContent = '0đ';
    $('headerBalance').textContent = 'Ví: 0đ';
    $('transactionList').innerHTML = '<div class="empty-state">Đăng nhập để xem lịch sử.</div>';
    $('orderList').innerHTML = '<div class="empty-state">Đăng nhập để xem đơn hàng.</div>';
  }

  async function refreshUser() {
    if (!db || !currentUser) return;
    const [{ data: profile }, { data: ledger, error: ledgerError }, { data: orders, error: orderError }] = await Promise.all([
      db.from('profiles').select('is_admin').eq('id', currentUser.id).maybeSingle(),
      db.from('wallet_transactions').select('amount,transaction_type,note,created_at').order('created_at', { ascending: false }).limit(1000),
      db.from('orders').select('id,product_name,amount,delivery_data,status,created_at').order('created_at', { ascending: false }).limit(15)
    ]);

    isAdmin = !!profile?.is_admin;
    $('adminPanel').classList.toggle('hidden', !isAdmin);
    if (isAdmin) loadMembers();
    $('authButton').textContent = 'Đăng xuất';
    $('accountAuthButton').textContent = 'Đăng xuất';
    $('profileName').textContent = currentUser.email?.split('@')[0] || 'Thành viên';
    $('profileEmail').textContent = currentUser.email || '';
    $('profileAvatar').textContent = (currentUser.email || 'A').charAt(0).toUpperCase();

    if (ledgerError) {
      $('transactionList').innerHTML = '<div class="empty-state">Không tải được lịch sử ví.</div>';
      return;
    }
    const balance = (ledger || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    $('walletBalance').textContent = money(balance);
    $('headerBalance').textContent = `Ví: ${money(balance)}`;
    $('transactionList').innerHTML = ledger?.length ? ledger.slice(0, 8).map(item => {
      const negative = Number(item.amount) < 0;
      const label = item.note || ({ topup: 'Nạp tiền', purchase: 'Mua sản phẩm', refund: 'Hoàn tiền', adjustment: 'Điều chỉnh số dư' }[item.transaction_type] || 'Giao dịch');
      return `<div class="history-item"><div><strong>${safe(label)}</strong><small>${safe(dateText(item.created_at))}</small></div><span class="history-amount ${negative ? 'negative' : ''}">${negative ? '' : '+'}${money(item.amount)}</span></div>`;
    }).join('') : '<div class="empty-state">Chưa có giao dịch nào.</div>';

    if (orderError) {
      $('orderList').innerHTML = '<div class="empty-state">Không tải được đơn hàng.</div>';
    } else {
      $('orderList').innerHTML = orders?.length ? orders.map(order => `<details class="order-details"><summary class="history-item"><div><strong>${safe(order.product_name)}</strong><small>${safe(dateText(order.created_at))}</small></div><span class="history-amount negative">-${money(order.amount)}</span></summary><div class="delivery-box"><small>MÃ / THÔNG TIN ĐÃ GIAO</small><pre>${safe(order.delivery_data)}</pre></div></details>`).join('') : '<div class="empty-state">Bạn chưa mua sản phẩm nào.</div>';
    }
  }

  async function loadProducts() {
    if (!db) {
      $('productGrid').innerHTML = '<div class="empty-state">Giao diện đã sẵn sàng. Hãy cấu hình Supabase trong config.js và triển khai cơ sở dữ liệu để hiển thị sản phẩm.</div>';
      $('productCount').textContent = 'Chưa kết nối dữ liệu';
      return;
    }
    const { data, error } = await db.from('products')
      .select('id,name,description,category,price,image_url,stock_count,created_at')
      .eq('active', true).order('created_at', { ascending: false });
    if (error) {
      $('productGrid').innerHTML = '<div class="empty-state">Không tải được sản phẩm. Kiểm tra cấu hình Supabase và chạy supabase.sql.</div>';
      $('productCount').textContent = 'Lỗi tải dữ liệu';
      return;
    }
    products = data || [];
    renderProducts();
  }

  function renderProducts() {
    const filtered = products.filter(item => {
      if (selectedCategory === 'all') return item.category === 'account';
      const text = `${item.name || ''} ${item.description || ''}`.toLowerCase();
      if (selectedCategory === 'freefire') return /free\s?fire|\bff\b/.test(text);
      if (selectedCategory === 'roblox') return /roblox/.test(text);
      if (selectedCategory === 'lienquan') return /liên\s?quân|lien\s?quan|\baov\b/.test(text);
      return false;
    });
    $('productCount').textContent = `${filtered.length} sản phẩm`;
    if (!filtered.length) {
      $('productGrid').innerHTML = '<div class="empty-state">Chưa có sản phẩm trong danh mục này.</div>';
      return;
    }
    const names = { account: 'TÀI KHOẢN GAME', item: 'VẬT PHẨM', other: 'KHÁC' };
    $('productGrid').innerHTML = filtered.map(product => {
      const image = product.image_url && /^https:\/\//i.test(product.image_url)
        ? `<img src="${safe(product.image_url)}" alt="${safe(product.name)}" loading="lazy">`
        : `<span class="product-placeholder">ALPHA<br><small>GAME ACC</small></span>`;
      const stock = Number(product.stock_count || 0);
      return `<article class="product-card"><div class="product-image">${image}</div><div class="product-info"><div class="product-meta"><span class="category-label">${safe(names[product.category] || 'Khác')}</span><span class="stock-label">${stock > 0 ? `Còn ${stock}` : 'Hết hàng'}</span></div><h3>${safe(product.name)}</h3><p>${safe(product.description || 'Sản phẩm số tại TPHAT ALPHA STORE.')}</p><div class="product-bottom"><div class="product-price">${money(product.price)}<small>Giá niêm yết</small></div><button class="btn btn-primary" data-buy="${safe(product.id)}" ${stock < 1 ? 'disabled' : ''}>Mua ngay</button></div></div></article>`;
    }).join('');
  }

  async function buyProduct(productId) {
    if (!currentUser) {
      toast('Đăng nhập trước khi mua sản phẩm.');
      openAuth();
      return;
    }
    const product = products.find(item => item.id === productId);
    if (!product || !confirm(`Xác nhận mua “${product.name}” với giá ${money(product.price)}?`)) return;
    try {
      const result = await requestJson('/api/buy', { product_id: productId });
      const delivery = result.order?.delivery_data || 'Đơn hàng đã được ghi nhận. Vào Tài khoản để xem chi tiết.';
      alert(`MUA HÀNG THÀNH CÔNG\n\n${product.name}\n${money(product.price)}\n\nTHÔNG TIN NHẬN ĐƯỢC:\n${delivery}`);
      await Promise.all([refreshUser(), loadProducts()]);
    } catch (error) {
      toast(error.message);
    }
  }

  async function handleAuth(event) {
    event.preventDefault();
    if (!db) {
      $('authMessage').textContent = 'Chưa cấu hình Supabase. Mở config.js để thêm URL và anon key.';
      return;
    }
    const email = $('authEmail').value.trim();
    const password = $('authPassword').value;
    $('authSubmit').disabled = true;
    $('authMessage').textContent = 'Đang xử lý...';
    try {
      const result = isRegisterMode
        ? await db.auth.signUp({ email, password })
        : await db.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (isRegisterMode && !result.data.session) {
        $('authMessage').textContent = 'Đã tạo tài khoản. Hãy kiểm tra email để xác nhận trước khi đăng nhập.';
        return;
      }
      $('authDialog').close();
      toast(isRegisterMode ? 'Đăng ký thành công.' : 'Đăng nhập thành công.');
    } catch (error) {
      $('authMessage').textContent = error.message || 'Không thể xác thực tài khoản.';
    } finally {
      $('authSubmit').disabled = false;
    }
  }

  async function signOut() {
    if (!db) return;
    const { error } = await db.auth.signOut();
    if (error) toast(error.message);
    else toast('Đã đăng xuất.');
  }

  async function loadMembers() {
    if (!isAdmin) return;
    const list = $('memberList');
    const select = $('memberSelect');
    list.innerHTML = '<div class="empty-state">Đang tải thành viên...</div>';
    try {
      const result = await requestJson('/api/admin/wallet', { action: 'list' });
      const members = result.members || [];
      select.innerHTML = members.length
        ? members.map(user => `<option value="${safe(user.id)}">${safe(user.email || user.id)} · ${money(user.balance)}</option>`).join('')
        : '<option value="">Chưa có tài khoản khách</option>';
      list.innerHTML = members.length ? members.map(user => `<div class="member-row"><div><strong>${safe(user.email || 'Tài khoản')}</strong><small>Tham gia: ${safe(dateText(user.created_at))}</small></div><b>${money(user.balance)}</b></div>`).join('') : '<div class="empty-state">Chưa có thành viên đăng ký.</div>';
    } catch (error) {
      list.innerHTML = `<div class="empty-state">${safe(error.message)}</div>`;
    }
  }

  async function adjustWallet(direction) {
    if (!isAdmin) return toast('Bạn không có quyền quản trị.');
    const userId = $('memberSelect').value;
    const amount = Number($('walletAdjustAmount').value);
    const note = $('walletAdjustNote').value.trim();
    if (!userId) return toast('Hãy chọn tài khoản khách.');
    if (!Number.isSafeInteger(amount) || amount < 1) return toast('Nhập số tiền hợp lệ.');
    const signedAmount = direction * amount;
    const actionText = direction > 0 ? 'CỘNG' : 'TRỪ';
    if (!confirm(`${actionText} ${money(amount)} cho tài khoản đã chọn?`)) return;
    try {
      await requestJson('/api/admin/wallet', { action: 'adjust', user_id: userId, amount: signedAmount, note });
      $('adminStatus').textContent = `Đã ${direction > 0 ? 'cộng' : 'trừ'} ${money(amount)} thành công.`;
      $('walletAdjustAmount').value = '';
      $('walletAdjustNote').value = '';
      await loadMembers();
      if (currentUser?.id === userId) await refreshUser();
      toast('Đã cập nhật ví thành công.');
    } catch (error) {
      toast(error.message);
    }
  }

  async function handleProductCreate(event) {
    event.preventDefault();
    if (!currentUser || !isAdmin) return toast('Bạn không có quyền quản trị.');
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await requestJson('/api/admin/products', payload);
      $('adminStatus').textContent = `Đã thêm sản phẩm. Kho ban đầu: ${result.stock_count} mục.`;
      form.reset();
      await loadProducts();
      toast('Đã thêm sản phẩm vào cửa hàng.');
    } catch (error) {
      $('adminStatus').textContent = error.message;
      toast(error.message);
    } finally {
      button.disabled = false;
    }
  }

  function wireEvents() {
    $('authButton').addEventListener('click', () => currentUser ? signOut() : openAuth());
    $('accountAuthButton').addEventListener('click', () => currentUser ? signOut() : openAuth());
    $('authForm').addEventListener('submit', handleAuth);
    $('switchAuth').addEventListener('click', () => setAuthMode(!isRegisterMode));
    $('productGrid').addEventListener('click', event => {
      const button = event.target.closest('[data-buy]');
      if (button) buyProduct(button.dataset.buy);
    });
    $('categoryFilters').addEventListener('click', event => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      selectedCategory = button.dataset.category;
      document.querySelectorAll('.filter').forEach(node => node.classList.toggle('active', node === button));
      renderProducts();
    });
    $('productForm').addEventListener('submit', handleProductCreate);
    document.querySelectorAll('[data-price-preset]').forEach(button => {
      button.addEventListener('click', () => {
        $('productPrice').value = button.dataset.pricePreset;
        $('productPrice').focus();
      });
    });
    $('refreshMembers').addEventListener('click', loadMembers);
    $('creditWallet').addEventListener('click', () => adjustWallet(1));
    $('debitWallet').addEventListener('click', () => adjustWallet(-1));
  }

  async function init() {
    wireEvents();
    setAuthMode(false);
    if (!db) {
      setLoggedOut();
      await loadProducts();
      return;
    }
    const { data } = await db.auth.getSession();
    if (data.session) {
      currentUser = data.session.user;
      accessToken = data.session.access_token;
      await refreshUser();
    } else {
      setLoggedOut();
    }
    db.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      accessToken = session?.access_token || null;
      // Run data queries after the auth callback returns to avoid blocking auth events.
      if (currentUser) Promise.resolve().then(refreshUser); else setLoggedOut();
    });
    await loadProducts();
  }

  init().catch(error => {
    console.error(error);
    toast('Không thể khởi động cửa hàng. Kiểm tra cấu hình.');
  });
})();
