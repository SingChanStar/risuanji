/* ==========================================================================
   日算集｜共用介面注入腳本 (Navbar, Footer, Sponsorship Modal, Theme/Style, Toast)
   100% Client-side Vanilla JS — 僅使用 localStorage 儲存深淺模式與視覺風格偏好
   ========================================================================== */
(function () {
  "use strict";

  // 站長日後設定區（辦好綠界與正式聯絡資料後，只需改這裡即全站與頁尾同步更新）
  var SITE_CONFIG = {
    siteOwner: "諾瓦‧希利克斯（Nova Helix）",
    contactEmail: "scaquarius28127@gmail.com", // 須與綠界個人會員註冊 Email 完全一致
    contactPhone: "", // 保護個人隱私，留空即自動隱藏電話欄
    serviceHours: "週一至週五 10:00~17:00（1~3 個工作天回覆）",
    ecpayUrl: "https://p.ecpay.com.tw/7C6E0A9",
    ecpayQrImg: "/images/ecpay-qr.png",
    brandLogo: "/images/logo-d-nova.svg",
    web3formsKey: "cbbe8516-fcee-4f1f-aa81-d22df41a1687"
  };

  var THEME_KEY = "risuanji_theme";
  var STYLE_KEY = "risuanji_style";
  var FONT_KEY = "risuanji_font";

  var STYLE_OPTIONS = [
    { id: "teal", label: "清雅松墨" },
    { id: "paper", label: "暖紙書房" },
    { id: "blue", label: "沉穩靛藍" },
    { id: "nova", label: "諾瓦星夜" }
  ];

  // 集中式工具註冊表（16 款台灣百科型工具，未來擴充只需於此新增即全站導覽同步）
  var TOOL_CATEGORIES = [
    {
      id: "tax",
      label: "稅務理財",
      items: [
        {
          href: "/invoice",
          label: "發票試算",
          sub: "5% 含稅未稅・國字大寫・統編",
          keywords: "發票 三聯式 二聯式 營業稅 5% 未稅 含稅 國字大寫 統編 統一編號 會計 報稅"
        },
        {
          href: "/car-tax",
          label: "汽機車稅",
          sub: "牌照稅・燃料費・電動車",
          keywords: "汽車 機車 重機 電動車 牌照稅 燃料費 公路養管費 1800 排氣量 馬力 買車"
        },
        {
          href: "/stock-fee",
          label: "台股稅費",
          sub: "整張手續費・證交稅・損益試算",
          keywords: "台股 股票 ETF 手續費 0.1425% 證交稅 0.3% 0.1% 券商折數 整張 買賣 成本 回本價"
        },
        {
          href: "/dca-compound",
          label: "定期定額複利",
          sub: "存股滾雪球・72 法則・逐年成長",
          keywords: "定期定額 複利 存股 ETF 投資 退休 72法則 滾雪球 理財 年化報酬"
        }
      ]
    },
    {
      id: "home",
      label: "居家生活",
      items: [
        {
          href: "/electricity",
          label: "電費試算",
          sub: "台電 6 段累進・租屋一度比較",
          keywords: "電費 台電 累進 夏月 非夏月 租屋 房東 一度5元 冷氣 度數 電器耗電"
        },
        {
          href: "/water-bill",
          label: "自來水費",
          sub: "台水 4 段 vs. 北水 5 級雙制",
          keywords: "水費 自來水 台水 臺北自來水 北水 累進 基本費 口徑 度數 居家"
        },
        {
          href: "/ping-area",
          label: "坪數公設",
          sub: "坪 ⇄ m²・實際室內坪・實坪單價",
          keywords: "坪數 平方公尺 m2 公設比 實坪 權狀 謄本 買房 租屋 看房"
        },
        {
          href: "/ac-btu",
          label: "冷氣坪數",
          sub: "建議 kW 級距・BTU・噸數・西曬",
          keywords: "冷氣 坪數 噸數 BTU kW kcal 西曬 頂樓 挑高 變頻 空調 能源署"
        },
        {
          href: "/postage",
          label: "郵資比價",
          sub: "平信・掛號・小包・便利包",
          keywords: "郵局 中華郵政 郵資 平信 掛號 限時 小包 便利包 1號包 2號包 3號包 便利箱 店到店 網拍"
        }
      ]
    },
    {
      id: "travel",
      label: "交通出行",
      items: [
        {
          href: "/ticket-date",
          label: "搶票日期",
          sub: "高鐵 29 天・台鐵 28 天・日曆",
          keywords: "高鐵 台鐵 搶票 訂票日期 29天 28天 週五 連假 返鄉 去回程 Google日曆 提醒"
        },
        {
          href: "/rail-fare",
          label: "雙鐵票價",
          sub: "高鐵 12 站・大學生／早鳥優惠",
          keywords: "高鐵 台鐵 票價 表 12站 大學生 5折 75折 88折 早鳥 65折 自由座 自強號 區間車 敬老"
        },
        {
          href: "/etc-toll",
          label: "國道 ETC",
          sub: "20km 免費・長途 75 折・eTag 9 折",
          keywords: "國道 高速公路 ETC eTag 過路費 通行費 計程收費 20公里 免費 長途 高公局"
        }
      ]
    },
    {
      id: "date",
      label: "日期・單位",
      items: [
        {
          href: "/roc-year",
          label: "民國西元",
          sub: "民國 ⇄ 西元・實歲虛歲・生肖星座",
          keywords: "民國 西元 年份 換算 實歲 虛歲 年齡 生肖 星座 生日 民前"
        },
        {
          href: "/workdays",
          label: "工作天數",
          sub: "2025 新制國定假日・1960–2040 月曆",
          keywords: "工作天數 到期日 專案 國定假日 補假 萬年曆 月曆 1960 2040 4+1 小年夜 教師節 光復節 行憲"
        },
        {
          href: "/tw-weight",
          label: "台斤台兩",
          sub: "斤兩錢 ⇄ 公克公斤・菜市場比價",
          keywords: "台斤 台兩 台錢 公克 公斤 600g 37.5g 菜市場 超市 100g 單價 黃金 中藥"
        }
      ]
    },
    {
      id: "health",
      label: "健康日常",
      items: [
        {
          href: "/bmi-tdee",
          label: "BMI／TDEE",
          sub: "衛福部成人 BMI・BMR・減脂熱量",
          keywords: "BMI BMR TDEE 基礎代謝 熱量 減脂 增肌 衛福部 國健署 Mifflin 飲水量 健康 體重"
        }
      ]
    }
  ];

  // 公開給首頁搜尋或其他模組引用
  window.RISUANJI_CONFIG = SITE_CONFIG;
  window.RISUANJI_CATEGORIES = TOOL_CATEGORIES;

  function getCurrentPage() {
    var path = (window.location.pathname || "").replace(/\/+$/, "");
    var file = path.split("/").pop() || "";
    if (!file || file === "index.html") return "/";
    return "/" + file.replace(/\.html$/i, "");
  }

  function getStoredTheme() {
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (e) {}
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function getStoredStyle() {
    try {
      var saved = localStorage.getItem(STYLE_KEY);
      if (saved === "teal" || saved === "paper" || saved === "blue" || saved === "nova") return saved;
    } catch (e) {}
    return "teal";
  }

  function getStoredFont() {
    try {
      var saved = localStorage.getItem(FONT_KEY);
      if (saved === "large" || saved === "standard") return saved;
    } catch (e) {}
    return "standard";
  }

  function applyFont(mode) {
    document.documentElement.setAttribute("data-font", mode);
    try {
      localStorage.setItem(FONT_KEY, mode);
    } catch (e) {}
    var btn = document.getElementById("font-toggle-btn");
    if (btn) {
      btn.setAttribute("aria-pressed", String(mode === "large"));
      btn.setAttribute("title", mode === "large" ? "切換回標準字體" : "切換大字護眼模式");
      btn.textContent = mode === "large" ? "A-" : "A+";
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (e) {}
    var btn = document.getElementById("theme-toggle-btn");
    if (btn) {
      btn.setAttribute("aria-label", theme === "dark" ? "切換至淺色模式" : "切換至深色模式");
      btn.setAttribute("title", theme === "dark" ? "切換至淺色模式" : "切換至深色模式");
      btn.innerHTML = theme === "dark" ? getSunIcon() : getMoonIcon();
    }
  }

  function applyStyle(styleId) {
    document.documentElement.setAttribute("data-style", styleId);
    try {
      localStorage.setItem(STYLE_KEY, styleId);
    } catch (e) {}
    var sel = document.getElementById("style-theme-select");
    if (sel && sel.value !== styleId) sel.value = styleId;
  }

  function getSunIcon() {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';
  }

  function getMoonIcon() {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  }

  function getSupportIcon() {
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path></svg>';
  }

  function getMenuIcon() {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>';
  }

  // Immediately apply theme, style & font size before DOM paint to prevent flash
  var initialTheme = getStoredTheme();
  var initialStyle = getStoredStyle();
  var initialFont = getStoredFont();
  document.documentElement.setAttribute("data-theme", initialTheme);
  document.documentElement.setAttribute("data-style", initialStyle);
  document.documentElement.setAttribute("data-font", initialFont);

  // Global Toast, Clipboard & Modal helpers
  window.RisuanjiUI = {
    showToast: function (message) {
      var container = document.getElementById("toast-container");
      if (!container) {
        container = document.createElement("div");
        container.id = "toast-container";
        container.className = "toast-container";
        container.setAttribute("aria-live", "polite");
        document.body.appendChild(container);
      }
      var toast = document.createElement("div");
      toast.className = "toast";
      toast.textContent = message;
      container.appendChild(toast);
      requestAnimationFrame(function () {
        toast.classList.add("show");
      });
      setTimeout(function () {
        toast.classList.remove("show");
        setTimeout(function () {
          if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 220);
      }, 2400);
    },

    copyText: function (text, successMsg) {
      var msg = successMsg || "已複製到剪貼簿";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () {
            window.RisuanjiUI.showToast(msg);
          },
          function () {
            fallbackCopy(text, msg);
          }
        );
      } else {
        fallbackCopy(text, msg);
      }
    },

    openSponsorModal: function () {
      var modal = document.getElementById("sponsor-modal");
      if (modal) {
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        var closeBtn = document.getElementById("sponsor-close-btn");
        if (closeBtn) closeBtn.focus();
      }
    },

    closeSponsorModal: function () {
      var modal = document.getElementById("sponsor-modal");
      if (modal) {
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
      }
    },

    // 純前端 HTML5 Canvas 繪製高解析度試算結果圖卡（零後端、不傳送任何資料）
    downloadResultCard: function (opts) {
      try {
        var title = opts.title || "日算集試算結果";
        var subtitle = opts.subtitle || "";
        var highlightLabel = opts.highlightLabel || "";
        var highlightValue = opts.highlightValue || "";
        var rows = Array.isArray(opts.rows) ? opts.rows : [];
        var note = opts.note || "試算結果僅供參考，實際金額與規則以官方最新公告為準";
        var filename = opts.filename || "risuanji-result.png";

        var w = 1080;
        var rowH = 66;
        var headerH = 196;
        var hlH = highlightValue ? 148 : 0;
        var rowsH = rows.length * rowH + 36;
        var footerH = 112;
        var h = headerH + hlH + rowsH + footerH;

        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");

        // Outer soft background
        ctx.fillStyle = "#f1f5f9";
        ctx.fillRect(0, 0, w, h);

        // Main white card
        var pad = 36;
        var cw = w - pad * 2;
        var ch = h - pad * 2;
        roundRect(ctx, pad, pad, cw, ch, 26);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#cbd5e1";
        ctx.stroke();

        // Top gradient header banner inside card
        ctx.save();
        roundRectTop(ctx, pad, pad, cw, 148, 26);
        var grad = ctx.createLinearGradient(pad, pad, pad + cw, pad + 148);
        grad.addColorStop(0, "#0f766e");
        grad.addColorStop(1, "#0284c7");
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        // Brand & Title in header
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.font = '700 24px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        ctx.fillText("日算集｜台灣日常稅務・交通・生活秒算工具箱", pad + 36, pad + 52);

        ctx.fillStyle = "#ffffff";
        ctx.font = '800 38px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        ctx.fillText(title, pad + 36, pad + 106);

        if (subtitle) {
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.font = '600 22px "Noto Sans TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(subtitle, pad + 36, pad + 136);
        }

        var y = pad + 174;

        // Highlight box
        if (highlightValue) {
          roundRect(ctx, pad + 36, y, cw - 72, 124, 18);
          ctx.fillStyle = "#f0fdfa";
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#99f6e4";
          ctx.stroke();

          ctx.fillStyle = "#0f766e";
          ctx.font = '700 24px "Noto Sans TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(highlightLabel, pad + 64, y + 44);

          ctx.fillStyle = "#0f172a";
          var valFontSize = highlightValue.length > 22 ? 30 : 42;
          ctx.font = '800 ' + valFontSize + 'px "Noto Sans TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(highlightValue, pad + 64, y + 98);
          y += 148;
        }

        // Key-Value Rows
        rows.forEach(function (r, idx) {
          var ry = y + idx * rowH;
          if (idx > 0) {
            ctx.beginPath();
            ctx.moveTo(pad + 36, ry);
            ctx.lineTo(pad + cw - 36, ry);
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          ctx.fillStyle = "#475569";
          ctx.font = '600 25px "Noto Sans TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(String(r.label || ""), pad + 42, ry + 42);

          ctx.fillStyle = "#0f172a";
          ctx.font = '800 26px "Noto Sans TC","Microsoft JhengHei",sans-serif';
          var valStr = String(r.value || "");
          var m = ctx.measureText(valStr);
          ctx.fillText(valStr, pad + cw - 42 - m.width, ry + 42);
        });

        // Footer watermark
        var fy = h - pad - 56;
        ctx.beginPath();
        ctx.moveTo(pad + 36, fy - 20);
        ctx.lineTo(pad + cw - 36, fy - 20);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = "#0f766e";
        ctx.font = '700 22px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        ctx.fillText("https://risuanji.pages.dev", pad + 36, fy + 16);

        ctx.fillStyle = "#64748b";
        ctx.font = '500 20px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        var nm = ctx.measureText(note);
        ctx.fillText(note, pad + cw - 36 - nm.width, fy + 16);

        var link = document.createElement("a");
        link.download = filename;
        link.href = canvas.toDataURL("image/png");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.RisuanjiUI.showToast("已下載結果圖卡 PNG，可直接傳至 LINE 分享！");
      } catch (e) {
        window.RisuanjiUI.showToast("圖卡產生失敗，請改用「一鍵複製結果」");
      }
    },

    // 本機試算歷史紀錄（純 localStorage，最多保留 5 筆，隨時可一鍵清空）
    loadHistory: function (toolKey) {
      try {
        var raw = localStorage.getItem("risuanji_hist_" + toolKey);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    },

    saveHistory: function (toolKey, entry) {
      try {
        var list = window.RisuanjiUI.loadHistory(toolKey);
        var dedupKey = entry.key || entry.summary;
        list = list.filter(function (x) { return (x.key || x.summary) !== dedupKey; });
        var now = new Date();
        entry.time =
          String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
        list.unshift(entry);
        if (list.length > 5) list = list.slice(0, 5);
        localStorage.setItem("risuanji_hist_" + toolKey, JSON.stringify(list));
      } catch (e) {}
    },

    clearHistory: function (toolKey) {
      try {
        localStorage.removeItem("risuanji_hist_" + toolKey);
      } catch (e) {}
    }
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function roundRectTop(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function fallbackCopy(text, msg) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      window.RisuanjiUI.showToast(msg);
    } catch (e) {
      window.RisuanjiUI.showToast("複製失敗，請手動選取複製");
    }
  }

  function renderHeader() {
    var headerEl = document.getElementById("site-header");
    if (!headerEl) return;

    var current = getCurrentPage();

    var desktopNavHtml =
      '<a href="/"' + (current === "/" ? ' class="active" aria-current="page"' : "") + ">首頁</a>";

    desktopNavHtml += TOOL_CATEGORIES.map(function (cat) {
      var catActive = cat.items.some(function (it) {
        return it.href === current;
      });
      var itemsHtml = cat.items
        .map(function (it) {
          var cls = it.href === current ? ' class="active" aria-current="page"' : "";
          return (
            '<a href="' + it.href + '"' + cls + ">" +
              "<span>" + it.label + "</span>" +
              "<small>" + it.sub + "</small>" +
            "</a>"
          );
        })
        .join("");

      return (
        '<div class="nav-dropdown" data-nav-dropdown="' + cat.id + '">' +
          '<button type="button" class="nav-drop-btn' + (catActive ? " active" : "") + '" aria-expanded="false">' +
            cat.label + ' <span aria-hidden="true" style="font-size:0.72rem;">▾</span>' +
          "</button>" +
          '<div class="nav-drop-menu" role="menu">' + itemsHtml + "</div>" +
        "</div>"
      );
    }).join("");

    var mobileHtml =
      '<div class="mobile-cat-title">總覽</div>' +
      '<div class="mobile-nav-grid" style="margin-bottom:8px;">' +
        '<a href="/"' + (current === "/" ? ' class="active" aria-current="page"' : "") + ">首頁總覽</a>" +
        '<a href="/about"' + (current === "/about" ? ' class="active" aria-current="page"' : "") + ">關於本站</a>" +
      "</div>";

    mobileHtml += TOOL_CATEGORIES.map(function (cat) {
      var links = cat.items
        .map(function (it) {
          var cls = it.href === current ? ' class="active" aria-current="page"' : "";
          return '<a href="' + it.href + '"' + cls + ">" + it.label + "</a>";
        })
        .join("");
      return '<div class="mobile-cat-title">' + cat.label + '</div><div class="mobile-nav-grid">' + links + "</div>";
    }).join("");

    var styleOptionsHtml = STYLE_OPTIONS.map(function (opt) {
      return '<option value="' + opt.id + '"' + (opt.id === initialStyle ? " selected" : "") + ">" + opt.label + "</option>";
    }).join("");

    headerEl.className = "site-header";
    headerEl.innerHTML =
      '<div class="container nav-inner">' +
        '<a class="brand-link" href="/">' +
          '<span class="brand-mark" aria-hidden="true"><img src="' + SITE_CONFIG.brandLogo + '" alt=""></span>' +
          '<span>日算集 <span class="brand-sub">｜台灣日常秒算工具箱</span></span>' +
        "</a>" +
        '<nav class="nav-links" aria-label="主要導覽">' + desktopNavHtml + "</nav>" +
        '<div class="nav-actions">' +
          '<div class="style-select-wrap">' +
            '<label for="style-theme-select" class="sr-only">選擇視覺風格</label>' +
            '<select id="style-theme-select" class="style-select" title="切換視覺風格" aria-label="切換視覺風格">' +
              styleOptionsHtml +
            "</select>" +
          "</div>" +
          '<button type="button" id="font-toggle-btn" class="icon-btn" style="font-weight:800;font-size:0.82rem;" aria-label="切換大字護眼模式" aria-pressed="' + (initialFont === "large") + '">' +
            (initialFont === "large" ? "A-" : "A+") +
          "</button>" +
          '<button type="button" id="theme-toggle-btn" class="icon-btn" aria-label="切換深淺色模式">' +
            (initialTheme === "dark" ? getSunIcon() : getMoonIcon()) +
          "</button>" +
          '<button type="button" class="btn-coffee" data-open-sponsor="true">' +
            getSupportIcon() +
            '<span class="btn-coffee-text">支持日算集</span>' +
          "</button>" +
          '<button type="button" id="mobile-menu-btn" class="icon-btn nav-toggle" aria-label="開啟選單" aria-expanded="false" aria-controls="mobile-nav-drawer">' +
            getMenuIcon() +
          "</button>" +
        "</div>" +
      "</div>" +
      '<nav id="mobile-nav-drawer" class="mobile-nav" aria-label="手機版導覽">' +
        mobileHtml +
      "</nav>";

    // Font size toggle (A+ 大字護眼)
    var fontBtn = document.getElementById("font-toggle-btn");
    if (fontBtn) {
      fontBtn.addEventListener("click", function () {
        var next = document.documentElement.getAttribute("data-font") === "large" ? "standard" : "large";
        applyFont(next);
        window.RisuanjiUI.showToast(next === "large" ? "已切換為大字護眼模式" : "已恢復標準字體大小");
      });
    }

    // Theme toggle
    var themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn) {
      themeBtn.addEventListener("click", function () {
        var now = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(now);
        window.RisuanjiUI.showToast(now === "dark" ? "已切換為深色模式" : "已切換為淺色模式");
      });
    }

    // Visual style switcher
    var styleSelect = document.getElementById("style-theme-select");
    if (styleSelect) {
      styleSelect.addEventListener("change", function () {
        var chosen = styleSelect.value;
        applyStyle(chosen);
        var found = STYLE_OPTIONS.find(function (o) { return o.id === chosen; });
        window.RisuanjiUI.showToast("已切換視覺風格：" + (found ? found.label : chosen));
      });
    }

    // Dropdown toggles
    var dropdowns = headerEl.querySelectorAll(".nav-dropdown");
    function closeAllDropdowns() {
      dropdowns.forEach(function (dd) {
        dd.classList.remove("open");
        var b = dd.querySelector(".nav-drop-btn");
        if (b) b.setAttribute("aria-expanded", "false");
      });
    }

    dropdowns.forEach(function (dd) {
      var btn = dd.querySelector(".nav-drop-btn");
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var wasOpen = dd.classList.contains("open");
        closeAllDropdowns();
        if (!wasOpen) {
          dd.classList.add("open");
          btn.setAttribute("aria-expanded", "true");
        }
      });
    });

    document.addEventListener("click", closeAllDropdowns);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeAllDropdowns();
    });

    // Mobile drawer
    var menuBtn = document.getElementById("mobile-menu-btn");
    var drawer = document.getElementById("mobile-nav-drawer");
    if (menuBtn && drawer) {
      menuBtn.addEventListener("click", function () {
        var isOpen = drawer.classList.toggle("open");
        menuBtn.setAttribute("aria-expanded", String(isOpen));
      });
    }
  }

  function renderFooter() {
    var footerEl = document.getElementById("site-footer");
    if (!footerEl) return;

    var year = new Date().getFullYear();
    footerEl.className = "site-footer";
    footerEl.innerHTML =
      '<div class="container">' +
        '<div class="footer-grid">' +
          '<div class="footer-brand">' +
            "<strong>日算集｜日常稅務・交通・生活秒算工具箱</strong>" +
            '<p style="margin:6px 0 0;">所有試算皆於您的瀏覽器本地即時完成，絕不傳送或儲存任何輸入數值至伺服器。</p>' +
            '<p style="margin:6px 0 0;font-size:0.8rem;">客服聯絡信箱：<a href="mailto:' + SITE_CONFIG.contactEmail + '">' + SITE_CONFIG.contactEmail + "</a>（" + SITE_CONFIG.siteOwner + "）</p>" +
          "</div>" +
          '<div class="footer-links">' +
            '<a href="/about">關於本站</a>' +
            '<a href="/privacy">隱私權政策</a>' +
            '<a href="/contact">聯絡我們</a>' +
            '<button type="button" class="btn btn-sm" data-open-sponsor="true">' +
              getSupportIcon() +
              " 支持日算集" +
            "</button>" +
          "</div>" +
        "</div>" +
        '<div class="footer-bottom">' +
          "<span>© " + year + " 日算集 Risuanji. 本站為民間製作之免費輔助試算工具，非政府或交通事業官方網站。</span>" +
          "<span>免責聲明：試算結果僅供參考，實際金額以官方公告為準。</span>" +
        "</div>" +
      "</div>";
  }

  // 方案一：於每個工具頁底部自動注入極簡聯絡與回報入口，並紀錄「最近使用工具」
  function renderToolFeedbackStripAndTrack() {
    var current = getCurrentPage();
    var matchedTool = null;
    TOOL_CATEGORIES.forEach(function (cat) {
      cat.items.forEach(function (it) {
        if (it.href === current) matchedTool = it;
      });
    });
    if (!matchedTool) return;

    // 紀錄最近使用工具至 localStorage（最多 4 筆，並自動正規化舊版 .html 路徑）
    try {
      var RECENT_KEY = "risuanji_recent_tools";
      var raw = localStorage.getItem(RECENT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
      arr = arr
        .filter(function (x) { return x && x.href; })
        .map(function (x) {
          var cleanHref = x.href.indexOf("/") === 0 ? x.href.replace(/\.html$/i, "") : "/" + x.href.replace(/\.html$/i, "");
          return { href: cleanHref, label: x.label };
        })
        .filter(function (x) { return x.href !== matchedTool.href; });
      arr.unshift({ href: matchedTool.href, label: matchedTool.label });
      if (arr.length > 4) arr = arr.slice(0, 4);
      localStorage.setItem(RECENT_KEY, JSON.stringify(arr));
    } catch (e) {}

    // 插入內嵌式「回饋留言與問題回報區」（串接 Web3Forms 一鍵直寄站長信箱）
    var mainEl = document.getElementById("main-content");
    if (!mainEl || document.getElementById("tool-feedback-strip")) return;
    var card = document.createElement("section");
    card.id = "tool-feedback-strip";
    card.className = "feedback-card";
    card.setAttribute("aria-label", "回饋留言與問題回報區");
    card.innerHTML =
      '<div class="feedback-card-head">' +
        "<h2>回饋留言 ＆ 問題回報</h2>" +
        '<span class="form-hint">免登入・直接送達站長信箱</span>' +
      "</div>" +
      '<div class="feedback-tags" role="group" aria-label="選擇回饋類型">' +
        '<button type="button" class="feedback-tag-btn active" data-fb-tag="回報計算／顯示問題">回報計算／顯示問題</button>' +
        '<button type="button" class="feedback-tag-btn" data-fb-tag="費率／票價已更新">費率／票價已更新</button>' +
        '<button type="button" class="feedback-tag-btn" data-fb-tag="許願新功能／新工具">許願新功能／新工具</button>' +
        '<button type="button" class="feedback-tag-btn" data-fb-tag="給諾瓦的鼓勵留言">給諾瓦的鼓勵留言</button>' +
      "</div>" +
      '<input type="checkbox" id="fb-botcheck" style="display:none;" tabindex="-1" autocomplete="off">' +
      '<div class="feedback-grid">' +
        '<div>' +
          '<label class="form-label" for="fb-name" style="font-size:0.82rem;">您的稱呼（選填）</label>' +
          '<input id="fb-name" class="input" type="text" placeholder="例如：匿名訪客、台北租屋族">' +
        "</div>" +
        '<div>' +
          '<label class="form-label" for="fb-reply" style="font-size:0.82rem;">回覆 Email（選填）</label>' +
          '<input id="fb-reply" class="input" type="email" placeholder="若希望站長回信可填寫 Email">' +
        "</div>" +
      "</div>" +
      '<div class="form-group" style="margin-bottom:0;">' +
        '<label class="form-label" for="fb-message" style="font-size:0.82rem;">留言或問題說明（目前頁面：' + matchedTool.label + "）</label>" +
        '<textarea id="fb-message" class="textarea" rows="3" placeholder="請描述您遇到的數字誤差、手機排版狀況、最新官方費率，或任何想跟諾瓦說的話..."></textarea>' +
      "</div>" +
      '<div id="fb-submit-status" class="status-badge neutral" style="display:none;margin-top:10px;" role="status" aria-live="polite"></div>' +
      '<div class="feedback-actions">' +
        '<button type="button" id="fb-send-btn" class="btn btn-primary btn-sm">立即送出回饋</button>' +
        '<button type="button" id="fb-copy-btn" class="btn btn-sm">一鍵複製內容</button>' +
        '<a class="btn btn-sm" href="/contact?page=' + encodeURIComponent(matchedTool.label) + '">完整聯絡資訊</a>' +
      "</div>" +
      '<p class="feedback-foot-note">保護隱私：僅在您主動按下「立即送出回饋」時，透過 Web3Forms 將此欄留言傳送至站長信箱（' + SITE_CONFIG.contactEmail + "）；上方計算機數值絕不傳送。</p>";
    mainEl.appendChild(card);

    var selectedTag = "回報計算／顯示問題";
    var tagBtns = card.querySelectorAll("[data-fb-tag]");
    tagBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedTag = btn.getAttribute("data-fb-tag");
        tagBtns.forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
      });
    });

    function buildFeedbackDraft() {
      var nameVal = (document.getElementById("fb-name").value || "").trim() || "匿名訪客";
      var replyVal = (document.getElementById("fb-reply").value || "").trim();
      var msgVal = (document.getElementById("fb-message").value || "").trim();
      var subject = "[日算集回饋] " + selectedTag + " - " + matchedTool.label;
      var body =
        "回饋類型：" + selectedTag + "\n" +
        "來源工具：" + matchedTool.label + " (" + window.location.href + ")\n" +
        "訪客稱呼：" + nameVal + "\n" +
        "聯繫方式：" + (replyVal || "無需回覆") + "\n" +
        "說明內容：\n" + (msgVal || "（請輸入您的留言或問題說明）");
      return { subject: subject, body: body, nameVal: nameVal, replyVal: replyVal, msgVal: msgVal, hasMsg: !!msgVal };
    }

    var sendBtn = document.getElementById("fb-send-btn");
    var statusEl = document.getElementById("fb-submit-status");

    sendBtn.addEventListener("click", function () {
      var d = buildFeedbackDraft();
      if (!d.hasMsg) {
        window.RisuanjiUI.showToast("請先輸入留言或問題說明再送出喔！");
        document.getElementById("fb-message").focus();
        return;
      }

      var botChecked = document.getElementById("fb-botcheck").checked;
      sendBtn.disabled = true;
      sendBtn.textContent = "傳送中...";
      statusEl.style.display = "inline-flex";
      statusEl.className = "status-badge neutral";
      statusEl.textContent = "正在將您的回饋傳送給站長諾瓦...";

      var payload = {
        access_key: SITE_CONFIG.web3formsKey,
        subject: d.subject,
        from_name: "日算集網站回饋（" + d.nameVal + "）",
        name: d.nameVal,
        botcheck: botChecked,
        回饋類型: selectedTag,
        來源工具: matchedTool.label,
        頁面網址: window.location.href,
        message: d.msgVal
      };
      if (d.replyVal && d.replyVal.indexOf("@") !== -1) {
        payload.email = d.replyVal;
        payload.replyto = d.replyVal;
      }

      fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.success) {
            statusEl.className = "status-badge ok";
            statusEl.textContent = "已成功送出！諾瓦將於 1~3 個工作天內檢視或回覆，感謝支持日算集~";
            document.getElementById("fb-message").value = "";
            window.RisuanjiUI.showToast("回饋已成功送出，感謝您！");
          } else {
            statusEl.className = "status-badge err";
            statusEl.textContent = "送出未成功，請改點「一鍵複製內容」寄至 " + SITE_CONFIG.contactEmail;
          }
        })
        .catch(function () {
          statusEl.className = "status-badge err";
          statusEl.textContent = "網路連線暫時無法送出，請改點「一鍵複製內容」寄至 " + SITE_CONFIG.contactEmail;
        })
        .finally(function () {
          sendBtn.disabled = false;
          sendBtn.textContent = "立即送出回饋";
        });
    });

    document.getElementById("fb-copy-btn").addEventListener("click", function () {
      var d = buildFeedbackDraft();
      var full = "收件人：" + SITE_CONFIG.contactEmail + "\n主旨：" + d.subject + "\n\n" + d.body;
      window.RisuanjiUI.copyText(full, "已複製回饋內容，可直接貼到 Gmail 寄給站長！");
    });
  }

  function renderSponsorModal() {
    if (document.getElementById("sponsor-modal")) return;

    var ecpayReady = SITE_CONFIG.ecpayUrl && SITE_CONFIG.ecpayUrl !== "#";
    var ecpayBtnLabel = ecpayReady ? "透過綠界 ECPay 贊助" : "透過綠界 ECPay 贊助（籌備中）";

    var backdrop = document.createElement("div");
    backdrop.id = "sponsor-modal";
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "sponsor-modal-title");
    backdrop.setAttribute("aria-hidden", "true");

    backdrop.innerHTML =
      '<div class="modal-dialog">' +
        '<div class="modal-head">' +
          '<h2 id="sponsor-modal-title">支持日算集持續運作</h2>' +
          '<button type="button" id="sponsor-close-btn" class="icon-btn" aria-label="關閉視窗">✕</button>' +
        "</div>" +
        '<p style="margin:0 0 8px;color:var(--text-secondary);font-size:0.92rem;">' +
          "感謝支持日算集~ 本站由諾瓦（Nova Helix）獨立維護，堅持無登入、免安裝、所有計算皆於本地瀏覽器即時完成，並持續追蹤台灣最新稅率、電價與雙鐵票價更新。" +
        "</p>" +
        '<div class="coffee-tip-box">' +
          "目前開放 NT$ 30 小額贊助，作為網域維護與持續更新台灣最新費率的心意支持；完全自願、不影響任何工具使用權限。" +
        "</div>" +
        '<div class="qr-placeholder">' +
          '<div class="qr-box">' +
            '<img src="' + SITE_CONFIG.ecpayQrImg + '" alt="綠界 ECPay 贊助收款 QR Code" loading="lazy">' +
          "</div>" +
          '<div style="font-size:0.84rem;font-weight:700;color:var(--text-primary);">手機掃描綠界 ECPay QR Code 贊助</div>' +
          '<div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">支援信用卡、ATM、超商代碼等多元付款方式</div>' +
        "</div>" +
        '<div class="modal-actions">' +
          '<a href="' + SITE_CONFIG.ecpayUrl + '" id="ecpay-sponsor-link" class="btn btn-primary btn-block"' +
            (ecpayReady ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + ecpayBtnLabel + "</a>" +
          '<button type="button" id="share-page-btn" class="btn btn-block">一鍵複製本頁連結分享</button>' +
        "</div>" +
        '<p style="margin:12px 0 0;font-size:0.76rem;color:var(--text-muted);text-align:center;">贊助純屬自願性支持，不影響任何工具使用權限。</p>' +
      "</div>";

    document.body.appendChild(backdrop);

    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) window.RisuanjiUI.closeSponsorModal();
    });

    document.getElementById("sponsor-close-btn").addEventListener("click", function () {
      window.RisuanjiUI.closeSponsorModal();
    });

    document.getElementById("ecpay-sponsor-link").addEventListener("click", function (e) {
      if (this.getAttribute("href") === "#") {
        e.preventDefault();
        window.RisuanjiUI.showToast("綠界 ECPay 收款連結正在申辦中，謝謝您的支持！您可先分享本站給朋友");
      }
    });

    document.getElementById("share-page-btn").addEventListener("click", function () {
      window.RisuanjiUI.copyText(window.location.href, "已複製本頁連結，歡迎分享給朋友！");
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && backdrop.classList.contains("open")) {
        window.RisuanjiUI.closeSponsorModal();
      }
    });
  }

  function bindGlobalEvents() {
    document.addEventListener("click", function (e) {
      var trigger = e.target.closest ? e.target.closest("[data-open-sponsor]") : null;
      if (trigger) {
        e.preventDefault();
        window.RisuanjiUI.openSponsorModal();
        return;
      }
      var printTrigger = e.target.closest ? e.target.closest("[data-print-report]") : null;
      if (printTrigger) {
        e.preventDefault();
        window.print();
        return;
      }
      var copyBox = e.target.closest ? e.target.closest("[data-copy-target]") : null;
      if (copyBox) {
        var targetId = copyBox.getAttribute("data-copy-target");
        var el = targetId ? document.getElementById(targetId) : null;
        if (el) {
          var val = (el.textContent || "").trim();
          if (val) window.RisuanjiUI.copyText(val, "已單獨複製：" + val);
        }
      }
    });

    // 鍵盤快捷鍵：按 / 跳至首頁搜尋框
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var tag = (document.activeElement && document.activeElement.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        var searchInput = document.getElementById("home-tool-search");
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
        }
      }
    });
  }

  function registerOfflineSW() {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("/sw.js").catch(function () {});
      });
    }
  }

  function renderBackToTop() {
    if (document.getElementById("back-to-top-btn")) return;
    var btn = document.createElement("button");
    btn.id = "back-to-top-btn";
    btn.type = "button";
    btn.className = "back-top-btn";
    btn.setAttribute("aria-label", "回到頁面頂部");
    btn.textContent = "↑ 回到頂部";
    document.body.appendChild(btn);

    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    function onScroll() {
      btn.classList.toggle("visible", window.scrollY > 380);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener("DOMContentLoaded", function () {
    renderHeader();
    renderFooter();
    renderSponsorModal();
    renderToolFeedbackStripAndTrack();
    renderBackToTop();
    bindGlobalEvents();
    applyTheme(initialTheme);
    applyStyle(initialStyle);
    applyFont(initialFont);
    registerOfflineSW();
  });
})();
