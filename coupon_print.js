// coupon_print.js - 1:1 滿版 A4 四聯多元優惠券混排渲染（同時相容 Chrome 擴充功能與 GitHub Pages MakerPOS 後台）
(function () {
  function escHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function resolveCouponMeta(it, fallbackHours) {
    const label = String((it && it.label) || '').trim();
    let type = String((it && it.couponType) || '').trim().toUpperCase();
    if (!type) {
      if (label.includes('課程')) type = 'COURSE';
      else if (label.includes('兌換')) type = 'REDEMPTION';
      else if (label.includes('耗材') || label.includes('線材')) type = 'MATERIAL';
      else type = 'EQUIPMENT';
    }
    const hoursMatch = label.match(/(\d+)\s*小時/);
    const hours = Number((it && it.hours) || (hoursMatch ? hoursMatch[1] : fallbackHours) || 1);
    const amountMatch = label.match(/(\d+)\s*元/);
    const amount = Number((it && it.amount) || (amountMatch ? amountMatch[1] : 0) || 0);
    const productName = String((it && it.productName) || '').trim() || label.replace(/兌換券$/g, '').replace(/兌換$/g, '').trim();

    return { type, label, hours, amount, productName };
  }

  function titleFontSize(text) {
    const len = Array.from(String(text || '')).length;
    if (len <= 9) return '22pt';
    if (len <= 13) return '18.5pt';
    if (len <= 18) return '15.5pt';
    return '13pt';
  }

  function renderCoupons(payload) {
    const wrap = document.getElementById('pages-wrap');
    const titleEl = document.getElementById('toolbar-title');
    if (!wrap) return;

    const items = payload && Array.isArray(payload.items) ? payload.items : [];
    const fallbackHours = Number((payload && payload.hours) || 1);

    if (items.length === 0) {
      wrap.innerHTML = '<div class="empty-msg">找不到待列印的優惠券資料，請返回系統重新產生。</div>';
      return;
    }

    const totalPages = Math.ceil(items.length / 4);
    const uniqueTypes = new Set(items.map(it => resolveCouponMeta(it, fallbackHours).type));
    const headerLabel = uniqueTypes.size === 1 && uniqueTypes.has('EQUIPMENT')
      ? '創客設備使用券'
      : '創客多元優惠券';

    if (titleEl) {
      titleEl.textContent = `🎟️ ${headerLabel}批次列印（共 ${items.length} 張／${totalPages} 頁 A4）`;
    }
    document.title = `${headerLabel}_${items.length}張`;

    const pagesHtml = [];
    for (let p = 0; p < items.length; p += 4) {
      const slice = items.slice(p, p + 4);
      const overlays = [];

      for (let s = 0; s < 4; s++) {
        const it = slice[s];
        const basePct = (s * 516 / 2048) * 100; // 0, 25.195, 50.391, 75.586

        if (!it) {
          // 該格無券資料（保留底圖空白格不印第 8 點誤導文字）
          continue;
        }

        const meta = resolveCouponMeta(it, fallbackHours);
        let note8Text = '8. 憑券單次折抵，不找零。';

        if (meta.type === 'EQUIPMENT') {
          if (meta.hours !== 1) {
            const hFont = meta.hours >= 10 ? '20pt' : '27pt';
            overlays.push(
              `<div class="ov-hour-patch" style="top:${(basePct + 4.95).toFixed(2)}%; font-size:${hFont};">${escHtml(meta.hours)}</div>`
            );
          }
          note8Text = '8. 憑券單次折抵，不找零。';
        } else if (meta.type === 'MATERIAL') {
          const titleTxt = `${meta.amount > 0 ? meta.amount + '元 ' : ''}耗材折抵券`;
          overlays.push(
            `<div class="ov-title-patch" style="top:${(basePct + 4.05).toFixed(2)}%; font-size:${titleFontSize(titleTxt)};">${escHtml(titleTxt)}</div>`
          );
          note8Text = '8. 憑券單次折抵，不找零。';
        } else if (meta.type === 'REDEMPTION') {
          const titleTxt = `${meta.productName || '指定商品'} 兌換券`;
          overlays.push(
            `<div class="ov-title-patch" style="top:${(basePct + 4.05).toFixed(2)}%; font-size:${titleFontSize(titleTxt)};">${escHtml(titleTxt)}</div>`
          );
          note8Text = '8. 憑券兌換指定商品。';
        } else if (meta.type === 'COURSE') {
          const titleTxt = `${meta.amount > 0 ? meta.amount + '元 ' : ''}課程折抵券`;
          overlays.push(
            `<div class="ov-title-patch" style="top:${(basePct + 4.05).toFixed(2)}%; font-size:${titleFontSize(titleTxt)};">${escHtml(titleTxt)}</div>`
          );
          note8Text = '8. 上課由館員掃碼核銷。';
        }

        // 第 8 點注意事項（對齊原範本粗體位置）
        overlays.push(
          `<div class="ov-note8" style="top:${(basePct + 20.35).toFixed(2)}%;">${escHtml(note8Text)}</div>`
        );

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
