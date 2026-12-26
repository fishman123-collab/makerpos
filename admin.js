const GAS_API_URL = "https://script.google.com/macros/s/AKfycby9csZsJaxn3X13T2UmCTT84oe4UgZA6Dk8YwLtzAJI7SLTV6TRpBxrEErWBEUZGYMy/exec";
const LIFF_ID = "2008914129-GhF8Lno6";

const { createApp } = Vue;

async function callApi(action, data = {}) {
  try {
    const response = await fetch(GAS_API_URL, {
      method: 'POST',
      body: new URLSearchParams({ action: action, data: JSON.stringify(data) }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    const result = await response.json();
    return result;
  } catch (error) {
    console.error("API Error:", error);
    return { success: false, message: "網路連線錯誤或 API 網址設定錯誤" };
  }
}

createApp({
  data() {
    return {
      loading: false,
      currentUser: null,
      loginForm: { email: '', password: '' },
      currentTab: 'inbound',
      products: [],
      searchQuery: '',
      
      inboundBatch: { poNumber: '', vendor: '', items: [] },
      inboundItem: { isNew: false, selectedProduct: null, sku: '', name: '', category: '', qty: '', cost: '' },

      rawOrders: [],
      showReceiptModal: false,
      receiptData: {},

      couponGen: {
        hours: 1,
        preprint: true,
        count: 4,
        expiryDate: '',
        note: '',
        namesText: ''
      },
      lastGeneratedCoupons: null
    }
  },
  computed: {
    filteredProducts() {
      if (!this.searchQuery) return this.products;
      const q = this.searchQuery.toLowerCase();
      return this.products.filter(p => p.name.toLowerCase().includes(q) || String(p.sku).toLowerCase().includes(q));
    },
    canAddToBatch() {
      if (this.inboundItem.isNew) {
        return this.inboundItem.sku && this.inboundItem.name && this.inboundItem.qty > 0;
      } else {
        return this.inboundItem.selectedProduct && this.inboundItem.qty > 0;
      }
    },
    groupedOrders() {
      const groups = {};
      const source = this.rawOrders || [];
      
      source.forEach(row => {
        if (!groups[row.id]) {
          groups[row.id] = {
            id: row.id,
            date: row.date,
            simpleDate: row.simpleDate,
            customer: row.customer,
            items: [],
            note: row.note,
            coupon: row.coupon,
            receiptTitle: row.receiptTitle || '',
            taxId: row.taxId || '',
            totalAmount: 0
          };
        }
        
        const isGift = row.note && row.note.includes("(兌換贈品)");
        
        const displayItem = { ...row };
        if (isGift) {
           displayItem.total = 0;
           displayItem.isGift = true;
        }

        groups[row.id].items.push(displayItem);
        
        if (!isGift) {
          groups[row.id].totalAmount += row.total;
        }
      });
      return Object.values(groups);
    }
  },
  methods: {
    async checkLoginStatus() {
      const stored = localStorage.getItem('admin_user');
      if (stored) {
        try { 
            this.currentUser = JSON.parse(stored); 
            this.loadProducts(); 
        } catch(e) { 
            localStorage.removeItem('admin_user'); 
        }
      } else {
          // 初始化 LIFF，但不自動登入，讓使用者自己選擇
          try {
              await liff.init({ liffId: LIFF_ID });
              
              if (sessionStorage.getItem('admin_pending_line_login') === '1' && liff.isLoggedIn()) {
                  sessionStorage.removeItem('admin_pending_line_login');
                  this.lineLogin();
              }
          } catch (e) {
              console.error("LIFF init error", e);
          }
      }
    },
    async login() {
      this.loading = true;
      const res = await callApi('verifyAdminLogin', { email: this.loginForm.email, password: this.loginForm.password });
      this.loading = false;
      
      if (res.success) { 
          this.currentUser = res.user; 
          localStorage.setItem('admin_user', JSON.stringify(res.user)); 
          this.loadProducts(); 
      } else {
          alert(res.message);
      }
    },
    async lineLogin() {
      try {
         if (!liff.id) {
             await liff.init({ liffId: LIFF_ID });
         }
         if (!liff.isLoggedIn()) {
             sessionStorage.setItem('admin_pending_line_login', '1');
             liff.login({ redirectUri: window.location.href });
             return;
         }
         
         this.loading = true;
         let lineId = null;
         const idToken = liff.getDecodedIDToken();
         if (idToken && idToken.sub) {
             lineId = idToken.sub;
         } else {
             const profile = await liff.getProfile();
             lineId = profile.userId;
         }
         
         const result = await callApi('verifyUser', { lineId: lineId });
         if (result.success) {
             this.currentUser = result.user;
             localStorage.setItem('admin_user', JSON.stringify(result.user));
             this.loadProducts();
         } else {
             alert(result.message || "您登入的 LINE 帳號無權限進入系統。");
             liff.logout();
         }
         this.loading = false;
      } catch (e) {
         alert("LINE 登入失敗: " + e.message);
         this.loading = false;
      }
    },
    logout() {
      if(confirm("確定登出？")) { 
          this.currentUser = null; 
          localStorage.removeItem('admin_user'); 
          if(liff.isLoggedIn()) liff.logout();
      }
    },
    goToPos() {
      window.location.href = 'index.html';
    },

    async loadProducts() {
      this.loading = true;
      const res = await callApi('getProducts');
      if (res.success) {
          this.products = res.data.map(p => ({...p, actualStock: ''}));
      }
      this.loading = false;
    },
    fillProductInfo() {
      if (this.inboundItem.selectedProduct) {
        this.inboundItem.sku = this.inboundItem.selectedProduct.sku;
        this.inboundItem.name = this.inboundItem.selectedProduct.name;
      }
    },
    addToBatch() {
      this.inboundBatch.items.push({
        sku: this.inboundItem.sku,
        name: this.inboundItem.name,
        category: this.inboundItem.category,
        qty: this.inboundItem.qty,
        cost: this.inboundItem.cost,
        isNew: this.inboundItem.isNew
      });
      this.inboundItem.qty = '';
      this.inboundItem.cost = '';
      if (this.inboundItem.isNew) {
         this.inboundItem.sku = ''; this.inboundItem.name = '';
      } else {
         this.inboundItem.selectedProduct = null;
      }
    },
    async submitBatchInbound() {
      if (!confirm(`確定送出 ${this.inboundBatch.items.length} 筆進貨？`)) return;
      
      const payload = {
        poNumber: this.inboundBatch.poNumber,
        vendor: this.inboundBatch.vendor,
        items: JSON.parse(JSON.stringify(this.inboundBatch.items)),
        operator: this.currentUser.name,
        note: '批次進貨'
      };
      
      this.loading = true;
      const res = await callApi('adminInbound', payload);
      this.loading = false;
      if (res.success) {
          alert(res.message);
          this.inboundBatch.items = []; 
          this.inboundBatch.poNumber = '';
          this.loadProducts(); 
      } else {
          alert(res.message || "錯誤");
      }
    },

    getDiff(p) { 
      if (p.stock === 999999999) return '-';
      return p.actualStock === '' ? '-' : p.actualStock - p.stock; 
    },
    getDiffClass(p) { 
      const d = this.getDiff(p);
      return d === '-' ? '' : (d < 0 ? 'text-danger' : 'text-success');
    },
    async submitStocktake() {
      const items = this.products.filter(p => p.actualStock !== '').map(p => ({
        sku: p.sku, name: p.name, systemStock: p.stock, actualStock: p.actualStock, diff: p.actualStock - p.stock
      }));
      if (items.length === 0) return alert("未輸入數據");
      if (!confirm("確定修正庫存？")) return;
      
      this.loading = true;
      const res = await callApi('adminStocktake', { items, operator: this.currentUser.name, note: '盤點修正' });
      this.loading = false;
      if (res.success) {
          alert(res.message); 
          this.loadProducts();
      } else {
          alert(res.message);
      }
    },

    async loadOrders() {
      this.currentTab = 'orders';
      this.loading = true;
      const res = await callApi('adminGetOrders');
      this.loading = false;
      
      if (res.success) {
          this.rawOrders = res.data || [];
      } else {
          this.rawOrders = []; 
          alert("讀取訂單失敗，請檢查後台日誌");
      }
    },
    async voidOrder(id) {
      if (!confirm(`作廢單號 ${id}？\n將刪除紀錄並回補庫存。`)) return;
      this.loading = true;
      const res = await callApi('adminVoidOrder', { orderId: id });
      this.loading = false;
      if (res.success) {
          alert(res.message); 
          this.loadOrders();
      } else {
          alert(res.message);
      }
    },

    openReceiptModal(order) {
      let rawEquip = 0; 
      let rawMat = 0;   
      let totalDiscount = 0; 
      
      let equipItems = []; 
      let matItems = [];   

      const dateStr = order.date ? order.date.split(' ')[0].substring(5) : "";

      order.items.forEach(item => {
        if ((item.note && item.note.includes("(兌換贈品)")) || item.isGift) {
           return; 
        }

        if (item.sku === 'SYSTEM_DISC' || item.sku === 'DISCOUNT') {
           totalDiscount += Math.abs(item.total);
        } else {
           const qty = item.qty || 1;
           const unitPrice = item.price || Math.round(Math.abs(item.total) / qty);
           const lineTotal = item.total; 
           
           const infoString = `${item.name} ${unitPrice}元x${qty}`;
           
           const isMat = item.name.includes("耗材") || item.name.includes("線材") || 
                         item.name.includes("帆布") || item.name.includes("紙") || 
                         item.name.includes("燈") || item.category === '耗材';
                         
           const isEquip = item.name.includes("設備") || item.name.includes("機") || 
                           item.name.includes("雷切") || item.name.includes("雷雕") || 
                           item.name.includes("縫紉") || item.name.includes("刺繡");

           if (isMat) {
             rawMat += lineTotal;
             matItems.push(infoString);
           } else if (isEquip) {
             rawEquip += lineTotal;
             equipItems.push(infoString);
           } else {
             rawMat += lineTotal; 
             matItems.push(infoString);
           }
        }
      });

      let netEquip = rawEquip;
      let netMat = rawMat;
      let usedDiscOnEquip = 0;
      let usedDiscOnMat = 0;

      if (totalDiscount > 0) {
         if (netEquip >= totalDiscount) {
            usedDiscOnEquip = totalDiscount;
            netEquip -= totalDiscount;
            totalDiscount = 0;
         } else {
            usedDiscOnEquip = netEquip;
            const remainingDisc = totalDiscount - netEquip;
            netEquip = 0; 
            
            usedDiscOnMat = remainingDisc;
            netMat -= remainingDisc;
            if (netMat < 0) netMat = 0;
         }
      }

      let note003 = "";
      let note004 = "";

      const getDiscountName = () => {
         let names = [];
         if (order.note && order.note.includes("[學生證]")) names.push("學生證折扣");
         if (order.coupon) names.push(`折價券折扣(${order.coupon})`);
         
         return names.length > 0 ? names.join(" & ") : "折扣";
      };

      const discLabel = getDiscountName();
      const rTitle = String(order.receiptTitle || '').trim();
      const rTaxId = String(order.taxId || '').trim();
      const origCustomer = String(order.customer || '').trim();
      const payeeName = rTitle || origCustomer;
      const appendTitleMeta = (baseNote) => {
        if (!baseNote) return '';
        if (!rTitle && !rTaxId) return baseNote;
        let out = baseNote;
        if (origCustomer && !out.includes(origCustomer)) out += `，${origCustomer}`;
        if (rTaxId) out += `。統一編號：${rTaxId}`;
        return out;
      };

      if (equipItems.length > 0) {
         let base003 = `${dateStr} ${equipItems.join("，")}`;
         if (usedDiscOnEquip > 0) {
            base003 += `，${discLabel}：-${usedDiscOnEquip}`;
         }
         note003 = appendTitleMeta(base003);
      }

      if (matItems.length > 0) {
         let base004 = `${dateStr} ${matItems.join("，")}`;
         if (usedDiscOnMat > 0) {
            base004 += `，${discLabel}：-${usedDiscOnMat}`;
         }
         note004 = appendTitleMeta(base004);
      }

      this.receiptData = {
        id: order.id,
        customer: payeeName,
        hasTitle: Boolean(rTitle),
        fee003: netEquip,
        note003: note003,
        fee004: netMat,
        note004: note004
      };
      this.showReceiptModal = true;
    },
    computeDefaultExpiryIso() {
      const holidaysMmdd = ['01-01', '02-28', '04-04', '04-05', '05-01', '10-10'];
      const holidaysFull = [
        '2026-02-16','2026-02-17','2026-02-18','2026-02-19','2026-02-20',
        '2026-06-19','2026-09-25',
        '2027-02-05','2027-02-06','2027-02-07','2027-02-08','2027-02-09',
        '2027-06-09','2027-09-15'
      ];
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + 30);
      const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
      let guard = 0;
      while (guard < 14) {
        const s = fmt(d);
        if (d.getDay() !== 1 && !holidaysMmdd.includes(s.slice(5)) && !holidaysFull.includes(s)) break;
        d.setDate(d.getDate() + 1);
        guard++;
      }
      return fmt(d);
    },
    openCouponsTab() {
      this.currentTab = 'coupons';
      if (!this.couponGen.expiryDate) {
        this.couponGen.expiryDate = this.computeDefaultExpiryIso();
      }
      try {
        const saved = localStorage.getItem('maker_coupon_print_data');
        if (saved) this.lastGeneratedCoupons = JSON.parse(saved);
      } catch (e) {}
    },
    onCouponTypeChange() {
      if (this.couponGen.hours === 3) {
        this.couponGen.preprint = false;
        if (!this.couponGen.expiryDate) this.couponGen.expiryDate = this.computeDefaultExpiryIso();
      } else {
        this.couponGen.preprint = true;
      }
    },
    async submitGenerateCoupons() {
      const names = this.couponGen.preprint
        ? []
        : this.couponGen.namesText.split('\n').map(s => s.trim()).filter(Boolean);
      const payload = {
        hours: this.couponGen.hours,
        preprint: this.couponGen.preprint,
        count: this.couponGen.count || 4,
        expiryDate: this.couponGen.preprint ? '' : (this.couponGen.expiryDate || this.computeDefaultExpiryIso()),
        note: this.couponGen.note || '',
        names
      };
      this.loading = true;
      const res = await callApi('adminBatchGenerateCoupons', payload);
      this.loading = false;
      if (!res || !res.success) {
        return alert((res && res.message) || '產生使用券失敗');
      }
      this.lastGeneratedCoupons = res.data;
      localStorage.setItem('maker_coupon_print_data', JSON.stringify(res.data));
      alert(res.message);
      window.open('coupon_print.html', '_blank');
    },
    openLastCouponPrint() {
      if (!this.lastGeneratedCoupons) return;
      localStorage.setItem('maker_coupon_print_data', JSON.stringify(this.lastGeneratedCoupons));
      window.open('coupon_print.html', '_blank');
    },
    copyText(text) {
      navigator.clipboard.writeText(text).then(() => {
      });
    }
  },
  mounted() { this.checkLoginStatus(); }
}).mount('#app');
