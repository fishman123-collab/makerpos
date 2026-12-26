// coupon_print.js - 1:1 滿版 A4 四聯設備使用券渲染（同時相容 Chrome 擴充功能與 GitHub Pages MakerPOS 後台）
(function () {
  function escHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderCoupons(payload) {
    const wrap = document.getElementById('pages-wrap');
    const titleEl = document.getElementById('toolbar-title');
    if (!wrap) return;

    const items = payload && Array.isArray(payload.items) ? payload.items : [];
    const hours = Number((payload && payload.hours) || (items[0] && items[0].hours) || 1) === 3 ? 3 : 1;

    if (items.length === 0) {
      wrap.innerHTML = '<div class="empty-msg">找不到待列印的設備使用券資料，請返回系統重新產生。</div>';
      return;
    }

    if (titleEl) {
      titleEl.textContent = `🎟️ ${hours}小時設備使用券列印預覽（共 ${items.length} 張／${Math.ceil(items.length / 4)} 頁 A4）`;
    }
    document.title = `${hours}小時設備使用券_${items.length}張`;

    const pagesHtml = [];
    for (let p = 0; p < items.length; p += 4) {
      const slice = items.slice(p, p + 4);
      const overlays = [];

      for (let s = 0; s < 4; s++) {
        const it = slice[s];
        const basePct = (s * 516 / 2048) * 100; // 0, 25.195, 50.391, 75.586

        // 第 8 點注意事項（對齊原範本粗體位置）
        overlays.push(
          `<div class="ov-note8" style="top:${(basePct + 20.35).toFixed(2)}%;">8. 憑券折抵。</div>`
        );

        // 若為 3 小時使用券，以同色底蓋住「1」並印上「3」
        if (hours === 3) {
          overlays.push(
            `<div class="ov-hour-patch" style="top:${(basePct + 4.95).toFixed(2)}%;">3</div>`
          );
        }

        if (!it) continue;

        const code = String(it.code || '').trim();
        const holder = String(it.holderName || '').trim();
        const expiry = String(it.expiryDate || '').trim();

        if (code) {
          const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=0&data=${encodeURIComponent(code)}`;
          overlays.push(
            `<div class="ov-serial" style="top:${(basePct + 19.72).toFixed(2)}%;">${escHtml(code)}</div>`,
            `<div class="ov-qr-box" style="top:${(basePct + 17.85).toFixed(2)}%;"><img src="${qrUrl}" alt="${escHtml(code)}"></div>`
          );
        }
        if (holder) {
          overlays.push(
            `<div class="ov-name" style="top:${(basePct + 9.25).toFixed(2)}%;">${escHtml(holder)}</div>`
          );
        }
        if (expiry) {
          overlays.push(
            `<div class="ov-expiry" style="top:${(basePct + 12.48).toFixed(2)}%;">${escHtml(expiry)}</div>`
          );
        }
      }

      pagesHtml.push(`<div class="coupon-page">${overlays.join('')}</div>`);
    }

    wrap.innerHTML = pagesHtml.join('');
  }

  function loadPayload(cb) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['makerCouponPrintData'], (res) => {
        cb(res && res.makerCouponPrintData ? res.makerCouponPrintData : null);
      });
      return;
    }
    try {
      const raw = localStorage.getItem('maker_coupon_print_data');
      cb(raw ? JSON.parse(raw) : null);
    } catch (e) {
      cb(null);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const printBtn = document.getElementById('print-btn');
    const closeBtn = document.getElementById('close-btn');
    if (printBtn) printBtn.addEventListener('click', () => window.print());
    if (closeBtn) closeBtn.addEventListener('click', () => window.close());
    loadPayload(renderCoupons);
  });
})();
