/* ==========================================================================
   日算集｜六大工具核心運算與純 CSS 互動預覽模組 (Vanilla JS)
   所有運算皆於使用者瀏覽器端即時執行，不傳送任何輸入資料至伺服器
   ========================================================================== */
(function (root) {
  "use strict";

  // --------------------------------------------------------------------------
  // Shared Formatters & Helpers
  // --------------------------------------------------------------------------
  function fmtNum(n) {
    if (!isFinite(n)) return "0";
    return Math.round(n).toLocaleString("zh-TW");
  }

  function fmtDec(n, digits) {
    if (!isFinite(n)) return "0";
    return Number(n).toLocaleString("zh-TW", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function copyWithToast(text, label) {
    if (typeof window !== "undefined" && window.RisuanjiUI) {
      window.RisuanjiUI.copyText(text, label || "已複製試算結果");
    }
  }

  function getUrlParams() {
    try {
      return new URLSearchParams(window.location.search || "");
    } catch (e) {
      return null;
    }
  }

  function buildShareUrl(paramsObj) {
    var base = window.location.origin + window.location.pathname;
    var sp = new URLSearchParams();
    Object.keys(paramsObj).forEach(function (k) {
      var v = paramsObj[k];
      if (v !== undefined && v !== null && v !== "") {
        sp.set(k, String(v));
      }
    });
    var qs = sp.toString();
    return qs ? base + "?" + qs : base;
  }

  // --------------------------------------------------------------------------
  // 1. 三聯式發票含稅／未稅、國字大寫、財政部最新 8 碼統編驗證
  // --------------------------------------------------------------------------
  function calcInvoice(amount, mode) {
    var val = Math.max(0, Math.round(Number(amount) || 0));
    var untaxed, tax, total;
    if (mode === "taxed") {
      total = val;
      untaxed = Math.round(total / 1.05);
      tax = total - untaxed;
    } else {
      untaxed = val;
      tax = Math.round(untaxed * 0.05);
      total = untaxed + tax;
    }
    return {
      untaxed: untaxed,
      tax: tax,
      total: total,
      chineseTotal: numberToChineseAccounting(total)
    };
  }

  function numberToChineseAccounting(num) {
    var n = Math.floor(Math.abs(Number(num) || 0));
    if (n === 0) return "零元整";
    if (n > 999999999999999) return "金額超出範圍";

    var digits = ["零", "壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"];
    var units = ["", "拾", "佰", "仟"];
    var bigUnits = ["", "萬", "億", "兆"];

    var groups = [];
    var temp = n;
    while (temp > 0) {
      groups.push(temp % 10000);
      temp = Math.floor(temp / 10000);
    }

    var result = "";
    var needZeroBetweenGroups = false;

    for (var g = groups.length - 1; g >= 0; g--) {
      var val = groups[g];
      if (val === 0) {
        if (result !== "") needZeroBetweenGroups = true;
        continue;
      }

      if (needZeroBetweenGroups || (result !== "" && val < 1000)) {
        result += "零";
      }
      needZeroBetweenGroups = false;

      var groupStr = "";
      var zeroInside = false;
      for (var p = 3; p >= 0; p--) {
        var d = Math.floor(val / Math.pow(10, p)) % 10;
        if (d === 0) {
          if (groupStr !== "") zeroInside = true;
        } else {
          if (zeroInside) {
            groupStr += "零";
            zeroInside = false;
          }
          groupStr += digits[d] + units[p];
        }
      }

      result += groupStr + bigUnits[g];
    }

    return result + "元整";
  }

  function validateTaxId(raw) {
    var clean = String(raw || "").trim();
    if (!clean) {
      return { status: "empty", valid: false, message: "請輸入 8 碼統一編號" };
    }
    if (!/^\d{8}$/.test(clean)) {
      return { status: "invalid", valid: false, message: "格式錯誤：統一編號須為 8 碼純數字" };
    }

    var weights = [1, 2, 1, 2, 1, 2, 4, 1];
    var d = clean.split("").map(Number);
    var sumOther = 0;

    for (var i = 0; i < 8; i++) {
      if (i === 6 && d[6] === 7) continue;
      var prod = d[i] * weights[i];
      sumOther += Math.floor(prod / 10) + (prod % 10);
    }

    var valid = false;
    var passedOld = false;
    var note = "";

    if (d[6] === 7) {
      var z1 = sumOther + 1;
      var z2 = sumOther + 0;
      valid = z1 % 5 === 0 || z2 % 5 === 0;
      passedOld = z1 % 10 === 0 || z2 % 10 === 0;
      if (valid) {
        note = "符合第 7 碼為 7 之特例檢核（總和 " + z1 + " 或 " + z2 + " 可被 5 整除）";
      }
    } else {
      valid = sumOther % 5 === 0;
      passedOld = sumOther % 10 === 0;
      if (valid) {
        note = passedOld
          ? "邏輯總和為 " + sumOther + "，可被 10 及 5 整除（相容新舊制）"
          : "邏輯總和為 " + sumOther + "，符合財政部 2023 年新制（可被 5 整除）";
      }
    }

    return {
      status: valid ? "valid" : "invalid",
      valid: valid,
      message: valid ? "統編檢核通過！" + note : "統編檢核未通過，請再次核對 8 碼數字是否誤植"
    };
  }

  // --------------------------------------------------------------------------
  // 2. 台灣電費 ＆ 租屋一度比較（台電 2025/10/01 調整後最新住宅 6 段累進電價）
  // --------------------------------------------------------------------------
  var ELEC_TIERS = [
    { name: "第 1 級", min: 0, max: 120, summer: 1.78, nonSummer: 1.78 },
    { name: "第 2 級", min: 120, max: 330, summer: 2.55, nonSummer: 2.26 },
    { name: "第 3 級", min: 330, max: 500, summer: 3.80, nonSummer: 3.13 },
    { name: "第 4 級", min: 500, max: 700, summer: 5.14, nonSummer: 4.24 },
    { name: "第 5 級", min: 700, max: 1000, summer: 6.44, nonSummer: 5.27 },
    { name: "第 6 級", min: 1000, max: Infinity, summer: 8.86, nonSummer: 7.03 }
  ];

  function calcElectricity(kwhInput, months, season, landlordRate) {
    var kwh = Math.max(0, Number(kwhInput) || 0);
    var m = months === 2 ? 2 : 1;
    var isSummer = season === "summer";
    var lRate = Math.max(0, Number(landlordRate) || 0);

    var breakdown = [];
    var taipowerTotal = 0;

    for (var i = 0; i < ELEC_TIERS.length; i++) {
      var t = ELEC_TIERS[i];
      var lower = t.min * m;
      var upper = t.max === Infinity ? Infinity : t.max * m;
      var rate = isSummer ? t.summer : t.nonSummer;
      var used = 0;
      if (kwh > lower) {
        used = Math.min(kwh, upper) - lower;
      }
      var cost = used * rate;
      taipowerTotal += cost;
      breakdown.push({
        tierIndex: i + 1,
        name: t.name,
        rangeLabel:
          t.max === Infinity
            ? lower + 1 + " 度以上"
            : (lower === 0 ? "1" : lower + 1) + "–" + upper + " 度",
        used: used,
        rate: rate,
        cost: cost
      });
    }

    var landlordTotal = kwh * lRate;
    var diff = landlordTotal - taipowerTotal;
    var avgTaipower = kwh > 0 ? taipowerTotal / kwh : 0;

    return {
      kwh: kwh,
      months: m,
      season: isSummer ? "summer" : "nonSummer",
      landlordRate: lRate,
      taipowerTotal: taipowerTotal,
      taipowerRounded: Math.round(taipowerTotal),
      avgTaipower: avgTaipower,
      landlordTotal: landlordTotal,
      landlordRounded: Math.round(landlordTotal),
      diff: diff,
      diffRounded: Math.round(diff),
      breakdown: breakdown
    };
  }

  // --------------------------------------------------------------------------
  // 3. 汽機車牌照稅 ＆ 燃料費（含純電動車 2030 免徵與法定馬力級距）
  // --------------------------------------------------------------------------
  var CAR_TAX_BRACKETS = [
    { label: "500 c.c. 以下", edge: "500c.c.", license: 1620, fuelGas: 2160, fuelDiesel: 1296 },
    { label: "501 – 600 c.c.", edge: "600c.c.", license: 2160, fuelGas: 2880, fuelDiesel: 1728 },
    { label: "601 – 1,200 c.c.", edge: "1200c.c.", license: 4320, fuelGas: 4320, fuelDiesel: 2592 },
    { label: "1,201 – 1,800 c.c.", edge: "1800c.c.", license: 7120, fuelGas: 4800, fuelDiesel: 2880 },
    { label: "1,801 – 2,400 c.c.", edge: "2400c.c.", license: 11230, fuelGas: 6180, fuelDiesel: 3708 },
    { label: "2,401 – 3,000 c.c.", edge: "3000c.c.", license: 15210, fuelGas: 7200, fuelDiesel: 4320 },
    { label: "3,001 – 3,600 c.c.", edge: "3600c.c.", license: 28220, fuelGas: 8640, fuelDiesel: 5184 },
    { label: "3,601 – 4,200 c.c.", edge: "4200c.c.", license: 28220, fuelGas: 9810, fuelDiesel: 5886 },
    { label: "4,201 – 4,800 c.c.", edge: "4800c.c.", license: 46170, fuelGas: 11220, fuelDiesel: 6732 },
    { label: "4,801 – 5,400 c.c.", edge: "5400c.c.", license: 46170, fuelGas: 12180, fuelDiesel: 7308 },
    { label: "5,401 – 6,000 c.c.", edge: "6000c.c.", license: 69690, fuelGas: 13080, fuelDiesel: 7848 },
    { label: "6,001 – 6,600 c.c.", edge: "6600c.c.", license: 69690, fuelGas: 13950, fuelDiesel: 8370 },
    { label: "6,601 – 7,200 c.c.", edge: "7200c.c.", license: 117000, fuelGas: 14910, fuelDiesel: 8946 },
    { label: "7,201 c.c. 以上", edge: "7201c.c.+", license: 117000, fuelGas: 15720, fuelDiesel: 9432 }
  ];

  var MOTO_TAX_BRACKETS = [
    { label: "50 c.c. 以下（輕型機車）", edge: "50c.c.", license: 0, fuel: 300 },
    { label: "51 – 125 c.c.（白牌常見）", edge: "125c.c.", license: 0, fuel: 450 },
    { label: "126 – 150 c.c.（白牌）", edge: "150c.c.", license: 0, fuel: 600 },
    { label: "151 – 250 c.c.（白牌大型）", edge: "250c.c.", license: 800, fuel: 600 },
    { label: "251 – 500 c.c.（黃牌重機）", edge: "500c.c.", license: 1620, fuel: 900 },
    { label: "501 – 600 c.c.（黃／紅牌）", edge: "600c.c.", license: 2160, fuel: 1200 },
    { label: "601 – 1,200 c.c.（紅牌重機）", edge: "1200c.c.", license: 4320, fuel: 1800 },
    { label: "1,201 – 1,800 c.c.（紅牌重機）", edge: "1800c.c.", license: 7120, fuel: 2010 },
    { label: "1,801 c.c. 以上", edge: "1801c.c.+", license: 11230, fuel: 2010 }
  ];

  var EV_TAX_BRACKETS = [
    { label: "38 HP 以下（38.6 PS 以下）", edge: "38 HP", statutoryLicense: 1620 },
    { label: "38.1 – 56 HP（38.7–56.8 PS）", edge: "56 HP", statutoryLicense: 2160 },
    { label: "56.1 – 83 HP（56.9–84.2 PS）", edge: "83 HP", statutoryLicense: 4320 },
    { label: "83.1 – 182 HP（84.3–184.7 PS）", edge: "182 HP", statutoryLicense: 7120 },
    { label: "182.1 – 262 HP（184.8–265.9 PS）", edge: "262 HP", statutoryLicense: 11230 },
    { label: "262.1 – 322 HP（266.0–326.8 PS）", edge: "322 HP", statutoryLicense: 15210 },
    { label: "322.1 – 414 HP（326.9–420.2 PS）", edge: "414 HP", statutoryLicense: 28220 },
    { label: "414.1 – 469 HP（420.3–476.0 PS）", edge: "469 HP", statutoryLicense: 46170 },
    { label: "469.1 – 509 HP（476.1–516.6 PS）", edge: "509 HP", statutoryLicense: 69690 },
    { label: "509.1 HP 以上（516.7 PS 以上）", edge: "509.1 HP+", statutoryLicense: 117000 }
  ];

  function calcVehicleTax(type, index, fuelType) {
    var idx = Math.max(0, Number(index) || 0);
    if (type === "car") {
      if (idx >= CAR_TAX_BRACKETS.length) idx = CAR_TAX_BRACKETS.length - 1;
      var b = CAR_TAX_BRACKETS[idx];
      var isDiesel = fuelType === "diesel";
      var fuel = isDiesel ? b.fuelDiesel : b.fuelGas;
      var total = b.license + fuel;
      var next = idx + 1 < CAR_TAX_BRACKETS.length ? CAR_TAX_BRACKETS[idx + 1] : null;
      var nextTotal = next ? next.license + (isDiesel ? next.fuelDiesel : next.fuelGas) : null;
      return {
        type: "car",
        label: b.label,
        license: b.license,
        fuel: fuel,
        total: total,
        exemptNote: null,
        nextLabel: next ? next.label : null,
        nextTotal: nextTotal,
        diffNext: nextTotal !== null ? nextTotal - total : 0,
        currentEdge: b.edge,
        nextEdgeStart: next ? next.label.split("–")[0].trim() : null
      };
    }

    if (type === "moto") {
      if (idx >= MOTO_TAX_BRACKETS.length) idx = MOTO_TAX_BRACKETS.length - 1;
      var m = MOTO_TAX_BRACKETS[idx];
      var mTotal = m.license + m.fuel;
      var mNext = idx + 1 < MOTO_TAX_BRACKETS.length ? MOTO_TAX_BRACKETS[idx + 1] : null;
      var mNextTotal = mNext ? mNext.license + mNext.fuel : null;
      return {
        type: "moto",
        label: m.label,
        license: m.license,
        fuel: m.fuel,
        total: mTotal,
        exemptNote: m.license === 0 ? "150 c.c. 以下機車免徵使用牌照稅" : null,
        nextLabel: mNext ? mNext.label : null,
        nextTotal: mNextTotal,
        diffNext: mNextTotal !== null ? mNextTotal - mTotal : 0,
        currentEdge: m.edge,
        nextEdgeStart: mNext ? mNext.label.split("–")[0].trim() : null
      };
    }

    // EV
    if (idx >= EV_TAX_BRACKETS.length) idx = EV_TAX_BRACKETS.length - 1;
    var ev = EV_TAX_BRACKETS[idx];
    var evNext = idx + 1 < EV_TAX_BRACKETS.length ? EV_TAX_BRACKETS[idx + 1] : null;
    return {
      type: "ev",
      label: ev.label,
      license: 0,
      fuel: 0,
      total: 0,
      statutoryLicense: ev.statutoryLicense,
      exemptNote: "純電動車免徵牌照稅與公路養管費優惠已延長至 2030 年 12 月 31 日（下方同時列出未來恢復課徵時之法定馬力牌照稅額供參考）",
      nextLabel: evNext ? evNext.label : null,
      nextTotal: evNext ? evNext.statutoryLicense : null,
      diffNext: evNext ? evNext.statutoryLicense - ev.statutoryLicense : 0,
      currentEdge: ev.edge,
      nextEdgeStart: evNext ? evNext.label.split("–")[0].trim() : null
    };
  }

  // --------------------------------------------------------------------------
  // 4. 中華郵政郵資 ＆ 便利包省錢比價
  // --------------------------------------------------------------------------
  function getLetterBase(weight) {
    if (weight <= 20) return 8;
    if (weight <= 50) return 16;
    if (weight <= 100) return 24;
    if (weight <= 250) return 40;
    if (weight <= 500) return 72;
    if (weight <= 1000) return 112;
    if (weight <= 2000) return 160;
    return null;
  }

  function calcPostage(weightInput, isRegistered, isPrompt) {
    var w = Math.max(1, Math.round(Number(weightInput) || 1));
    var regFee = isRegistered ? 20 : 0;
    var promptFee = isPrompt ? 7 : 0;
    var addLabel =
      isRegistered && isPrompt
        ? "限時掛號"
        : isRegistered
        ? "掛號"
        : isPrompt
        ? "限時"
        : "普通";

    var options = [];

    // 1. 信函 (上限 2000g)
    var letterBase = getLetterBase(w);
    options.push({
      id: "letter",
      name: "國內信函（" + addLabel + "）",
      eligible: letterBase !== null,
      price: letterBase !== null ? letterBase + regFee + promptFee : null,
      detail:
        letterBase !== null
          ? "基本資費 " + letterBase + " 元" + (regFee ? " + 掛號 20 元" : "") + (promptFee ? " + 限時 7 元" : "")
          : "超過信函 2,000 公克上限，請改寄包裹"
    });

    // 2. 小包 (上限 1000g, 每 100g 12元)
    var spEligible = w <= 1000;
    var spBase = spEligible ? Math.ceil(w / 100) * 12 : null;
    options.push({
      id: "small_packet",
      name: "國內小包（" + addLabel + "）",
      eligible: spEligible,
      price: spEligible ? spBase + regFee + promptFee : null,
      detail: spEligible
        ? "每 100g 計 12 元（基本 " + spBase + " 元" + (regFee ? " + 掛號 20 元" : "") + (promptFee ? " + 限時 7 元" : "") + "）"
        : "超過小包 1,000 公克上限"
    });

    // 3. 便利包 1 / 2 / 3 號包 (含掛號, 限重 1000g, 不適用限時)
    var bags = [
      { id: "bag1", name: "1 號便利包（橙色 16×28cm）", price: 36, bagCost: 1 },
      { id: "bag2", name: "2 號便利包（綠色 23×32cm）", price: 48, bagCost: 2 },
      { id: "bag3", name: "3 號便利包（藍色 28×38cm）", price: 60, bagCost: 3 }
    ];

    for (var i = 0; i < bags.length; i++) {
      var bag = bags[i];
      var bagOk = w <= 1000 && !isPrompt;
      var reason = "";
      if (w > 1000) reason = "超過便利包 1,000 公克限重";
      else if (isPrompt) reason = "便利包為普通掛號寄遞，不適用限時專送";
      else reason = "郵資已含掛號（專用紙袋／塑膠包材另購 " + bag.bagCost + " 元，本外島均一價）";

      options.push({
        id: bag.id,
        name: bag.name,
        eligible: bagOk,
        price: bagOk ? bag.price : null,
        bagCost: bag.bagCost,
        detail: reason
      });
    }

    var eligibleOptions = options.filter(function (o) {
      return o.eligible && o.price !== null;
    });

    var best = null;
    for (var j = 0; j < eligibleOptions.length; j++) {
      if (!best || eligibleOptions[j].price < best.price) {
        best = eligibleOptions[j];
      }
    }

    var letterOpt = options[0];
    var savedVsLetter =
      best && letterOpt.eligible && letterOpt.price !== null
        ? Math.max(0, letterOpt.price - best.price)
        : 0;

    return {
      weight: w,
      isRegistered: isRegistered,
      isPrompt: isPrompt,
      options: options,
      best: best,
      savedVsLetter: savedVsLetter
    };
  }

  // --------------------------------------------------------------------------
  // 5. 高鐵／台鐵搶票日期秒算機（含 Google 日曆純 URL 產生器）
  // --------------------------------------------------------------------------
  var WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

  function parseYMD(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function formatYMD(date) {
    var y = date.getFullYear();
    var mo = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + mo + "-" + d;
  }

  function formatYMDCompact(date) {
    var y = date.getFullYear();
    var mo = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return "" + y + mo + d;
  }

  function addDays(date, days) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + days);
    return d;
  }

  function calcTicketDates(rideDateStr, todayDate) {
    var ride = parseYMD(rideDateStr);
    if (!ride) return null;

    var baseToday = todayDate
      ? new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate())
      : (function () {
          var now = new Date();
          return new Date(now.getFullYear(), now.getMonth(), now.getDate());
        })();

    var dow = ride.getDay(); // 0=Sun, 6=Sat

    // 高鐵：乘車日前 29 天（含乘車當日）= 乘車日減 28 天；逢週五、六可預訂至四週後週日
    var thsrNormal = addDays(ride, -28);
    var thsrWeekendEarly = dow === 6 ? addDays(ride, -29) : dow === 0 ? addDays(ride, -30) : thsrNormal;
    var thsrHasWeekendBonus = dow === 6 || dow === 0;

    // 台鐵：乘車日前 28 天；遇週五可多預訂四週後週六、週日（週六 -29 天、週日 -30 天）
    var traDaysBefore = dow === 6 ? 29 : dow === 0 ? 30 : 28;
    var traOpen = addDays(ride, -traDaysBefore);

    function diffDays(target) {
      return Math.round((target.getTime() - baseToday.getTime()) / 86400000);
    }

    function buildGCalUrl(title, openDate, details) {
      var ymd = formatYMDCompact(openDate);
      var params = [
        "action=TEMPLATE",
        "text=" + encodeURIComponent(title),
        "dates=" + ymd + "T000000/" + ymd + "T003000",
        "ctz=Asia/Taipei",
        "details=" + encodeURIComponent(details)
      ];
      return "https://calendar.google.com/calendar/render?" + params.join("&");
    }

    var rideLabel = formatYMD(ride) + "（週" + WEEKDAYS[dow] + "）";

    return {
      rideDate: formatYMD(ride),
      rideWeekday: WEEKDAYS[dow],
      rideLabel: rideLabel,
      thsr: {
        openDate: formatYMD(thsrNormal),
        openWeekday: WEEKDAYS[thsrNormal.getDay()],
        earliestDate: formatYMD(thsrWeekendEarly),
        earliestWeekday: WEEKDAYS[thsrWeekendEarly.getDay()],
        hasWeekendBonus: thsrHasWeekendBonus,
        daysUntilOpen: diffDays(thsrNormal),
        daysUntilEarliest: diffDays(thsrWeekendEarly),
        gcalUrl: buildGCalUrl(
          "【高鐵搶票提醒】訂購 " + rideLabel + " 車票",
          thsrWeekendEarly,
          "預計搭車日：" +
            rideLabel +
            "\n高鐵一般 29 天（含當日）開放日：" +
            formatYMD(thsrNormal) +
            " 00:00" +
            (thsrHasWeekendBonus
              ? "\n週末週五連訂最早開放日：" + formatYMD(thsrWeekendEarly) + " 00:00"
              : "") +
            "\n提醒：連續假期疏運期以台灣高鐵官方專案公告為準。"
        )
      },
      tra: {
        openDate: formatYMD(traOpen),
        openWeekday: WEEKDAYS[traOpen.getDay()],
        daysBefore: traDaysBefore,
        hasWeekendBonus: dow === 6 || dow === 0,
        daysUntilOpen: diffDays(traOpen),
        gcalUrl: buildGCalUrl(
          "【台鐵搶票提醒】訂購 " + rideLabel + " 車票",
          traOpen,
          "預計搭車日：" +
            rideLabel +
            "\n台鐵開放訂票日：" +
            formatYMD(traOpen) +
            "（週" +
            WEEKDAYS[traOpen.getDay()] +
            "）00:00" +
            (dow === 6 || dow === 0 ? "\n適用週五多訂週六日規則（提前 " + traDaysBefore + " 天）" : "") +
            "\n提醒：連續假期疏運期以台鐵公司官方公告為準。"
        )
      }
    };
  }

  // --------------------------------------------------------------------------
  // 6. 高鐵／台鐵票價 ＆ 學生優惠一覽表
  // --------------------------------------------------------------------------
  var THSR_STATIONS = [
    "南港", "台北", "板橋", "桃園", "新竹", "苗栗",
    "台中", "彰化", "雲林", "嘉義", "台南", "左營"
  ];

  // 高鐵標準車廂對號座全票矩陣（12x12 對稱，新台幣元）
  var THSR_MATRIX = [
    [   0,   40,   70,  200,  330,  480,  750,  870,  970, 1120, 1390, 1530],
    [  40,    0,   40,  160,  290,  430,  700,  820,  930, 1080, 1350, 1490],
    [  70,   40,    0,  130,  260,  400,  670,  790,  900, 1050, 1320, 1460],
    [ 200,  160,  130,    0,  130,  280,  540,  670,  780,  920, 1190, 1330],
    [ 330,  290,  260,  130,    0,  140,  410,  540,  640,  790, 1060, 1200],
    [ 480,  430,  400,  280,  140,    0,  270,  390,  500,  640,  920, 1060],
    [ 750,  700,  670,  540,  410,  270,    0,  130,  230,  380,  650,  790],
    [ 870,  820,  790,  670,  540,  390,  130,    0,  110,  250,  530,  670],
    [ 970,  930,  900,  780,  640,  500,  230,  110,    0,  150,  420,  560],
    [1120, 1080, 1050,  920,  790,  640,  380,  250,  150,    0,  280,  410],
    [1390, 1350, 1320, 1190, 1060,  920,  650,  530,  420,  280,    0,  140],
    [1530, 1490, 1460, 1330, 1200, 1060,  790,  670,  560,  410,  140,    0]
  ];

  function thsrDiscount(fullFare, rate) {
    return Math.floor((fullFare * rate) / 5) * 5;
  }

  function calcThsrFares(fromIdx, toIdx) {
    var i = Number(fromIdx);
    var j = Number(toIdx);
    if (isNaN(i) || isNaN(j) || i < 0 || j < 0 || i >= THSR_STATIONS.length || j >= THSR_STATIONS.length) {
      return null;
    }
    var full = THSR_MATRIX[i][j];
    if (i === j || full === 0) {
      return { same: true, from: THSR_STATIONS[i], to: THSR_STATIONS[j], full: 0, rows: [] };
    }

    var specs = [
      { name: "標準車廂對號座全票", tag: "原價", fare: full },
      { name: "自由座全票", tag: "約 97 折", fare: thsrDiscount(full, 0.97) },
      { name: "早鳥 9 折", tag: "9 折", fare: thsrDiscount(full, 0.9) },
      { name: "大學生優惠 88 折", tag: "88 折", fare: thsrDiscount(full, 0.88) },
      { name: "早鳥 8 折", tag: "8 折", fare: thsrDiscount(full, 0.8) },
      { name: "大學生優惠 75 折", tag: "75 折", fare: thsrDiscount(full, 0.75) },
      { name: "早鳥 65 折", tag: "65 折", fare: thsrDiscount(full, 0.65) },
      { name: "大學生優惠 5 折", tag: "5 折", fare: thsrDiscount(full, 0.5) },
      { name: "敬老／愛心／孩童優待票", tag: "5 折", fare: thsrDiscount(full, 0.5) }
    ];

    var rows = specs.map(function (s) {
      return {
        name: s.name,
        tag: s.tag,
        fare: s.fare,
        save: Math.max(0, full - s.fare)
      };
    });

    return {
      same: false,
      from: THSR_STATIONS[i],
      to: THSR_STATIONS[j],
      full: full,
      rows: rows
    };
  }

  // 台鐵主要大站 2025/06/23 新票價參考表（自強號全票，區間車約為自強號 64%）
  var TRA_STATIONS = [
    "台北", "板橋", "桃園", "新竹", "台中", "嘉義", "台南", "高雄", "花蓮", "台東"
  ];

  // 自強號全票參考矩陣（新台幣元，依據 2025/06/23 調整後公開報導及遞遠遞減費率整理，實際以台鐵官網公告為準）
  var TRA_TZECHIANG_MATRIX = [
    //台北 板橋 桃園 新竹 台中 嘉義 台南 高雄 花蓮 台東
    [  0,  22,  99, 253, 500, 750, 891, 994, 583, 936], // 台北
    [ 22,   0,  78, 232, 479, 730, 872, 976, 604, 956], // 板橋
    [ 99,  78,   0, 155, 405, 661, 807, 914, 675, 1020], // 桃園
    [253, 232, 155,   0, 260, 524, 676, 789, 816, 1148], // 新竹
    [500, 479, 405, 260,   0, 275, 438, 560, 1032, 992], // 台中
    [750, 730, 661, 524, 275,   0, 173, 305, 1110, 748], // 嘉義
    [891, 872, 807, 676, 438, 173,   0, 138, 968, 598], // 台南
    [994, 976, 914, 789, 560, 305, 138,   0, 859, 486], // 高雄
    [583, 604, 675, 816, 1032, 1110, 968, 859,   0, 425], // 花蓮
    [936, 956, 1020, 1148, 992, 748, 598, 486, 425,   0]  // 台東
  ];

  function calcTraFares(fromIdx, toIdx) {
    var i = Number(fromIdx);
    var j = Number(toIdx);
    if (isNaN(i) || isNaN(j) || i < 0 || j < 0 || i >= TRA_STATIONS.length || j >= TRA_STATIONS.length) {
      return null;
    }
    var tz = TRA_TZECHIANG_MATRIX[i][j];
    if (i === j || tz === 0) {
      return { same: true, from: TRA_STATIONS[i], to: TRA_STATIONS[j], full: 0, rows: [] };
    }
    var chuKuang = Math.round(tz * 0.77);
    var localTrain = Math.max(15, Math.round(tz * 0.64));
    var halfTz = Math.round(tz * 0.5);
    var halfLocal = Math.max(8, Math.round(localTrain * 0.5));

    var specs = [
      { name: "自強號／新自強號（全票參考）", tag: "對號基準", fare: tz },
      { name: "莒光號（全票推估）", tag: "約 77 折", fare: chuKuang },
      { name: "區間車／區間快（全票推估）", tag: "約 64 折", fare: localTrain },
      { name: "自強號 敬老／愛心／孩童票", tag: "5 折", fare: halfTz },
      { name: "區間車 敬老／愛心／孩童票", tag: "5 折", fare: halfLocal }
    ];

    var rows = specs.map(function (s) {
      return {
        name: s.name,
        tag: s.tag,
        fare: s.fare,
        save: Math.max(0, tz - s.fare)
      };
    });

    return {
      same: false,
      from: TRA_STATIONS[i],
      to: TRA_STATIONS[j],
      full: tz,
      rows: rows
    };
  }

  // --------------------------------------------------------------------------
  // 7. 台股整張手續費 ＆ 證交稅試算（僅整張 1,000 股，不含當沖與零股）
  // --------------------------------------------------------------------------
  function calcStockFee(buyPriceInput, sellPriceInput, lotsInput, discountInput, assetType) {
    var buyPrice = Math.max(0, Number(buyPriceInput) || 0);
    var sellPrice = Math.max(0, Number(sellPriceInput) || 0);
    var lots = Math.max(1, Math.round(Number(lotsInput) || 1));
    var discount = Math.max(0.01, Math.min(1, Number(discountInput) || 1));
    var isEtf = assetType === "etf";
    var shares = lots * 1000;

    var buyVal = Math.round(buyPrice * shares);
    var sellVal = Math.round(sellPrice * shares);
    var feeRate = 0.001425 * discount;
    var taxRate = isEtf ? 0.001 : 0.003;

    var buyFee = buyVal > 0 ? Math.max(20, Math.floor(buyVal * feeRate)) : 0;
    var sellFee = sellVal > 0 ? Math.max(20, Math.floor(sellVal * feeRate)) : 0;
    var sellTax = sellVal > 0 ? Math.floor(sellVal * taxRate) : 0;

    var buyTotal = buyVal + buyFee;
    var sellNet = sellVal - sellFee - sellTax;
    var totalFees = buyFee + sellFee + sellTax;
    var profit = sellNet - buyTotal;
    var roiPct = buyTotal > 0 ? (profit / buyTotal) * 100 : 0;

    // 損益兩平賣價（考慮手續費比例與最低 20 元低消）
    var breakEvenPrice = 0;
    if (buyTotal > 0 && shares > 0) {
      var beByRate = buyTotal / (shares * (1 - feeRate - taxRate));
      var beByMinFee = (buyTotal + 20) / (shares * (1 - taxRate));
      breakEvenPrice = Math.max(beByRate, beByMinFee);
    }

    return {
      assetType: isEtf ? "etf" : "stock",
      buyPrice: buyPrice,
      sellPrice: sellPrice,
      lots: lots,
      shares: shares,
      discount: discount,
      taxRate: taxRate,
      buyVal: buyVal,
      sellVal: sellVal,
      buyFee: buyFee,
      sellFee: sellFee,
      sellTax: sellTax,
      totalFees: totalFees,
      buyTotal: buyTotal,
      sellNet: sellNet,
      profit: profit,
      roiPct: roiPct,
      breakEvenPrice: breakEvenPrice
    };
  }

  // Export pure calculators for testing & external inspection
  var CalcAPI = {
    calcInvoice: calcInvoice,
    numberToChineseAccounting: numberToChineseAccounting,
    validateTaxId: validateTaxId,
    calcElectricity: calcElectricity,
    calcVehicleTax: calcVehicleTax,
    calcPostage: calcPostage,
    calcTicketDates: calcTicketDates,
    calcThsrFares: calcThsrFares,
    calcTraFares: calcTraFares,
    calcStockFee: calcStockFee,
    THSR_STATIONS: THSR_STATIONS,
    TRA_STATIONS: TRA_STATIONS,
    CAR_TAX_BRACKETS: CAR_TAX_BRACKETS,
    MOTO_TAX_BRACKETS: MOTO_TAX_BRACKETS,
    EV_TAX_BRACKETS: EV_TAX_BRACKETS
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = CalcAPI;
  }
  if (root) {
    root.RisuanjiCalc = CalcAPI;
  }

  // --------------------------------------------------------------------------
  // DOM Initializers (Only run in browser)
  // --------------------------------------------------------------------------
  if (typeof document === "undefined") return;

  function initInvoicePage() {
    var amountEl = document.getElementById("inv-amount");
    if (!amountEl) return;

    var mode = "untaxed";
    var modeBtns = document.querySelectorAll("[data-inv-mode]");
    var taxIdEl = document.getElementById("inv-taxid");
    var buyerEl = document.getElementById("inv-buyer");
    var copyBtn = document.getElementById("inv-copy-btn");
    var cardBtn = document.getElementById("inv-card-btn");
    var shareBtn = document.getElementById("inv-share-btn");
    var resetBtn = document.getElementById("inv-reset-btn");
    var saveTaxBtn = document.getElementById("inv-save-taxid-btn");
    var savedWrap = document.getElementById("inv-saved-wrap");
    var savedList = document.getElementById("inv-saved-list");

    var TAX_BOOKMARK_KEY = "risuanji_saved_taxids";

    function loadSavedTaxIds() {
      try {
        var raw = localStorage.getItem(TAX_BOOKMARK_KEY);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    function saveTaxIdsList(arr) {
      try {
        localStorage.setItem(TAX_BOOKMARK_KEY, JSON.stringify(arr.slice(0, 12)));
      } catch (e) {}
    }

    function renderSavedTaxIds() {
      if (!savedWrap || !savedList) return;
      var items = loadSavedTaxIds();
      if (!items.length) {
        savedWrap.style.display = "none";
        savedList.innerHTML = "";
        return;
      }
      savedWrap.style.display = "block";
      savedList.innerHTML = items
        .map(function (item, idx) {
          var label = item.buyer ? item.buyer + "（" + item.taxId + "）" : item.taxId;
          return (
            '<span class="saved-tax-chip">' +
              '<button type="button" class="saved-tax-pick num" data-pick-tax-idx="' + idx + '">' + escapeHtml(label) + "</button>" +
              '<button type="button" class="saved-tax-del" data-del-tax-idx="' + idx + '" aria-label="刪除此收藏">×</button>' +
            "</span>"
          );
        })
        .join("");
    }

    // Restore from URL share params (amount & mode only; never exposes Tax ID)
    var q = getUrlParams();
    if (q) {
      if (q.get("amt") && !isNaN(Number(q.get("amt")))) amountEl.value = q.get("amt");
      if (q.get("mode") === "taxed" || q.get("mode") === "untaxed") {
        mode = q.get("mode");
        modeBtns.forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-inv-mode") === mode);
        });
      }
    }

    var outUntaxed = document.getElementById("inv-out-untaxed");
    var outTax = document.getElementById("inv-out-tax");
    var outTotal = document.getElementById("inv-out-total");
    var outChinese = document.getElementById("inv-out-chinese");
    var taxIdStatus = document.getElementById("inv-taxid-status");

    var preBuyer = document.getElementById("pre-inv-buyer");
    var preTaxBoxes = document.getElementById("pre-inv-taxboxes");
    var preUntaxed = document.getElementById("pre-inv-untaxed");
    var preTax = document.getElementById("pre-inv-tax");
    var preTotal = document.getElementById("pre-inv-total");
    var preChinese = document.getElementById("pre-inv-chinese");
    var preCnGrid = document.getElementById("pre-inv-cngrid");
    var preDate = document.getElementById("pre-inv-date");

    var lastRes = null;

    function renderCnDigitGrid(totalNum) {
      if (!preCnGrid) return;
      var units = ["億", "仟", "佰", "拾", "萬", "仟", "佰", "拾", "元"];
      var cnMap = ["零", "壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"];
      var n = Math.floor(Math.abs(Number(totalNum) || 0));
      if (n > 999999999) {
        preCnGrid.innerHTML =
          '<div style="grid-column:1/-1;font-size:0.78rem;color:var(--text-muted);text-align:center;padding:4px;">金額超過 9 位數（億位），請直接參考上方完整國字大寫</div>';
        return;
      }
      var str = String(n);
      var padLen = 9 - str.length;
      var html = "";
      for (var i = 0; i < 9; i++) {
        var ch = "—";
        if (n === 0) {
          ch = i === 8 ? "零" : "—";
        } else if (i >= padLen) {
          ch = cnMap[Number(str[i - padLen])];
        }
        html +=
          '<div class="cn-digit-cell">' +
            '<span class="cn-digit-unit">' + units[i] + "</span>" +
            '<span class="cn-digit-char">' + ch + "</span>" +
          "</div>";
      }
      preCnGrid.innerHTML = html;
    }

    function update() {
      var res = calcInvoice(amountEl.value, mode);
      lastRes = res;

      outUntaxed.textContent = "NT$ " + fmtNum(res.untaxed);
      outTax.textContent = "NT$ " + fmtNum(res.tax);
      outTotal.textContent = "NT$ " + fmtNum(res.total);
      outChinese.textContent = res.chineseTotal;

      preUntaxed.textContent = fmtNum(res.untaxed);
      preTax.textContent = fmtNum(res.tax);
      preTotal.textContent = fmtNum(res.total);
      preChinese.textContent = res.chineseTotal;
      renderCnDigitGrid(res.total);

      var now = new Date();
      var rocYear = now.getFullYear() - 1911;
      preDate.textContent =
        "中華民國 " + rocYear + " 年 " + (now.getMonth() + 1) + " 月 " + now.getDate() + " 日";

      var buyerName = (buyerEl.value || "").trim();
      preBuyer.textContent = buyerName || "（買受人抬頭示意）";

      var rawId = (taxIdEl.value || "").replace(/\D/g, "").slice(0, 8);
      if (taxIdEl.value !== rawId) taxIdEl.value = rawId;
      var check = validateTaxId(rawId);

      taxIdStatus.className =
        "status-badge " + (check.status === "valid" ? "ok" : check.status === "empty" ? "neutral" : "err");
      taxIdStatus.textContent = check.message;

      var boxesHtml = "";
      for (var i = 0; i < 8; i++) {
        boxesHtml += '<span class="taxid-cell num">' + (rawId[i] || "") + "</span>";
      }
      preTaxBoxes.innerHTML = boxesHtml;
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-inv-mode");
        modeBtns.forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        update();
      });
    });

    document.querySelectorAll("[data-inv-preset]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        amountEl.value = chip.getAttribute("data-inv-preset");
        update();
      });
    });

    amountEl.addEventListener("input", update);
    taxIdEl.addEventListener("input", update);
    buyerEl.addEventListener("input", update);

    if (saveTaxBtn) {
      saveTaxBtn.addEventListener("click", function () {
        var rawId = (taxIdEl.value || "").replace(/\D/g, "");
        var check = validateTaxId(rawId);
        if (!check.valid) {
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("請先輸入通過檢核的 8 碼統一編號再收藏");
          return;
        }
        var buyer = (buyerEl.value || "").trim().slice(0, 30);
        var items = loadSavedTaxIds().filter(function (x) { return x.taxId !== rawId; });
        items.unshift({ taxId: rawId, buyer: buyer });
        saveTaxIdsList(items);
        renderSavedTaxIds();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已將統編 " + rawId + " 收藏至本機瀏覽器");
      });
    }

    if (savedList) {
      savedList.addEventListener("click", function (e) {
        var pickBtn = e.target.closest ? e.target.closest("[data-pick-tax-idx]") : null;
        if (pickBtn) {
          var idx = Number(pickBtn.getAttribute("data-pick-tax-idx"));
          var items = loadSavedTaxIds();
          if (items[idx]) {
            taxIdEl.value = items[idx].taxId;
            buyerEl.value = items[idx].buyer || "";
            update();
            if (window.RisuanjiUI) window.RisuanjiUI.showToast("已帶入常用統編 " + items[idx].taxId);
          }
          return;
        }
        var delBtn = e.target.closest ? e.target.closest("[data-del-tax-idx]") : null;
        if (delBtn) {
          var dIdx = Number(delBtn.getAttribute("data-del-tax-idx"));
          var arr = loadSavedTaxIds();
          arr.splice(dIdx, 1);
          saveTaxIdsList(arr);
          renderSavedTaxIds();
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("已移除該筆統編收藏");
        }
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({ amt: amountEl.value, mode: mode });
        copyWithToast(url, "已複製試算結果連結（不含統編抬頭以保護隱私）");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var rows = [
          { label: "銷售額（未稅）", value: "NT$ " + fmtNum(lastRes.untaxed) },
          { label: "營業稅（5%）", value: "NT$ " + fmtNum(lastRes.tax) },
          { label: "總計（含稅）", value: "NT$ " + fmtNum(lastRes.total) }
        ];
        if (buyerEl.value.trim()) rows.unshift({ label: "買受人抬頭", value: buyerEl.value.trim() });
        if (taxIdEl.value.trim()) rows.unshift({ label: "統一編號", value: taxIdEl.value.trim() });
        window.RisuanjiUI.downloadResultCard({
          title: "三聯式發票 5% 試算結果",
          subtitle: mode === "taxed" ? "換算方向：含稅反推未稅（÷1.05）" : "換算方向：未稅算含稅（＋5%）",
          highlightLabel: "總計新台幣（會計國字大寫）",
          highlightValue: lastRes.chineseTotal,
          rows: rows,
          filename: "risuanji-invoice-" + lastRes.total + ".png"
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        mode = "untaxed";
        modeBtns.forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-inv-mode") === "untaxed");
        });
        amountEl.value = "10000";
        taxIdEl.value = "";
        buyerEl.value = "";
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設發票試算欄位");
      });
    }

    // 二聯式／三聯式說明切換
    var kindBtns = document.querySelectorAll("[data-inv-kind]");
    var kindNote = document.getElementById("inv-kind-note");
    kindBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var k = btn.getAttribute("data-inv-kind");
        kindBtns.forEach(function (b) { b.classList.toggle("active", b === btn); });
        if (kindNote) kindNote.style.display = k === "dup" ? "block" : "none";
      });
    });

    // 多列品項明細自動加總
    var linesWrap = document.getElementById("inv-lines-wrap");
    var linesSumEl = document.getElementById("inv-lines-sum");
    var addLineBtn = document.getElementById("inv-line-add");
    var applyLineBtn = document.getElementById("inv-line-apply");
    var lineItems = [
      { name: "設計服務費", qty: 1, price: 6000 },
      { name: "網站維護費", qty: 2, price: 2000 }
    ];

    function calcLinesSum() {
      return lineItems.reduce(function (acc, it) {
        return acc + Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.price) || 0);
      }, 0);
    }

    function renderLineItems() {
      if (!linesWrap || !linesSumEl) return;
      linesWrap.innerHTML = lineItems
        .map(function (it, idx) {
          return (
            '<div class="line-item-row">' +
              '<input class="input" style="padding:6px 8px;font-size:0.82rem;" data-li-field="name" data-li-idx="' + idx + '" value="' + escapeHtml(it.name) + '" placeholder="品名">' +
              '<input class="input num" type="number" min="0" step="1" style="padding:6px 8px;font-size:0.82rem;" data-li-field="qty" data-li-idx="' + idx + '" value="' + it.qty + '" placeholder="數量">' +
              '<input class="input num" type="number" min="0" step="1" style="padding:6px 8px;font-size:0.82rem;" data-li-field="price" data-li-idx="' + idx + '" value="' + it.price + '" placeholder="單價">' +
              '<button type="button" class="btn btn-sm" data-li-del="' + idx + '" aria-label="刪除品項">×</button>' +
            "</div>"
          );
        })
        .join("");
      linesSumEl.textContent = "品項小計：NT$ " + fmtNum(calcLinesSum());
    }

    if (linesWrap && addLineBtn && applyLineBtn) {
      linesWrap.addEventListener("input", function (e) {
        var f = e.target.getAttribute("data-li-field");
        var idx = Number(e.target.getAttribute("data-li-idx"));
        if (f && !isNaN(idx) && lineItems[idx]) {
          lineItems[idx][f] = f === "name" ? e.target.value : Number(e.target.value) || 0;
          linesSumEl.textContent = "品項小計：NT$ " + fmtNum(calcLinesSum());
        }
      });
      linesWrap.addEventListener("click", function (e) {
        var del = e.target.getAttribute("data-li-del");
        if (del !== null && lineItems.length > 1) {
          lineItems.splice(Number(del), 1);
          renderLineItems();
        }
      });
      addLineBtn.addEventListener("click", function () {
        if (lineItems.length >= 6) {
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("最多可新增 6 列品項");
          return;
        }
        lineItems.push({ name: "品項 " + (lineItems.length + 1), qty: 1, price: 1000 });
        renderLineItems();
      });
      applyLineBtn.addEventListener("click", function () {
        var totalLines = Math.round(calcLinesSum());
        amountEl.value = String(totalLines);
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已將品項小計 NT$ " + fmtNum(totalLines) + " 帶入上方金額");
      });
      renderLineItems();
    }

    // 本機發票最近 5 筆試算紀錄
    var invHistList = document.getElementById("inv-history-list");
    var invHistSave = document.getElementById("inv-history-save");
    var invHistClear = document.getElementById("inv-history-clear");

    function renderInvHistory() {
      if (!invHistList || !window.RisuanjiUI) return;
      var items = window.RisuanjiUI.loadHistory("invoice");
      if (!items.length) {
        invHistList.innerHTML = '<div style="font-size:0.8rem;color:var(--text-muted);">尚無本機紀錄，點擊下方「記下目前試算」即可保存。</div>';
        return;
      }
      invHistList.innerHTML = items
        .map(function (it, idx) {
          return (
            '<div class="history-item">' +
              '<div><strong>' + escapeHtml(it.summary) + '</strong><div class="history-item-meta num">' + escapeHtml(it.sub) + " · " + escapeHtml(it.time || "") + "</div></div>" +
              '<button type="button" class="btn btn-sm" data-inv-hist-idx="' + idx + '">還原</button>' +
            "</div>"
          );
        })
        .join("");
    }

    if (invHistSave && invHistClear && invHistList) {
      invHistSave.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        window.RisuanjiUI.saveHistory("invoice", {
          key: mode + "_" + amountEl.value,
          amt: amountEl.value,
          mode: mode,
          summary: "含稅 NT$ " + fmtNum(lastRes.total) + "（未稅 " + fmtNum(lastRes.untaxed) + "）",
          sub: lastRes.chineseTotal
        });
        renderInvHistory();
        window.RisuanjiUI.showToast("已記下此筆發票試算至本機瀏覽器");
      });
      invHistClear.addEventListener("click", function () {
        if (window.RisuanjiUI) {
          window.RisuanjiUI.clearHistory("invoice");
          renderInvHistory();
          window.RisuanjiUI.showToast("已清空發票試算紀錄");
        }
      });
      invHistList.addEventListener("click", function (e) {
        var idxAttr = e.target.getAttribute("data-inv-hist-idx");
        if (idxAttr === null || !window.RisuanjiUI) return;
        var items = window.RisuanjiUI.loadHistory("invoice");
        var picked = items[Number(idxAttr)];
        if (picked) {
          mode = picked.mode || "untaxed";
          modeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-inv-mode") === mode); });
          amountEl.value = picked.amt;
          update();
          window.RisuanjiUI.showToast("已還原該筆試算數值");
        }
      });
      renderInvHistory();
    }

    renderSavedTaxIds();

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      var idStr = taxIdEl.value ? "\n統一編號：" + taxIdEl.value : "";
      var buyerStr = buyerEl.value ? "\n買受人：" + buyerEl.value : "";
      var text =
        "【三聯式發票試算結果】" +
        buyerStr +
        idStr +
        "\n銷售額（未稅）：NT$ " + fmtNum(lastRes.untaxed) +
        "\n營業稅（5%）：NT$ " + fmtNum(lastRes.tax) +
        "\n總計（含稅）：NT$ " + fmtNum(lastRes.total) +
        "\n國字大寫：" + lastRes.chineseTotal;
      copyWithToast(text, "已複製發票金額與國字大寫");
    });

    update();
  }

  function initElectricityPage() {
    var kwhEl = document.getElementById("elec-kwh");
    if (!kwhEl) return;

    var months = 2;
    var season = "summer";
    var landlordEl = document.getElementById("elec-landlord-rate");
    var copyBtn = document.getElementById("elec-copy-btn");
    var cardBtn = document.getElementById("elec-card-btn");
    var shareBtn = document.getElementById("elec-share-btn");
    var resetBtn = document.getElementById("elec-reset-btn");
    var splitSummerEl = document.getElementById("elec-split-summer");
    var splitNonEl = document.getElementById("elec-split-nonsummer");
    var splitResEl = document.getElementById("elec-split-result");

    var q = getUrlParams();
    if (q) {
      if (q.get("kwh") && !isNaN(Number(q.get("kwh")))) kwhEl.value = q.get("kwh");
      if (q.get("m") === "1" || q.get("m") === "2") {
        months = Number(q.get("m"));
        document.querySelectorAll("[data-elec-months]").forEach(function (b) {
          b.classList.toggle("active", Number(b.getAttribute("data-elec-months")) === months);
        });
      }
      if (q.get("s") === "summer" || q.get("s") === "nonSummer") {
        season = q.get("s");
        document.querySelectorAll("[data-elec-season]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-elec-season") === season);
        });
      }
      if (q.get("lr") && !isNaN(Number(q.get("lr")))) landlordEl.value = q.get("lr");
    }

    var outTaipower = document.getElementById("elec-out-taipower");
    var outAvg = document.getElementById("elec-out-avg");
    var outLandlord = document.getElementById("elec-out-landlord");
    var outDiff = document.getElementById("elec-out-diff");
    var waterfallEl = document.getElementById("elec-waterfall");
    var cmpTpVal = document.getElementById("cmp-tp-val");
    var cmpLlVal = document.getElementById("cmp-ll-val");
    var cmpTpBar = document.getElementById("cmp-tp-bar");
    var cmpLlBar = document.getElementById("cmp-ll-bar");
    var cmpCallout = document.getElementById("cmp-callout");
    var seasonTipEl = document.getElementById("elec-season-tip");
    var appWattEl = document.getElementById("elec-app-watt");
    var appHoursEl = document.getElementById("elec-app-hours");
    var appResultEl = document.getElementById("elec-app-result");
    var appAddBtn = document.getElementById("elec-app-add-btn");

    var lastRes = null;

    function updateApplianceEst() {
      if (!appWattEl || !appHoursEl || !appResultEl) return;
      var w = Number(appWattEl.value) || 0;
      var h = Math.max(0, Number(appHoursEl.value) || 0);
      var kwhMonth = Math.round((w * h * 30) / 1000);
      var kwhTwo = kwhMonth * 2;
      appResultEl.textContent = "推估單月約 " + fmtNum(kwhMonth) + " 度（雙月約 " + fmtNum(kwhTwo) + " 度）";
    }

    function update() {
      var res = calcElectricity(kwhEl.value, months, season, landlordEl.value);
      lastRes = res;

      outTaipower.textContent = "NT$ " + fmtNum(res.taipowerRounded);
      outAvg.textContent = "平均每度 " + fmtDec(res.avgTaipower, 2) + " 元";
      outLandlord.textContent = "NT$ " + fmtNum(res.landlordRounded);
      var diffSign = res.diffRounded > 0 ? "+" : "";
      outDiff.textContent = diffSign + "NT$ " + fmtNum(res.diffRounded);

      var maxTierCost = 1;
      res.breakdown.forEach(function (b) {
        if (b.cost > maxTierCost) maxTierCost = b.cost;
      });

      waterfallEl.innerHTML = res.breakdown
        .map(function (b) {
          var pct = b.cost > 0 ? Math.max(4, Math.round((b.cost / maxTierCost) * 100)) : 0;
          return (
            '<div class="wf-row">' +
              '<div class="wf-label">' +
                escapeHtml(b.name) + " (" + b.rate.toFixed(2) + "元)" +
                "<small>" + escapeHtml(b.rangeLabel) + "・用 " + fmtNum(b.used) + " 度</small>" +
              "</div>" +
              '<div class="wf-track">' +
                '<div class="wf-bar wf-tier-' + b.tierIndex + '" style="width:' + pct + '%"></div>' +
              "</div>" +
              '<div class="wf-cost num">$' + fmtNum(Math.round(b.cost)) + "</div>" +
            "</div>"
          );
        })
        .join("");

      var maxCmp = Math.max(res.taipowerTotal, res.landlordTotal, 1);
      cmpTpVal.textContent = "NT$ " + fmtNum(res.taipowerRounded) + "（均價 " + fmtDec(res.avgTaipower, 2) + " 元/度）";
      cmpLlVal.textContent = "NT$ " + fmtNum(res.landlordRounded) + "（每度 " + fmtDec(res.landlordRate, 1) + " 元）";
      cmpTpBar.style.width = Math.round((res.taipowerTotal / maxCmp) * 100) + "%";
      cmpLlBar.style.width = Math.round((res.landlordTotal / maxCmp) * 100) + "%";

      if (res.diffRounded > 0) {
        cmpCallout.className = "diff-callout status-badge warn";
        cmpCallout.textContent =
          "房東收費比台電累進帳單貴 NT$ " +
          fmtNum(res.diffRounded) +
          "（每度多付約 " +
          fmtDec(res.landlordRate - res.avgTaipower, 2) +
          " 元）";
      } else if (res.diffRounded < 0) {
        cmpCallout.className = "diff-callout status-badge ok";
        cmpCallout.textContent =
          "因用電跨入高段級距，房東每度 " +
          fmtDec(res.landlordRate, 1) +
          " 元反而比台電單獨計費省 NT$ " +
          fmtNum(Math.abs(res.diffRounded));
      } else {
        cmpCallout.className = "diff-callout status-badge neutral";
        cmpCallout.textContent = "台電帳單與房東收費金額相同";
      }

      if (seasonTipEl) {
        var altSeason = season === "summer" ? "nonSummer" : "summer";
        var altRes = calcElectricity(kwhEl.value, months, altSeason, landlordEl.value);
        var sDiff = Math.abs(res.taipowerRounded - altRes.taipowerRounded);
        seasonTipEl.textContent =
          season === "summer"
            ? "季節參考：相同 " + fmtNum(res.kwh) + " 度若於非夏月（10–5 月）計費約 NT$ " + fmtNum(altRes.taipowerRounded) + "（夏月多 NT$ " + fmtNum(sDiff) + "）"
            : "季節參考：相同 " + fmtNum(res.kwh) + " 度若於夏月（6–9 月）計費約 NT$ " + fmtNum(altRes.taipowerRounded) + "（夏月將多出 NT$ " + fmtNum(sDiff) + "）";
      }

      updateCrossSeasonSplit();
      updateAbAnnualCompare();
    }

    // 分租套房多房公電分攤
    var sharedBillEl = document.getElementById("elec-shared-bill");
    var roomEls = [1, 2, 3, 4].map(function (n) { return document.getElementById("elec-room-" + n); });
    var sharedResEl = document.getElementById("elec-shared-result");

    function updateSharedRooms() {
      if (!sharedBillEl || !sharedResEl) return;
      var bill = Math.max(0, Number(sharedBillEl.value) || 0);
      var kwhs = roomEls.map(function (el) { return el ? Math.max(0, Number(el.value) || 0) : 0; });
      var sumKwh = kwhs.reduce(function (a, b) { return a + b; }, 0);
      if (sumKwh <= 0) {
        sharedResEl.textContent = "請至少輸入一間房間的分表度數（大於 0 度）";
        return;
      }
      var perKwh = bill / sumKwh;
      var names = ["A 房", "B 房", "C 房", "D 房"];
      var lines = ['<div style="font-weight:700;margin-bottom:4px;">實攤均價（含公電）：' + fmtDec(perKwh, 2) + " 元／度（總分表 " + fmtNum(sumKwh) + " 度）</div>"];
      kwhs.forEach(function (k, idx) {
        if (k > 0) {
          lines.push("・" + names[idx] + "（" + fmtNum(k) + " 度）：<strong>NT$ " + fmtNum(Math.round(k * perKwh)) + "</strong>");
        }
      });
      sharedResEl.innerHTML = lines.join("<br>");
    }

    // A 房 vs B 房 全年電費雙方案比較（4 個月夏月 + 8 個月非夏月）
    var abRateAEl = document.getElementById("elec-ab-rate-a");
    var abRateBEl = document.getElementById("elec-ab-rate-b");
    var abResEl = document.getElementById("elec-ab-result");

    function updateAbAnnualCompare() {
      if (!abRateAEl || !abRateBEl || !abResEl) return;
      var kwhPerPeriod = Math.max(0, Number(kwhEl.value) || 0);
      var monthlyKwh = months === 2 ? kwhPerPeriod / 2 : kwhPerPeriod;
      var rA = Math.max(0, Number(abRateAEl.value) || 0);
      var rB = Math.max(0, Number(abRateBEl.value) || 0);

      var tpSummerMonth = calcElectricity(monthlyKwh, 1, "summer", 0).taipowerTotal;
      var tpNonMonth = calcElectricity(monthlyKwh, 1, "nonSummer", 0).taipowerTotal;
      var tpAnnual = Math.round(tpSummerMonth * 4 + tpNonMonth * 8);

      var costA = rA === 0 ? tpAnnual : Math.round(monthlyKwh * 12 * rA);
      var costB = rB === 0 ? tpAnnual : Math.round(monthlyKwh * 12 * rB);
      var labelA = rA === 0 ? "方案 A（台電獨立表）" : "方案 A（" + rA + "元/度）";
      var labelB = rB === 0 ? "方案 B（台電獨立表）" : "方案 B（" + rB + "元/度）";
      var gap = Math.abs(costB - costA);
      var cheaper = costA <= costB ? labelA : labelB;
      abResEl.textContent =
        labelA + " 年約 NT$ " + fmtNum(costA) + " vs. " + labelB + " 年約 NT$ " + fmtNum(costB) +
        " → " + cheaper + " 每年省 NT$ " + fmtNum(gap);
    }

    function updateCrossSeasonSplit() {
      if (!splitSummerEl || !splitNonEl || !splitResEl) return;
      var sd = Math.max(0, Number(splitSummerEl.value) || 0);
      var nd = Math.max(0, Number(splitNonEl.value) || 0);
      var totalDays = sd + nd;
      if (totalDays <= 0) {
        splitResEl.textContent = "請輸入夏月與非夏月天數（合計須大於 0 天）";
        return;
      }
      var kwh = Math.max(0, Number(kwhEl.value) || 0);
      var sumCost = calcElectricity(kwh, months, "summer", landlordEl.value).taipowerTotal;
      var nonCost = calcElectricity(kwh, months, "nonSummer", landlordEl.value).taipowerTotal;
      var blended = Math.round((sumCost * sd + nonCost * nd) / totalDays);
      var avg = kwh > 0 ? blended / kwh : 0;
      splitResEl.textContent =
        "跨季比例拆算（夏 " + sd + " 天／非夏 " + nd + " 天）：約 NT$ " + fmtNum(blended) + "（均價 " + fmtDec(avg, 2) + " 元/度）";
    }

    document.querySelectorAll("[data-elec-months]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        months = Number(btn.getAttribute("data-elec-months"));
        document.querySelectorAll("[data-elec-months]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        update();
      });
    });

    document.querySelectorAll("[data-elec-season]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        season = btn.getAttribute("data-elec-season");
        document.querySelectorAll("[data-elec-season]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        update();
      });
    });

    document.querySelectorAll("[data-elec-preset]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        kwhEl.value = chip.getAttribute("data-elec-preset");
        update();
      });
    });

    kwhEl.addEventListener("input", update);
    landlordEl.addEventListener("input", update);

    if (appWattEl && appHoursEl && appAddBtn) {
      appWattEl.addEventListener("change", updateApplianceEst);
      appHoursEl.addEventListener("input", updateApplianceEst);
      appAddBtn.addEventListener("click", function () {
        var w = Number(appWattEl.value) || 0;
        var h = Math.max(0, Number(appHoursEl.value) || 0);
        var addKwh = Math.round(((w * h * 30) / 1000) * months);
        var cur = Math.max(0, Number(kwhEl.value) || 0);
        kwhEl.value = String(cur + addKwh);
        update();
        if (window.RisuanjiUI) {
          window.RisuanjiUI.showToast("已加入 " + fmtNum(addKwh) + " 度至上方總用電度數");
        }
      });
      updateApplianceEst();
    }

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      var periodStr = lastRes.months === 2 ? "2 個月一期" : "單月";
      var seasonStr = lastRes.season === "summer" ? "夏月（6–9月）" : "非夏月";
      var text =
        "【台灣電費試算結果】\n" +
        "期別／季節：" + periodStr + "・" + seasonStr + "\n" +
        "總用電度數：" + fmtNum(lastRes.kwh) + " 度\n" +
        "台電累進電費：NT$ " + fmtNum(lastRes.taipowerRounded) + "（平均 " + fmtDec(lastRes.avgTaipower, 2) + " 元/度）\n" +
        "房東收費（每度 " + lastRes.landlordRate + " 元）：NT$ " + fmtNum(lastRes.landlordRounded) + "\n" +
        "價差：" + (lastRes.diffRounded >= 0 ? "房東多收 NT$ " : "房東較省 NT$ ") + fmtNum(Math.abs(lastRes.diffRounded));
      copyWithToast(text, "已複製電費與租屋對比結果");
    });

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          kwh: kwhEl.value,
          m: months,
          s: season,
          lr: landlordEl.value
        });
        copyWithToast(url, "已複製電費試算連結，打開即可看到相同結果");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var pStr = lastRes.months === 2 ? "2 個月一期" : "單月";
        var sStr = lastRes.season === "summer" ? "夏月（6–9月）" : "非夏月";
        window.RisuanjiUI.downloadResultCard({
          title: "台灣電費 ＆ 租屋一度比較",
          subtitle: pStr + "・" + sStr + "・總用電 " + fmtNum(lastRes.kwh) + " 度",
          highlightLabel: "台電 6 段累進帳單試算",
          highlightValue: "NT$ " + fmtNum(lastRes.taipowerRounded) + "（均價 " + fmtDec(lastRes.avgTaipower, 2) + " 元/度）",
          rows: [
            { label: "總用電度數", value: fmtNum(lastRes.kwh) + " 度" },
            { label: "房東收費（每度 " + fmtDec(lastRes.landlordRate, 1) + " 元）", value: "NT$ " + fmtNum(lastRes.landlordRounded) },
            { label: "房東 vs. 台電價差", value: (lastRes.diffRounded >= 0 ? "房東多收 NT$ " : "房東較省 NT$ ") + fmtNum(Math.abs(lastRes.diffRounded)) }
          ],
          filename: "risuanji-electricity-" + lastRes.kwh + "kwh.png"
        });
      });
    }

    if (splitSummerEl && splitNonEl) {
      splitSummerEl.addEventListener("input", updateCrossSeasonSplit);
      splitNonEl.addEventListener("input", updateCrossSeasonSplit);
    }

    if (sharedBillEl) {
      sharedBillEl.addEventListener("input", updateSharedRooms);
      roomEls.forEach(function (el) {
        if (el) el.addEventListener("input", updateSharedRooms);
      });
      updateSharedRooms();
    }

    if (abRateAEl && abRateBEl) {
      abRateAEl.addEventListener("input", updateAbAnnualCompare);
      abRateBEl.addEventListener("input", updateAbAnnualCompare);
    }

    // 電費本機最近 5 筆試算紀錄
    var elecHistList = document.getElementById("elec-history-list");
    var elecHistSave = document.getElementById("elec-history-save");
    var elecHistClear = document.getElementById("elec-history-clear");

    function renderElecHistory() {
      if (!elecHistList || !window.RisuanjiUI) return;
      var items = window.RisuanjiUI.loadHistory("electricity");
      if (!items.length) {
        elecHistList.innerHTML = '<div style="font-size:0.8rem;color:var(--text-muted);">尚無本機紀錄，點擊下方「記下目前試算」即可保存。</div>';
        return;
      }
      elecHistList.innerHTML = items
        .map(function (it, idx) {
          return (
            '<div class="history-item">' +
              '<div><strong>' + escapeHtml(it.summary) + '</strong><div class="history-item-meta num">' + escapeHtml(it.sub) + " · " + escapeHtml(it.time || "") + "</div></div>" +
              '<button type="button" class="btn btn-sm" data-elec-hist-idx="' + idx + '">還原</button>' +
            "</div>"
          );
        })
        .join("");
    }

    if (elecHistSave && elecHistClear && elecHistList) {
      elecHistSave.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        window.RisuanjiUI.saveHistory("electricity", {
          key: lastRes.kwh + "_" + lastRes.months + "_" + lastRes.season + "_" + lastRes.landlordRate,
          kwh: lastRes.kwh,
          months: lastRes.months,
          season: lastRes.season,
          lr: lastRes.landlordRate,
          summary: fmtNum(lastRes.kwh) + " 度｜台電 NT$ " + fmtNum(lastRes.taipowerRounded),
          sub: (lastRes.months === 2 ? "雙月" : "單月") + "・" + (lastRes.season === "summer" ? "夏月" : "非夏月") + "・房東 NT$ " + fmtNum(lastRes.landlordRounded)
        });
        renderElecHistory();
        window.RisuanjiUI.showToast("已記下此筆電費試算至本機瀏覽器");
      });
      elecHistClear.addEventListener("click", function () {
        if (window.RisuanjiUI) {
          window.RisuanjiUI.clearHistory("electricity");
          renderElecHistory();
          window.RisuanjiUI.showToast("已清空電費試算紀錄");
        }
      });
      elecHistList.addEventListener("click", function (e) {
        var idxAttr = e.target.getAttribute("data-elec-hist-idx");
        if (idxAttr === null || !window.RisuanjiUI) return;
        var items = window.RisuanjiUI.loadHistory("electricity");
        var picked = items[Number(idxAttr)];
        if (picked) {
          months = picked.months === 1 ? 1 : 2;
          season = picked.season === "nonSummer" ? "nonSummer" : "summer";
          document.querySelectorAll("[data-elec-months]").forEach(function (b) {
            b.classList.toggle("active", Number(b.getAttribute("data-elec-months")) === months);
          });
          document.querySelectorAll("[data-elec-season]").forEach(function (b) {
            b.classList.toggle("active", b.getAttribute("data-elec-season") === season);
          });
          kwhEl.value = String(picked.kwh);
          landlordEl.value = String(picked.lr);
          update();
          window.RisuanjiUI.showToast("已還原該筆電費試算");
        }
      });
      renderElecHistory();
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        months = 2;
        season = "summer";
        document.querySelectorAll("[data-elec-months]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-elec-months") === "2");
        });
        document.querySelectorAll("[data-elec-season]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-elec-season") === "summer");
        });
        kwhEl.value = "650";
        landlordEl.value = "5";
        if (splitSummerEl) splitSummerEl.value = "30";
        if (splitNonEl) splitNonEl.value = "30";
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設電費試算條件");
      });
    }

    update();
  }

  function initCarTaxPage() {
    var bracketEl = document.getElementById("tax-bracket");
    if (!bracketEl) return;

    var vehicleType = "car";
    var fuelType = "gas";
    var fuelRow = document.getElementById("tax-fuel-row");
    var bracketLabel = document.getElementById("tax-bracket-label");
    var copyBtn = document.getElementById("tax-copy-btn");
    var cardBtn = document.getElementById("tax-card-btn");
    var shareBtn = document.getElementById("tax-share-btn");
    var resetBtn = document.getElementById("tax-reset-btn");

    var outTotal = document.getElementById("tax-out-total");
    var outLicense = document.getElementById("tax-out-license");
    var outFuel = document.getElementById("tax-out-fuel");
    var outExempt = document.getElementById("tax-exempt-box");

    var tlLicense = document.getElementById("tl-license-val");
    var tlFuel = document.getElementById("tl-fuel-val");
    var trapBox = document.getElementById("tax-trap-box");

    var lastRes = null;

    function populateBrackets() {
      var list =
        vehicleType === "car"
          ? CAR_TAX_BRACKETS
          : vehicleType === "moto"
          ? MOTO_TAX_BRACKETS
          : EV_TAX_BRACKETS;
      var defaultIdx = vehicleType === "car" ? 3 : vehicleType === "moto" ? 1 : 4;

      bracketLabel.textContent =
        vehicleType === "ev" ? "馬達最大馬力級距（HP / PS）" : "汽缸總排氣量級距（c.c.）";
      fuelRow.style.display = vehicleType === "car" ? "" : "none";

      bracketEl.innerHTML = list
        .map(function (item, i) {
          return '<option value="' + i + '">' + escapeHtml(item.label) + "</option>";
        })
        .join("");
      bracketEl.value = String(defaultIdx);
    }

    function update() {
      var res = calcVehicleTax(vehicleType, bracketEl.value, fuelType);
      lastRes = res;

      outTotal.textContent = "NT$ " + fmtNum(res.total);
      outLicense.textContent = "NT$ " + fmtNum(res.license);
      outFuel.textContent = "NT$ " + fmtNum(res.fuel);
      tlLicense.textContent = "NT$ " + fmtNum(res.license);
      tlFuel.textContent = "NT$ " + fmtNum(res.fuel);

      if (res.exemptNote) {
        outExempt.style.display = "block";
        outExempt.textContent =
          res.type === "ev"
            ? res.exemptNote + "（該馬力法定牌照稅級距為 NT$ " + fmtNum(res.statutoryLicense) + "／年）"
            : res.exemptNote;
      } else {
        outExempt.style.display = "none";
      }

      if (res.nextLabel) {
        var curAmt = res.type === "ev" ? res.statutoryLicense : res.total;
        var nxtAmt = res.nextTotal;
        var maxAmt = Math.max(curAmt, nxtAmt, 1);
        var curPct = Math.max(10, Math.round((curAmt / maxAmt) * 100));
        var nxtPct = Math.max(10, Math.round((nxtAmt / maxAmt) * 100));
        var trapHeader =
          res.type === "ev"
            ? "相鄰馬力級距防雷對比（未來恢復課徵法定稅額）"
            : "相鄰級距防雷對比（跨過 " + res.currentEdge + " 就跳級！）";

        trapBox.innerHTML =
          '<div style="font-weight:800;font-size:0.92rem;margin-bottom:4px;">' + escapeHtml(trapHeader) + "</div>" +
          '<div style="font-size:0.84rem;color:var(--text-secondary);">' +
            "若從目前級距跨入下一級（" + escapeHtml(res.nextLabel) + "），年度稅費差額達 " +
            '<strong class="num" style="color:var(--danger);">+NT$ ' + fmtNum(res.diffNext) + "／年</strong>" +
          "</div>" +
          '<div class="trap-row">' +
            '<div class="cmp-item-head"><span>目前：' + escapeHtml(res.label) + '</span><span class="num">NT$ ' + fmtNum(curAmt) + "</span></div>" +
            '<div class="trap-bar-track"><div class="trap-bar-current" style="width:' + curPct + '%"></div></div>' +
          "</div>" +
          '<div class="trap-row">' +
            '<div class="cmp-item-head"><span>下一級：' + escapeHtml(res.nextLabel) + '</span><span class="num" style="color:var(--danger);">NT$ ' + fmtNum(nxtAmt) + "</span></div>" +
            '<div class="trap-bar-track"><div class="trap-bar-next" style="width:' + nxtPct + '%"></div></div>' +
          "</div>";
      } else {
        trapBox.innerHTML =
          '<div style="font-weight:700;font-size:0.9rem;">目前已為最高級距</div>' +
          '<div style="font-size:0.84rem;color:var(--text-secondary);margin-top:4px;">此級距之上無更高稅率分級。</div>';
      }
    }

    document.querySelectorAll("[data-tax-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        vehicleType = btn.getAttribute("data-tax-type");
        document.querySelectorAll("[data-tax-type]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        populateBrackets();
        update();
      });
    });

    document.querySelectorAll("[data-tax-fuel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        fuelType = btn.getAttribute("data-tax-fuel");
        document.querySelectorAll("[data-tax-fuel]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        update();
      });
    });

    bracketEl.addEventListener("change", update);

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      var typeName =
        lastRes.type === "car"
          ? "自用小客車（" + (fuelType === "diesel" ? "柴油" : "汽油") + "）"
          : lastRes.type === "moto"
          ? "機車"
          : "純電動小客車";
      var text =
        "【汽機車稅費試算結果】\n" +
        "車種與級距：" + typeName + "・" + lastRes.label + "\n" +
        "4 月使用牌照稅：NT$ " + fmtNum(lastRes.license) + "\n" +
        "7 月汽燃費／公路養管費：NT$ " + fmtNum(lastRes.fuel) + "\n" +
        "年度實繳合計：NT$ " + fmtNum(lastRes.total) +
        (lastRes.type === "ev" ? "\n（2030/12/31 前免徵；法定馬力牌照稅級距為 NT$ " + fmtNum(lastRes.statutoryLicense) + "）" : "");
      copyWithToast(text, "已複製年度稅金試算結果");
    });

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          type: vehicleType,
          idx: bracketEl.value,
          fuel: vehicleType === "car" ? fuelType : ""
        });
        copyWithToast(url, "已複製汽機車稅試算連結");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var tName = lastRes.type === "car" ? "自用小客車（" + (fuelType === "diesel" ? "柴油" : "汽油") + "）" : lastRes.type === "moto" ? "機車" : "純電動車";
        var rows = [
          { label: "車種與級距", value: tName + "・" + lastRes.label },
          { label: "4 月使用牌照稅", value: "NT$ " + fmtNum(lastRes.license) },
          { label: "7 月汽燃費／公路養管費", value: "NT$ " + fmtNum(lastRes.fuel) }
        ];
        if (lastRes.type === "ev") {
          rows.push({ label: "2030 免徵說明（法定馬力稅額）", value: "免徵（參考 NT$ " + fmtNum(lastRes.statutoryLicense) + "）" });
        } else if (lastRes.nextLabel) {
          rows.push({ label: "跨下一級距年度差額", value: "+NT$ " + fmtNum(lastRes.diffNext) + "／年" });
        }
        window.RisuanjiUI.downloadResultCard({
          title: "台灣汽機車年度稅費試算",
          subtitle: tName + "｜" + lastRes.label,
          highlightLabel: "年度實繳總稅費",
          highlightValue: "NT$ " + fmtNum(lastRes.total),
          rows: rows,
          filename: "risuanji-cartax.png"
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        vehicleType = "car";
        fuelType = "gas";
        document.querySelectorAll("[data-tax-type]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-tax-type") === "car");
        });
        document.querySelectorAll("[data-tax-fuel]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-tax-fuel") === "gas");
        });
        populateBrackets();
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設汽機車稅查詢");
      });
    }

    var q = getUrlParams();
    if (q) {
      if (q.get("type") === "car" || q.get("type") === "moto" || q.get("type") === "ev") {
        vehicleType = q.get("type");
        document.querySelectorAll("[data-tax-type]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-tax-type") === vehicleType);
        });
      }
      if (q.get("fuel") === "gas" || q.get("fuel") === "diesel") {
        fuelType = q.get("fuel");
        document.querySelectorAll("[data-tax-fuel]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-tax-fuel") === fuelType);
        });
      }
    }

    populateBrackets();
    if (q && q.get("idx") !== null && !isNaN(Number(q.get("idx")))) {
      var idxVal = Number(q.get("idx"));
      if (idxVal >= 0 && idxVal < bracketEl.options.length) {
        bracketEl.value = String(idxVal);
      }
    }
    update();
  }

  function initPostagePage() {
    var weightEl = document.getElementById("post-weight");
    if (!weightEl) return;

    var regEl = document.getElementById("post-reg");
    var promptEl = document.getElementById("post-prompt");
    var bestBox = document.getElementById("post-best-box");
    var listEl = document.getElementById("post-list");
    var copyBtn = document.getElementById("post-copy-btn");
    var cardBtn = document.getElementById("post-card-btn");
    var shareBtn = document.getElementById("post-share-btn");
    var resetBtn = document.getElementById("post-reset-btn");

    var q = getUrlParams();
    if (q) {
      if (q.get("w") && !isNaN(Number(q.get("w")))) weightEl.value = q.get("w");
      if (q.get("reg") === "0" || q.get("reg") === "1") regEl.checked = q.get("reg") === "1";
      if (q.get("p") === "0" || q.get("p") === "1") promptEl.checked = q.get("p") === "1";
    }

    var lastRes = null;

    function update() {
      var res = calcPostage(weightEl.value, regEl.checked, promptEl.checked);
      lastRes = res;

      if (res.best) {
        var saveHtml =
          res.savedVsLetter > 0
            ? '<div style="margin-top:6px;font-size:0.86rem;font-weight:700;color:var(--success);">比國內信函省下 NT$ ' + fmtNum(res.savedVsLetter) + "！</div>"
            : '<div style="margin-top:6px;font-size:0.84rem;color:var(--text-secondary);">此重量與條件下為最划算寄法</div>';

        bestBox.innerHTML =
          '<span class="best-deal-tag">最省運費推薦</span>' +
          '<div class="best-deal-main">' +
            '<div class="best-deal-name">' + escapeHtml(res.best.name) + "</div>" +
            '<div class="best-deal-price num">NT$ ' + fmtNum(res.best.price) + "</div>" +
          "</div>" +
          '<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;">' + escapeHtml(res.best.detail) + "</div>" +
          saveHtml;
      } else {
        bestBox.innerHTML =
          '<span class="best-deal-tag" style="background:var(--warn);">超過函件上限</span>' +
          '<div class="best-deal-name" style="margin-top:4px;">重量超過 2,000 公克</div>' +
          '<div style="font-size:0.84rem;color:var(--text-secondary);margin-top:4px;">請改以「國內包裹」或「便利箱」交寄，實際費率依中華郵政包裹資費表計算。</div>';
      }

      listEl.innerHTML = res.options
        .map(function (opt) {
          var isWinner = res.best && opt.id === res.best.id;
          var cls = "postage-item" + (isWinner ? " winner" : "") + (!opt.eligible ? " disabled" : "");
          return (
            '<div class="' + cls + '">' +
              '<div>' +
                '<div style="font-weight:700;">' + escapeHtml(opt.name) + (isWinner ? ' <span class="save-tag">最省</span>' : "") + "</div>" +
                '<div class="postage-meta">' + escapeHtml(opt.detail) + "</div>" +
              "</div>" +
              '<div class="price-val num" style="font-size:1.1rem;font-weight:800;white-space:nowrap;">' +
                (opt.eligible ? "NT$ " + fmtNum(opt.price) : "不適用") +
              "</div>" +
            "</div>"
          );
        })
        .join("");
    }

    document.querySelectorAll("[data-post-preset]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        weightEl.value = chip.getAttribute("data-post-preset");
        update();
      });
    });

    weightEl.addEventListener("input", update);
    regEl.addEventListener("change", update);
    promptEl.addEventListener("change", update);

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      var lines = [
        "【中華郵政郵資比價結果】",
        "重量：" + fmtNum(lastRes.weight) + " 公克（掛號：" + (lastRes.isRegistered ? "是" : "否") + "／限時：" + (lastRes.isPrompt ? "是" : "否") + "）"
      ];
      if (lastRes.best) {
        lines.push("最划算推薦：" + lastRes.best.name + " — NT$ " + fmtNum(lastRes.best.price) + (lastRes.savedVsLetter > 0 ? "（省 " + lastRes.savedVsLetter + " 元）" : ""));
      }
      lastRes.options.forEach(function (o) {
        if (o.eligible) lines.push("- " + o.name + "：NT$ " + o.price);
      });
      copyWithToast(lines.join("\n"), "已複製郵資比價結果");
    });

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          w: weightEl.value,
          reg: regEl.checked ? "1" : "0",
          p: promptEl.checked ? "1" : "0"
        });
        copyWithToast(url, "已複製郵資比價連結");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var rows = lastRes.options.filter(function (o) { return o.eligible; }).map(function (o) {
          return { label: o.name, value: "NT$ " + fmtNum(o.price) };
        });
        window.RisuanjiUI.downloadResultCard({
          title: "中華郵政郵資 ＆ 便利包比價",
          subtitle: "重量 " + fmtNum(lastRes.weight) + "g（掛號：" + (lastRes.isRegistered ? "是" : "否") + "／限時：" + (lastRes.isPrompt ? "是" : "否") + "）",
          highlightLabel: "最省運費推薦",
          highlightValue: lastRes.best ? lastRes.best.name + " — NT$ " + fmtNum(lastRes.best.price) : "超過函件 2,000g 上限，建議改寄包裹",
          rows: rows,
          filename: "risuanji-postage-" + lastRes.weight + "g.png"
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        weightEl.value = "150";
        regEl.checked = true;
        promptEl.checked = false;
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設郵資比價條件");
      });
    }

    update();
  }

  function initTicketDatePage() {
    var dateEl = document.getElementById("ticket-ride-date");
    if (!dateEl) return;

    var returnEl = document.getElementById("ticket-return-date");
    var returnClearBtn = document.getElementById("ticket-return-clear");
    var previewEl = document.getElementById("ticket-preview");
    var copyBtn = document.getElementById("ticket-copy-btn");
    var cardBtn = document.getElementById("ticket-card-btn");
    var shareBtn = document.getElementById("ticket-share-btn");
    var resetBtn = document.getElementById("ticket-reset-btn");

    // Default to today + 35 days so user immediately sees an upcoming booking countdown
    var defaultDate = addDays(new Date(), 35);
    dateEl.value = formatYMD(defaultDate);

    var q = getUrlParams();
    if (q) {
      if (q.get("d") && parseYMD(q.get("d"))) dateEl.value = q.get("d");
      if (q.get("ret") && parseYMD(q.get("ret")) && returnEl) returnEl.value = q.get("ret");
    }

    var lastRes = null;
    var lastRetRes = null;

    function countdownText(days) {
      if (days > 0) return "距離開搶還有 " + days + " 天";
      if (days === 0) return "就是今天 00:00 開放搶票！";
      return "已於 " + Math.abs(days) + " 天前開放訂票";
    }

    function renderTicketBlock(res, tripTag) {
      var thsrPrimaryDate = res.thsr.hasWeekendBonus ? res.thsr.earliestDate : res.thsr.openDate;
      var thsrPrimaryWeekday = res.thsr.hasWeekendBonus ? res.thsr.earliestWeekday : res.thsr.openWeekday;

      var thsrBonusHtml = res.thsr.hasWeekendBonus
        ? '<div class="ticket-rule-note"><strong>週末週五連訂加成：</strong>因搭車日為週' +
          res.rideWeekday +
          "，逢週五起可一次預訂四週後至週日，已提前至週五開搶（常態前 29 天日期為 <span class='num'>" +
          res.thsr.openDate +
          "（週" +
          res.thsr.openWeekday +
          "）</span>）。</div>"
        : '<div class="ticket-rule-note">規則：乘車日前 29 天（含乘車當日）凌晨 00:00 開放訂票。</div>';

      var traNoteHtml = res.tra.hasWeekendBonus
        ? '<div class="ticket-rule-note"><strong>週五多訂週六日規則：</strong>因搭車日為週' +
          res.rideWeekday +
          "，提早至週五（前 " +
          res.tra.daysBefore +
          " 天）凌晨 00:00 開放搶票！</div>"
        : '<div class="ticket-rule-note">規則：乘車日前 28 天（四週前）凌晨 00:00 開放訂票。</div>';

      var thsrOpenDateObj = parseYMD(thsrPrimaryDate);
      var thsrPrevAlarm = thsrOpenDateObj ? formatYMD(addDays(thsrOpenDateObj, -1)) + " 23:55" : "";
      var traOpenDateObj = parseYMD(res.tra.openDate);
      var traPrevAlarm = traOpenDateObj ? formatYMD(addDays(traOpenDateObj, -1)) + " 23:55" : "";

      return (
        '<div class="ticket-pass-grid">' +
          '<div class="ticket-pass thsr">' +
            '<div class="ticket-pass-head"><span>' + tripTag + '台灣高鐵・對號座開訂日</span><span class="num">搭車日 ' + res.rideLabel + "</span></div>" +
            '<div class="ticket-pass-body">' +
              '<div class="ticket-open-date num">' + thsrPrimaryDate + "（週" + thsrPrimaryWeekday + "）00:00</div>" +
              '<div class="ticket-countdown num">' + countdownText(res.thsr.daysUntilEarliest) + "</div>" +
              '<div class="ticket-rule-note num"><strong>搶票鬧鐘建議：</strong>前一天 <strong>' + thsrPrevAlarm + "</strong> 先備妥 App 準備開搶</div>" +
              thsrBonusHtml +
            "</div>" +
            '<div class="ticket-pass-foot">' +
              '<button type="button" class="btn btn-sm" data-ics-title="' + escapeHtml(tripTag + "高鐵搶票提醒（搭車 " + res.rideLabel + "）") + '" data-ics-date="' + thsrPrimaryDate + '">下載 .ics（iPhone／行事曆）</button>' +
              '<a class="btn btn-primary btn-sm" href="' + res.thsr.gcalUrl + '" target="_blank" rel="noopener noreferrer">加入 Google 日曆</a>' +
            "</div>" +
          "</div>" +
          '<div class="ticket-pass tra">' +
            '<div class="ticket-pass-head"><span>' + tripTag + '台鐵・對號列車開訂日</span><span class="num">搭車日 ' + res.rideLabel + "</span></div>" +
            '<div class="ticket-pass-body">' +
              '<div class="ticket-open-date num">' + res.tra.openDate + "（週" + res.tra.openWeekday + "）00:00</div>" +
              '<div class="ticket-countdown num">' + countdownText(res.tra.daysUntilOpen) + "</div>" +
              '<div class="ticket-rule-note num"><strong>搶票鬧鐘建議：</strong>前一天 <strong>' + traPrevAlarm + "</strong> 先備妥 App 準備開搶</div>" +
              traNoteHtml +
            "</div>" +
            '<div class="ticket-pass-foot">' +
              '<button type="button" class="btn btn-sm" data-ics-title="' + escapeHtml(tripTag + "台鐵搶票提醒（搭車 " + res.rideLabel + "）") + '" data-ics-date="' + res.tra.openDate + '">下載 .ics（iPhone／行事曆）</button>' +
              '<a class="btn btn-primary btn-sm" href="' + res.tra.gcalUrl + '" target="_blank" rel="noopener noreferrer">加入 Google 日曆</a>' +
            "</div>" +
          "</div>" +
        "</div>"
      );
    }

    function update() {
      var res = calcTicketDates(dateEl.value);
      lastRes = res;
      lastRetRes = returnEl && returnEl.value ? calcTicketDates(returnEl.value) : null;

      if (!res) {
        previewEl.innerHTML = '<div class="status-badge neutral">請選擇有效的預計搭車日期</div>';
        return;
      }

      var html = renderTicketBlock(res, lastRetRes ? "【去程】" : "");
      if (lastRetRes) {
        html +=
          '<div style="margin:18px 0 10px;padding-top:14px;border-top:1px dashed var(--border-strong);font-weight:800;font-size:0.92rem;color:var(--brand-text);">回程搶票倒數票卡</div>' +
          renderTicketBlock(lastRetRes, "【回程】");
      }
      previewEl.innerHTML = html;
    }

    document.querySelectorAll("[data-ticket-offset]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var offset = Number(chip.getAttribute("data-ticket-offset"));
        dateEl.value = formatYMD(addDays(new Date(), offset));
        update();
      });
    });

    dateEl.addEventListener("input", update);
    dateEl.addEventListener("change", update);
    if (returnEl) {
      returnEl.addEventListener("input", update);
      returnEl.addEventListener("change", update);
    }
    if (returnClearBtn && returnEl) {
      returnClearBtn.addEventListener("click", function () {
        returnEl.value = "";
        update();
      });
    }

    // 產生並下載 .ics 行事曆檔（適用 iPhone / Apple Calendar / Outlook）
    previewEl.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-ics-date]") : null;
      if (!btn) return;
      var icsTitle = btn.getAttribute("data-ics-title") || "雙鐵搶票提醒";
      var icsDate = btn.getAttribute("data-ics-date");
      var dObj = parseYMD(icsDate);
      if (!dObj) return;
      var ymd = formatYMDCompact(dObj);
      var ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Risuanji//Taiwan Rail Ticket Reminder//ZH",
        "BEGIN:VEVENT",
        "UID:risuanji-" + ymd + "-" + Date.now() + "@risuanji.pages.dev",
        "DTSTAMP:" + ymd + "T000000Z",
        "DTSTART;TZID=Asia/Taipei:" + ymd + "T000000",
        "DTEND;TZID=Asia/Taipei:" + ymd + "T003000",
        "SUMMARY:" + icsTitle,
        "DESCRIPTION:由日算集（https://risuanji.pages.dev/ticket-date）產生之開訂日提醒，建議於前一天 23:55 先開啟官方購票 App 準備。",
        "BEGIN:VALARM",
        "TRIGGER:-PT15M",
        "ACTION:DISPLAY",
        "DESCRIPTION:還有 15 分鐘開搶車票！",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR"
      ].join("\r\n");
      var blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "risuanji-ticket-" + ymd + ".ics";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      if (window.RisuanjiUI) window.RisuanjiUI.showToast("已下載 .ics 行事曆檔（含前 15 分鐘鬧鐘提醒）");
    });

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      function formatOne(r, prefix) {
        var thsrD = r.thsr.hasWeekendBonus ? r.thsr.earliestDate + "（週" + r.thsr.earliestWeekday + "）" : r.thsr.openDate + "（週" + r.thsr.openWeekday + "）";
        return (
          prefix + "搭車日：" + r.rideLabel + "\n" +
          prefix + "高鐵開訂日：" + thsrD + " 00:00\n" +
          prefix + "台鐵開訂日：" + r.tra.openDate + "（週" + r.tra.openWeekday + "）00:00（提前 " + r.tra.daysBefore + " 天）"
        );
      }
      var text = "【高鐵／台鐵搶票日期試算】\n" + formatOne(lastRes, lastRetRes ? "去程" : "");
      if (lastRetRes) {
        text += "\n\n" + formatOne(lastRetRes, "回程");
      }
      copyWithToast(text, "已複製高鐵／台鐵開訂日期");
    });

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          d: dateEl.value,
          ret: returnEl ? returnEl.value : ""
        });
        copyWithToast(url, "已複製搶票日期連結");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var thsrD = lastRes.thsr.hasWeekendBonus ? lastRes.thsr.earliestDate + "（週" + lastRes.thsr.earliestWeekday + "）" : lastRes.thsr.openDate + "（週" + lastRes.thsr.openWeekday + "）";
        var rows = [
          { label: "去程預計搭車日", value: lastRes.rideLabel },
          { label: "高鐵開訂日（00:00）", value: thsrD },
          { label: "台鐵開訂日（00:00）", value: lastRes.tra.openDate + "（週" + lastRes.tra.openWeekday + "）" }
        ];
        if (lastRetRes) {
          var rThsr = lastRetRes.thsr.hasWeekendBonus ? lastRetRes.thsr.earliestDate + "（週" + lastRetRes.thsr.earliestWeekday + "）" : lastRetRes.thsr.openDate + "（週" + lastRetRes.thsr.openWeekday + "）";
          rows.push({ label: "回程預計搭車日", value: lastRetRes.rideLabel });
          rows.push({ label: "回程高鐵／台鐵開訂", value: rThsr + " / " + lastRetRes.tra.openDate });
        }
        window.RisuanjiUI.downloadResultCard({
          title: "高鐵／台鐵搶票日期提醒卡",
          subtitle: "常態訂票皆於開訂日凌晨 00:00 準時開搶",
          highlightLabel: "預計搭車日",
          highlightValue: lastRes.rideLabel + (lastRetRes ? " ⇄ " + lastRetRes.rideLabel : ""),
          rows: rows,
          filename: "risuanji-ticket-" + lastRes.rideDate + ".png"
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        dateEl.value = formatYMD(addDays(new Date(), 35));
        if (returnEl) returnEl.value = "";
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設搶票日期");
      });
    }

    update();
  }

  function initRailFarePage() {
    var fromEl = document.getElementById("rail-from");
    if (!fromEl) return;

    var toEl = document.getElementById("rail-to");
    var swapBtn = document.getElementById("rail-swap-btn");
    var copyBtn = document.getElementById("rail-copy-btn");
    var cardBtn = document.getElementById("rail-card-btn");
    var shareBtn = document.getElementById("rail-share-btn");
    var resetBtn = document.getElementById("rail-reset-btn");
    var summaryTitle = document.getElementById("rail-route-title");
    var summaryFull = document.getElementById("rail-full-fare");
    var summaryMin = document.getElementById("rail-min-fare");
    var tableBody = document.getElementById("rail-fare-tbody");
    var noteEl = document.getElementById("rail-mode-note");
    var crossBox = document.getElementById("rail-cross-box");

    // 共同城市對照（高鐵站名 -> 台鐵站名）供同區間高鐵 vs 台鐵價差直覺對比
    var SHARED_CITY_MAP = {
      "台北": "台北",
      "板橋": "板橋",
      "桃園": "桃園",
      "新竹": "新竹",
      "台中": "台中",
      "嘉義": "嘉義",
      "台南": "台南",
      "左營": "高雄",
      "高雄": "左營"
    };

    var mode = "thsr";
    var lastRes = null;

    function renderCrossComparison(res) {
      if (!crossBox) return;
      if (!res || res.same) {
        crossBox.style.display = "none";
        return;
      }

      var thsrFromIdx = -1, thsrToIdx = -1, traFromIdx = -1, traToIdx = -1;
      if (mode === "thsr") {
        thsrFromIdx = Number(fromEl.value);
        thsrToIdx = Number(toEl.value);
        var mappedF = SHARED_CITY_MAP[res.from];
        var mappedT = SHARED_CITY_MAP[res.to];
        traFromIdx = mappedF ? TRA_STATIONS.indexOf(mappedF) : -1;
        traToIdx = mappedT ? TRA_STATIONS.indexOf(mappedT) : -1;
      } else {
        traFromIdx = Number(fromEl.value);
        traToIdx = Number(toEl.value);
        var mF = res.from === "高雄" ? "左營" : res.from;
        var mT = res.to === "高雄" ? "左營" : res.to;
        thsrFromIdx = THSR_STATIONS.indexOf(mF);
        thsrToIdx = THSR_STATIONS.indexOf(mT);
      }

      if (thsrFromIdx === -1 || thsrToIdx === -1 || traFromIdx === -1 || traToIdx === -1 || thsrFromIdx === thsrToIdx || traFromIdx === traToIdx) {
        crossBox.style.display = "none";
        return;
      }

      var thsrRes = calcThsrFares(thsrFromIdx, thsrToIdx);
      var traRes = calcTraFares(traFromIdx, traToIdx);
      var thsrFull = thsrRes.full;
      var thsrFree = thsrRes.rows[1].fare;
      var traTz = traRes.full;
      var traLocal = traRes.rows[2].fare;
      var diff = thsrFull - traTz;
      var maxV = Math.max(thsrFull, traTz, 1);

      crossBox.style.display = "block";
      crossBox.innerHTML =
        '<div style="font-weight:800;font-size:0.92rem;">高鐵 vs. 台鐵 同區間直覺價差對比</div>' +
        '<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:3px;">' +
          "高鐵（" + escapeHtml(thsrRes.from) + "⇄" + escapeHtml(thsrRes.to) + "）對號全票比台鐵自強號（" +
          escapeHtml(traRes.from) + "⇄" + escapeHtml(traRes.to) + "）" +
          (diff >= 0
            ? '多 <strong class="num" style="color:var(--brand-text);">NT$ ' + fmtNum(diff) + "</strong>（但大幅節省搭車時間）"
            : '便宜 <strong class="num" style="color:var(--success);">NT$ ' + fmtNum(Math.abs(diff)) + "</strong>") +
        "</div>" +
        '<div class="rail-cross-bars">' +
          '<div>' +
            '<div class="cmp-item-head"><span>高鐵標準對號 / 自由座</span><span class="num">NT$ ' + fmtNum(thsrFull) + " / " + fmtNum(thsrFree) + "</span></div>" +
            '<div class="cmp-track"><div class="rail-bar-thsr" style="width:' + Math.max(8, Math.round((thsrFull / maxV) * 100)) + '%"></div></div>' +
          "</div>" +
          '<div>' +
            '<div class="cmp-item-head"><span>台鐵自強號 / 區間車</span><span class="num">NT$ ' + fmtNum(traTz) + " / " + fmtNum(traLocal) + "</span></div>" +
            '<div class="cmp-track"><div class="rail-bar-tra" style="width:' + Math.max(8, Math.round((traTz / maxV) * 100)) + '%"></div></div>' +
          "</div>" +
        "</div>";
    }

    function populateStations() {
      var stations = mode === "thsr" ? THSR_STATIONS : TRA_STATIONS;
      var opts = stations
        .map(function (st, idx) {
          return '<option value="' + idx + '">' + escapeHtml(st) + "</option>";
        })
        .join("");
      fromEl.innerHTML = opts;
      toEl.innerHTML = opts;

      if (mode === "thsr") {
        fromEl.value = "1"; // 台北
        toEl.value = "11"; // 左營
      } else {
        fromEl.value = "0"; // 台北
        toEl.value = "7"; // 高雄
      }
    }

    function update() {
      var res =
        mode === "thsr"
          ? calcThsrFares(fromEl.value, toEl.value)
          : calcTraFares(fromEl.value, toEl.value);
      lastRes = res;

      if (!res || res.same) {
        summaryTitle.textContent = (res ? res.from : "") + " → " + (res ? res.to : "");
        summaryFull.textContent = "NT$ 0";
        summaryMin.textContent = "請選擇不同起訖站";
        tableBody.innerHTML =
          '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:18px;">起站與訖站相同，請切換其中一站以查看票價。</td></tr>';
        renderCrossComparison(res);
        return;
      }

      var minRow = res.rows[res.rows.length - 1];
      summaryTitle.textContent = (mode === "thsr" ? "高鐵 " : "台鐵 ") + res.from + " ⇄ " + res.to;
      summaryFull.textContent = "NT$ " + fmtNum(res.full);
      summaryMin.textContent = "最低 NT$ " + fmtNum(minRow.fare) + "（省 " + fmtNum(minRow.save) + " 元）";

      noteEl.textContent =
        mode === "thsr"
          ? "高鐵各折扣票價依標準車廂全票乘以折數後 5 元無條件捨去試算，實際優惠車次與金額以台灣高鐵購票系統為準。"
          : "台鐵票價依 2025 年 6 月調整後主要大站參考票價計算，莒光號與區間車為比例推估值，實際金額請以台鐵官方時刻票價系統為準。";

      tableBody.innerHTML = res.rows
        .map(function (r) {
          var saveCell =
            r.save > 0
              ? '<span class="save-tag num">省 NT$ ' + fmtNum(r.save) + "</span>"
              : '<span style="color:var(--text-muted);font-size:0.82rem;">基準票價</span>';
          return (
            "<tr>" +
              "<td><strong>" + escapeHtml(r.name) + "</strong></td>" +
              "<td>" + escapeHtml(r.tag) + "</td>" +
              '<td class="text-right fare-amount num" style="font-weight:800;">NT$ ' + fmtNum(r.fare) + "</td>" +
              '<td class="text-right">' + saveCell + "</td>" +
            "</tr>"
          );
        })
        .join("");

      renderCrossComparison(res);
    }

    document.querySelectorAll("[data-rail-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-rail-mode");
        document.querySelectorAll("[data-rail-mode]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        populateStations();
        update();
      });
    });

    swapBtn.addEventListener("click", function () {
      var tmp = fromEl.value;
      fromEl.value = toEl.value;
      toEl.value = tmp;
      update();
    });

    fromEl.addEventListener("change", update);
    toEl.addEventListener("change", update);

    copyBtn.addEventListener("click", function () {
      if (!lastRes || lastRes.same) return;
      var header = "【" + (mode === "thsr" ? "台灣高鐵" : "台鐵") + "票價省錢對比】" + lastRes.from + " ⇄ " + lastRes.to;
      var lines = [header];
      lastRes.rows.forEach(function (r) {
        lines.push("- " + r.name + "（" + r.tag + "）：NT$ " + fmtNum(r.fare) + (r.save > 0 ? "（比全票省 " + fmtNum(r.save) + " 元）" : ""));
      });
      copyWithToast(lines.join("\n"), "已複製雙鐵票價對比表");
    });

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          mode: mode,
          from: fromEl.value,
          to: toEl.value
        });
        copyWithToast(url, "已複製雙鐵票價查詢連結");
      });
    }

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || lastRes.same || !window.RisuanjiUI) return;
        var rows = lastRes.rows.slice(0, 7).map(function (r) {
          return {
            label: r.name + "（" + r.tag + "）",
            value: "NT$ " + fmtNum(r.fare) + (r.save > 0 ? "（省 " + fmtNum(r.save) + "）" : "")
          };
        });
        window.RisuanjiUI.downloadResultCard({
          title: (mode === "thsr" ? "台灣高鐵" : "台鐵") + " 票價省錢對比表",
          subtitle: "起訖站：" + lastRes.from + " ⇄ " + lastRes.to + "（單程新台幣）",
          highlightLabel: "單程全票基準",
          highlightValue: "NT$ " + fmtNum(lastRes.full),
          rows: rows,
          filename: "risuanji-fare-" + mode + ".png"
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        mode = "thsr";
        document.querySelectorAll("[data-rail-mode]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-rail-mode") === "thsr");
        });
        populateStations();
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設雙鐵起訖站");
      });
    }

    var q = getUrlParams();
    if (q && (q.get("mode") === "thsr" || q.get("mode") === "tra")) {
      mode = q.get("mode");
      document.querySelectorAll("[data-rail-mode]").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-rail-mode") === mode);
      });
    }

    populateStations();
    if (q) {
      if (q.get("from") !== null && !isNaN(Number(q.get("from")))) {
        var fIdx = Number(q.get("from"));
        if (fIdx >= 0 && fIdx < fromEl.options.length) fromEl.value = String(fIdx);
      }
      if (q.get("to") !== null && !isNaN(Number(q.get("to")))) {
        var tIdx = Number(q.get("to"));
        if (tIdx >= 0 && tIdx < toEl.options.length) toEl.value = String(tIdx);
      }
    }
    update();
  }

  function initStockFeePage() {
    var buyEl = document.getElementById("stk-buy");
    if (!buyEl) return;

    var sellEl = document.getElementById("stk-sell");
    var lotsEl = document.getElementById("stk-lots");
    var discEl = document.getElementById("stk-discount");
    var typeBtns = document.querySelectorAll("[data-stk-type]");
    var copyBtn = document.getElementById("stk-copy-btn");
    var cardBtn = document.getElementById("stk-card-btn");
    var shareBtn = document.getElementById("stk-share-btn");
    var resetBtn = document.getElementById("stk-reset-btn");

    var outBuyCost = document.getElementById("stk-out-buycost");
    var outBuyFee = document.getElementById("stk-out-buyfee");
    var outSellNet = document.getElementById("stk-out-sellnet");
    var outSellCost = document.getElementById("stk-out-sellcost");
    var outProfit = document.getElementById("stk-out-profit");
    var outRoi = document.getElementById("stk-out-roi");
    var outBreakEven = document.getElementById("stk-out-breakeven");
    var outTotalFee = document.getElementById("stk-out-totalfee");
    var feeBarsEl = document.getElementById("stk-fee-bars");
    var tbodyEl = document.getElementById("stk-detail-tbody");

    var assetType = "stock";
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("t") === "etf" || q.get("t") === "stock") {
        assetType = q.get("t");
        typeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-stk-type") === assetType); });
      }
      if (q.get("b") && !isNaN(Number(q.get("b")))) buyEl.value = q.get("b");
      if (q.get("s") && !isNaN(Number(q.get("s")))) sellEl.value = q.get("s");
      if (q.get("l") && !isNaN(Number(q.get("l")))) lotsEl.value = q.get("l");
      if (q.get("d") && !isNaN(Number(q.get("d")))) discEl.value = q.get("d");
    }

    function update() {
      var res = calcStockFee(buyEl.value, sellEl.value, lotsEl.value, discEl.value, assetType);
      lastRes = res;

      outBuyCost.textContent = "NT$ " + fmtNum(res.buyTotal);
      outBuyFee.textContent = "含買進手續費 NT$ " + fmtNum(res.buyFee);
      outSellNet.textContent = "NT$ " + fmtNum(res.sellNet);
      outSellCost.textContent = "扣賣出費＋稅 NT$ " + fmtNum(res.sellFee + res.sellTax);

      var pSign = res.profit > 0 ? "+" : "";
      outProfit.textContent = pSign + "NT$ " + fmtNum(res.profit);
      outProfit.style.color = res.profit > 0 ? "var(--danger)" : res.profit < 0 ? "var(--success)" : "var(--text-primary)";
      outRoi.textContent = "報酬率 " + pSign + fmtDec(res.roiPct, 2) + "%（台灣紅漲綠跌慣例）";

      outBreakEven.textContent = fmtDec(res.breakEvenPrice, 2) + " 元／股";
      outTotalFee.textContent = "本次來回總交易稅費合計：NT$ " + fmtNum(res.totalFees);

      var maxPart = Math.max(res.buyFee, res.sellFee, res.sellTax, 1);
      var bars = [
        { name: "買進手續費", sub: "0.1425% × 折數", val: res.buyFee, cls: "wf-tier-2" },
        { name: "賣出手續費", sub: "0.1425% × 折數", val: res.sellFee, cls: "wf-tier-3" },
        { name: "賣出證交稅", sub: res.assetType === "etf" ? "ETF 0.1%" : "一般股票 0.3%", val: res.sellTax, cls: "wf-tier-5" }
      ];
      feeBarsEl.innerHTML = bars
        .map(function (b) {
          var pct = b.val > 0 ? Math.max(6, Math.round((b.val / maxPart) * 100)) : 0;
          return (
            '<div class="wf-row">' +
              '<div class="wf-label">' + b.name + "<small>" + b.sub + "</small></div>" +
              '<div class="wf-track"><div class="wf-bar ' + b.cls + '" style="width:' + pct + '%"></div></div>' +
              '<div class="wf-cost num">$' + fmtNum(b.val) + "</div>" +
            "</div>"
          );
        })
        .join("");

      tbodyEl.innerHTML =
        '<tr><td>買進成交金額</td><td class="text-right num">' + fmtDec(res.buyPrice, 2) + " × " + fmtNum(res.shares) + ' 股</td><td class="text-right num">NT$ ' + fmtNum(res.buyVal) + "</td></tr>" +
        '<tr><td>買進券商手續費</td><td class="text-right num">最低 20 元・無條件捨去</td><td class="text-right num">NT$ ' + fmtNum(res.buyFee) + "</td></tr>" +
        '<tr><td>賣出成交金額</td><td class="text-right num">' + fmtDec(res.sellPrice, 2) + " × " + fmtNum(res.shares) + ' 股</td><td class="text-right num">NT$ ' + fmtNum(res.sellVal) + "</td></tr>" +
        '<tr><td>賣出券商手續費</td><td class="text-right num">最低 20 元・無條件捨去</td><td class="text-right num">NT$ ' + fmtNum(res.sellFee) + "</td></tr>" +
        '<tr><td>賣出證券交易稅</td><td class="text-right num">' + (res.assetType === "etf" ? "ETF 0.1%" : "個股 0.3%") + '</td><td class="text-right num">NT$ ' + fmtNum(res.sellTax) + "</td></tr>" +
        '<tr><td><strong>預估淨損益</strong></td><td class="text-right num">實拿 － 總成本</td><td class="text-right num"><strong>' + pSign + "NT$ " + fmtNum(res.profit) + "</strong></td></tr>";

      var nextDca = document.getElementById("stk-next-dca");
      var nextDcaSub = document.getElementById("stk-next-dca-sub");
      if (nextDca && res.buyTotal > 0) {
        nextDca.href = "/dca-compound?i=" + Math.round(res.buyTotal);
        if (nextDcaSub) {
          nextDcaSub.textContent = "將本次投入成本 NT$ " + fmtNum(res.buyTotal) + " 作為初始本金，直接試算長期定期定額複利成長";
        }
      }
    }

    typeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        assetType = btn.getAttribute("data-stk-type");
        typeBtns.forEach(function (b) { b.classList.toggle("active", b === btn); });
        update();
      });
    });

    document.querySelectorAll("[data-stk-preset]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var parts = chip.getAttribute("data-stk-preset").split(",");
        buyEl.value = parts[0];
        sellEl.value = parts[1];
        update();
      });
    });

    [buyEl, sellEl, lotsEl, discEl].forEach(function (el) {
      el.addEventListener("input", update);
      el.addEventListener("change", update);
    });

    copyBtn.addEventListener("click", function () {
      if (!lastRes) return;
      var pSign = lastRes.profit > 0 ? "+" : "";
      var text =
        "【台股整張手續費＆證交稅試算】\n" +
        "標的：" + (lastRes.assetType === "etf" ? "股票型 ETF（稅 0.1%）" : "一般上市櫃股票（稅 0.3%）") + "・" + lastRes.lots + " 張（" + fmtNum(lastRes.shares) + " 股）\n" +
        "買進價：" + lastRes.buyPrice + " 元（總成本 NT$ " + fmtNum(lastRes.buyTotal) + "，含手續費 " + fmtNum(lastRes.buyFee) + "）\n" +
        "賣出價：" + lastRes.sellPrice + " 元（實拿 NT$ " + fmtNum(lastRes.sellNet) + "，扣手續費 " + fmtNum(lastRes.sellFee) + "＋證交稅 " + fmtNum(lastRes.sellTax) + "）\n" +
        "預估淨損益：" + pSign + "NT$ " + fmtNum(lastRes.profit) + "（報酬率 " + pSign + fmtDec(lastRes.roiPct, 2) + "%）\n" +
        "損益兩平賣價參考：" + fmtDec(lastRes.breakEvenPrice, 2) + " 元／股";
      copyWithToast(text, "已複製台股稅費與損益明細");
    });

    if (cardBtn) {
      cardBtn.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var pSign = lastRes.profit > 0 ? "+" : "";
        window.RisuanjiUI.downloadResultCard({
          title: "台股整張手續費 ＆ 證交稅試算",
          subtitle: (lastRes.assetType === "etf" ? "股票型 ETF（0.1%）" : "一般股票（0.3%）") + "｜" + lastRes.lots + " 張｜買 " + lastRes.buyPrice + " → 賣 " + lastRes.sellPrice,
          highlightLabel: "預估淨損益（含稅費）",
          highlightValue: pSign + "NT$ " + fmtNum(lastRes.profit) + "（" + pSign + fmtDec(lastRes.roiPct, 2) + "%）",
          rows: [
            { label: "買進總成本（含手續費）", value: "NT$ " + fmtNum(lastRes.buyTotal) },
            { label: "賣出實拿金額（扣費稅）", value: "NT$ " + fmtNum(lastRes.sellNet) },
            { label: "來回手續費＋證交稅合計", value: "NT$ " + fmtNum(lastRes.totalFees) },
            { label: "不虧錢最低賣價（損益兩平）", value: fmtDec(lastRes.breakEvenPrice, 2) + " 元／股" }
          ],
          filename: "risuanji-stock-fee.png"
        });
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = buildShareUrl({
          t: assetType,
          b: buyEl.value,
          s: sellEl.value,
          l: lotsEl.value,
          d: discEl.value
        });
        copyWithToast(url, "已複製台股稅費試算連結");
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        assetType = "stock";
        typeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-stk-type") === "stock"); });
        buyEl.value = "100";
        sellEl.value = "105";
        lotsEl.value = "1";
        discEl.value = "0.6";
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已重設台股試算條件");
      });
    }

    var stkHistList = document.getElementById("stk-history-list");
    var stkHistSave = document.getElementById("stk-history-save");
    var stkHistClear = document.getElementById("stk-history-clear");

    function renderStkHistory() {
      if (!stkHistList || !window.RisuanjiUI) return;
      var items = window.RisuanjiUI.loadHistory("stock");
      if (!items.length) {
        stkHistList.innerHTML = '<div style="font-size:0.8rem;color:var(--text-muted);">尚無本機紀錄，點擊下方「記下目前試算」即可保存。</div>';
        return;
      }
      stkHistList.innerHTML = items
        .map(function (it, idx) {
          return (
            '<div class="history-item">' +
              '<div><strong>' + escapeHtml(it.summary) + '</strong><div class="history-item-meta num">' + escapeHtml(it.sub) + " · " + escapeHtml(it.time || "") + "</div></div>" +
              '<button type="button" class="btn btn-sm" data-stk-hist-idx="' + idx + '">還原</button>' +
            "</div>"
          );
        })
        .join("");
    }

    if (stkHistSave && stkHistClear && stkHistList) {
      stkHistSave.addEventListener("click", function () {
        if (!lastRes || !window.RisuanjiUI) return;
        var pSign = lastRes.profit > 0 ? "+" : "";
        window.RisuanjiUI.saveHistory("stock", {
          key: assetType + "_" + buyEl.value + "_" + sellEl.value + "_" + lotsEl.value + "_" + discEl.value,
          t: assetType,
          b: buyEl.value,
          s: sellEl.value,
          l: lotsEl.value,
          d: discEl.value,
          summary: (assetType === "etf" ? "ETF" : "個股") + " " + lastRes.lots + " 張（" + lastRes.buyPrice + "→" + lastRes.sellPrice + "）",
          sub: "淨損益 " + pSign + "NT$ " + fmtNum(lastRes.profit) + "・總稅費 $" + fmtNum(lastRes.totalFees)
        });
        renderStkHistory();
        window.RisuanjiUI.showToast("已記下此筆台股試算至本機瀏覽器");
      });
      stkHistClear.addEventListener("click", function () {
        if (window.RisuanjiUI) {
          window.RisuanjiUI.clearHistory("stock");
          renderStkHistory();
          window.RisuanjiUI.showToast("已清空台股試算紀錄");
        }
      });
      stkHistList.addEventListener("click", function (e) {
        var idxAttr = e.target.getAttribute("data-stk-hist-idx");
        if (idxAttr === null || !window.RisuanjiUI) return;
        var items = window.RisuanjiUI.loadHistory("stock");
        var picked = items[Number(idxAttr)];
        if (picked) {
          assetType = picked.t === "etf" ? "etf" : "stock";
          typeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-stk-type") === assetType); });
          buyEl.value = picked.b;
          sellEl.value = picked.s;
          lotsEl.value = picked.l;
          discEl.value = picked.d;
          update();
          window.RisuanjiUI.showToast("已還原該筆台股試算");
        }
      });
      renderStkHistory();
    }

    update();
  }

  function initHomeSearch() {
    var inputEl = document.getElementById("home-tool-search");
    var gridEl = document.getElementById("home-tools-grid");
    if (!inputEl || !gridEl) return;

    var PIN_KEY = "risuanji_pinned_tools";
    var cards = Array.prototype.slice.call(gridEl.querySelectorAll(".tool-card-wrap"));
    var clearBtn = document.getElementById("home-search-clear");
    var countEl = document.getElementById("home-search-count");
    var emptyEl = document.getElementById("home-search-empty");
    var termEl = document.getElementById("home-search-term");
    var resetBtn = document.getElementById("home-search-reset");
    var catBtns = Array.prototype.slice.call(document.querySelectorAll("[data-home-cat]"));
    var activeCat = "all";

    function loadPins() {
      try {
        var raw = localStorage.getItem(PIN_KEY);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    function applyPinOrder() {
      var pins = loadPins();
      var ordered = cards.slice().sort(function (a, b) {
        var idA = a.getAttribute("data-tool-id");
        var idB = b.getAttribute("data-tool-id");
        var iA = pins.indexOf(idA);
        var iB = pins.indexOf(idB);
        if (iA !== -1 && iB !== -1) return iA - iB;
        if (iA !== -1) return -1;
        if (iB !== -1) return 1;
        return cards.indexOf(a) - cards.indexOf(b);
      });
      ordered.forEach(function (wrap) {
        gridEl.appendChild(wrap);
        var id = wrap.getAttribute("data-tool-id");
        var isPinned = pins.indexOf(id) !== -1;
        var cardEl = wrap.querySelector(".tool-card");
        var pinBtn = wrap.querySelector(".pin-btn");
        if (cardEl) cardEl.classList.toggle("pinned", isPinned);
        if (pinBtn) {
          pinBtn.classList.toggle("active", isPinned);
          pinBtn.textContent = isPinned ? "已釘選" : "釘選";
        }
      });
    }

    gridEl.addEventListener("click", function (e) {
      var pinBtn = e.target.closest ? e.target.closest("[data-pin-id]") : null;
      if (!pinBtn) return;
      e.preventDefault();
      e.stopPropagation();
      var id = pinBtn.getAttribute("data-pin-id");
      var pins = loadPins();
      var idx = pins.indexOf(id);
      if (idx === -1) {
        pins.unshift(id);
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已將此工具釘選至首頁最前方");
      } else {
        pins.splice(idx, 1);
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已取消釘選");
      }
      try { localStorage.setItem(PIN_KEY, JSON.stringify(pins)); } catch (err) {}
      applyPinOrder();
    });

    function filter() {
      var q = (inputEl.value || "").trim().toLowerCase();
      var tokens = q ? q.split(/\s+/) : [];
      var shown = 0;

      cards.forEach(function (wrap) {
        var catMatch = activeCat === "all" || wrap.getAttribute("data-category") === activeCat;
        var hay = (wrap.textContent + " " + (wrap.getAttribute("data-keywords") || "")).toLowerCase();
        var kwMatch = tokens.every(function (tk) {
          return hay.indexOf(tk) !== -1;
        });
        var match = catMatch && kwMatch;
        wrap.style.display = match ? "" : "none";
        if (match) shown++;
      });

      if (clearBtn) clearBtn.style.display = q ? "" : "none";
      if (countEl) {
        if (q || activeCat !== "all") {
          countEl.textContent = "顯示 " + shown + " 款符合工具（共 " + cards.length + " 款）";
        } else {
          countEl.textContent = "共顯示 " + cards.length + " 款工具";
        }
      }
      if (emptyEl) {
        emptyEl.style.display = shown === 0 ? "block" : "none";
      }
      if (termEl) termEl.textContent = inputEl.value.trim() || "此分類";
    }

    catBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeCat = btn.getAttribute("data-home-cat") || "all";
        catBtns.forEach(function (b) {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-pressed", String(b === btn));
        });
        filter();
      });
    });

    inputEl.addEventListener("input", filter);
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && inputEl.value) {
        inputEl.value = "";
        filter();
      }
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        inputEl.value = "";
        filter();
        inputEl.focus();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        inputEl.value = "";
        activeCat = "all";
        catBtns.forEach(function (b) {
          var isAll = b.getAttribute("data-home-cat") === "all";
          b.classList.toggle("active", isAll);
          b.setAttribute("aria-pressed", String(isAll));
        });
        filter();
        inputEl.focus();
      });
    }

    document.querySelectorAll("[data-search-chip]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        activeCat = "all";
        catBtns.forEach(function (b) {
          var isAll = b.getAttribute("data-home-cat") === "all";
          b.classList.toggle("active", isAll);
          b.setAttribute("aria-pressed", String(isAll));
        });
        inputEl.value = chip.getAttribute("data-search-chip");
        filter();
      });
    });

    applyPinOrder();
    filter();

    // Render 最近使用快捷列 (localStorage)
    var recentBar = document.getElementById("home-recent-bar");
    if (recentBar) {
      try {
        var raw = localStorage.getItem("risuanji_recent_tools");
        var list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list) && list.length > 0) {
          var seenRecent = {};
          var dedupRecent = [];
          list.forEach(function (it) {
            if (!it || !it.href) return;
            var cleanHref = it.href.indexOf("/") === 0 ? it.href.replace(/\.html$/i, "") : "/" + String(it.href).replace(/\.html$/i, "");
            if (!seenRecent[cleanHref]) {
              seenRecent[cleanHref] = true;
              dedupRecent.push({ href: cleanHref, label: it.label });
            }
          });
          if (dedupRecent.length > 0) {
            recentBar.innerHTML =
              '<span class="recent-bar-label">最近使用：</span>' +
              dedupRecent
                .map(function (it) {
                  return '<a class="recent-pill" href="' + escapeHtml(it.href) + '">' + escapeHtml(it.label) + "</a>";
                })
                .join("");
            recentBar.classList.add("visible");
          }
        }
      } catch (e) {}
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initHomeSearch();
    initInvoicePage();
    initElectricityPage();
    initCarTaxPage();
    initPostagePage();
    initTicketDatePage();
    initRailFarePage();
    initStockFeePage();
  });
})(typeof window !== "undefined" ? window : globalThis);
