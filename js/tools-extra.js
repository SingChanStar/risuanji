/* ==========================================================================
   日算集｜百科擴充九大工具核心運算與互動視覺預覽模組 (Vanilla JS)
   涵蓋：坪數公設、冷氣坪數 BTU/kW、台灣水費、國道 ETC、民國西元歲數、
        台灣工作天數＆1960–2040 萬年曆、台斤台兩換算、BMI/BMR/TDEE、定期定額複利
   ========================================================================== */
(function (root) {
  "use strict";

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
      if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
    });
    var qs = sp.toString();
    return qs ? base + "?" + qs : base;
  }

  // --------------------------------------------------------------------------
  // 1. 房屋坪數 ＆ 平方公尺／公設比實際室內坪換算
  // 法源：內政部《地籍測量實施規則》 1 坪 = 3.305785 m² (400/121 m²)
  // --------------------------------------------------------------------------
  var M2_PER_PING = 400 / 121; // 3.305785123966942

  function calcPingArea(valInput, mode, pubRatioInput, unitPriceWanInput) {
    var val = Math.max(0, Number(valInput) || 0);
    var pubRatio = Math.max(0, Math.min(80, Number(pubRatioInput) || 0));
    var unitPriceWan = Math.max(0, Number(unitPriceWanInput) || 0);

    var ping = mode === "m2" ? val / M2_PER_PING : val;
    var m2 = mode === "m2" ? val : val * M2_PER_PING;
    var pubPing = ping * (pubRatio / 100);
    var realPing = Math.max(0, ping - pubPing);
    var realM2 = realPing * M2_PER_PING;

    var totalPriceWan = ping * unitPriceWan;
    var realUnitPriceWan = realPing > 0 ? totalPriceWan / realPing : 0;

    return {
      ping: ping,
      m2: m2,
      pubRatio: pubRatio,
      pubPing: pubPing,
      realPing: realPing,
      realM2: realM2,
      unitPriceWan: unitPriceWan,
      totalPriceWan: totalPriceWan,
      realUnitPriceWan: realUnitPriceWan
    };
  }

  // --------------------------------------------------------------------------
  // 2. 冷氣坪數 ＆ 建議噸數／BTU／kW 換算機
  // 依據：經濟部能源署冷房標示規範與工研院／台灣冷凍空調學會住宅標準（450 kcal/h/坪）
  // --------------------------------------------------------------------------
  function calcAcBtu(pingInput, opts) {
    var ping = Math.max(0.5, Number(pingInput) || 0);
    var o = opts || {};
    var factor = 1.0;
    var factors = [{ name: "標準住宅基準（每坪 450 kcal/h）", addPct: 0 }];
    if (o.westSun) { factor += 0.15; factors.push({ name: "西曬日照熱源", addPct: 15 }); }
    if (o.topFloor) { factor += 0.20; factors.push({ name: "頂樓／鐵皮隔熱負荷", addPct: 20 }); }
    if (o.highCeiling) { factor += 0.15; factors.push({ name: "挑高空間（>3.2 公尺）", addPct: 15 }); }
    if (o.largeWindow) { factor += 0.10; factors.push({ name: "大面積落地窗／開放廚房", addPct: 10 }); }
    if (o.manyPeople) { factor += 0.10; factors.push({ name: "多人活動／電腦電器熱源", addPct: 10 }); }

    var baseKcal = ping * 450;
    var recKcal = baseKcal * factor;
    var recKw = recKcal / 860; // 1 kW = 860 kcal/h
    var recBtu = recKcal * 3.96832; // 1 kcal/h ≈ 3.96832 BTU/h
    var recTons = recKw / 2.8; // 台灣空調慣用 1 噸 ≈ 2.8 kW (2,500 kcal/h)

    // 對應市售常見變頻冷氣標準級距 (kW)
    var stdClasses = [2.2, 2.8, 3.6, 4.1, 5.0, 6.3, 7.2, 8.0, 9.0, 10.0, 11.2];
    var suggestedClass = stdClasses[stdClasses.length - 1];
    for (var i = 0; i < stdClasses.length; i++) {
      if (stdClasses[i] >= recKw) {
        suggestedClass = stdClasses[i];
        break;
      }
    }

    return {
      ping: ping,
      factor: factor,
      factors: factors,
      baseKcal: baseKcal,
      recKcal: recKcal,
      recKw: recKw,
      recBtu: recBtu,
      recTons: recTons,
      suggestedClassKw: suggestedClass
    };
  }

  // --------------------------------------------------------------------------
  // 3. 台灣自來水費試算（台水 4 段 vs. 臺北自來水事業處 5 段，含 5% 營業稅）
  // --------------------------------------------------------------------------
  var WATER_PROVIDERS = {
    twc: {
      name: "台灣自來水公司（全台多數縣市）",
      baseFees: { "13": 17.85, "20": 35.70, "25": 66.15, "40": 196.35 },
      tiers: [
        { name: "第 1 段", min: 0, max: 10, rate: 7.35 },
        { name: "第 2 段", min: 10, max: 30, rate: 9.45 },
        { name: "第 3 段", min: 30, max: 50, rate: 11.55 },
        { name: "第 4 段", min: 50, max: Infinity, rate: 12.075 }
      ]
    },
    twdc: {
      name: "臺北自來水事業處（台北市＆新北部分區）",
      baseFees: { "13": 17, "20": 68, "25": 126, "40": 374 },
      tiers: [
        { name: "第 1 級", min: 0, max: 20, rate: 5.0 },
        { name: "第 2 級", min: 20, max: 60, rate: 6.7 },
        { name: "第 3 級", min: 60, max: 200, rate: 8.5 },
        { name: "第 4 級", min: 200, max: 1000, rate: 14.0 },
        { name: "第 5 級", min: 1000, max: Infinity, rate: 20.0 }
      ]
    }
  };

  function calcWaterBill(providerKey, monthsInput, meterKey, unitsInput) {
    var key = providerKey === "twdc" ? "twdc" : "twc";
    var prov = WATER_PROVIDERS[key];
    var m = monthsInput === 1 ? 1 : 2;
    var meter = prov.baseFees[String(meterKey)] !== undefined ? String(meterKey) : "20";
    var units = Math.max(0, Number(unitsInput) || 0);

    var baseFee = prov.baseFees[meter] * m;
    var usageFee = 0;
    var breakdown = [];

    for (var i = 0; i < prov.tiers.length; i++) {
      var t = prov.tiers[i];
      var lower = t.min * m;
      var upper = t.max === Infinity ? Infinity : t.max * m;
      var used = units > lower ? Math.min(units, upper) - lower : 0;
      var cost = used * t.rate;
      usageFee += cost;
      breakdown.push({
        tierIndex: i + 1,
        name: t.name,
        rangeLabel: t.max === Infinity ? (lower + 1) + " 度以上" : (lower === 0 ? "1" : lower + 1) + "–" + upper + " 度",
        used: used,
        rate: t.rate,
        cost: cost
      });
    }

    var total = baseFee + usageFee;
    var avgPerUnit = units > 0 ? total / units : 0;

    return {
      provider: key,
      providerName: prov.name,
      months: m,
      meter: meter,
      units: units,
      baseFee: baseFee,
      usageFee: usageFee,
      total: total,
      totalRounded: Math.round(total),
      avgPerUnit: avgPerUnit,
      breakdown: breakdown
    };
  }

  // --------------------------------------------------------------------------
  // 4. 國道計程收費（ETC）里程試算機（交通部高速公路局標準）
  // --------------------------------------------------------------------------
  var ETC_RATES = {
    small: { name: "小型車（自用小客車／小貨車）", std: 1.20, longDist: 0.90 },
    large: { name: "大型車（大客車／大貨車）", std: 1.50, longDist: 1.12 },
    trailer: { name: "聯結車", std: 1.80, longDist: 1.35 }
  };

  function calcEtcToll(vehicleKey, kmInput, useFree20, useEtag90) {
    var vKey = ETC_RATES[vehicleKey] ? vehicleKey : "small";
    var r = ETC_RATES[vKey];
    var km = Math.max(0, Number(kmInput) || 0);
    var freeKm = useFree20 ? Math.min(km, 20) : 0;
    var stdKm = useFree20
      ? Math.max(0, Math.min(km, 200) - 20)
      : Math.min(km, 200);
    var longKm = Math.max(0, km - 200);

    var stdCost = stdKm * r.std;
    var longCost = longKm * r.longDist;
    var rawTotal = stdCost + longCost;
    var finalRaw = useEtag90 ? rawTotal * 0.9 : rawTotal;
    var finalRounded = Math.round(finalRaw);
    var etagSaved = useEtag90 ? Math.max(0, Math.round(rawTotal) - finalRounded) : 0;

    return {
      vehicle: vKey,
      vehicleName: r.name,
      km: km,
      freeKm: freeKm,
      stdKm: stdKm,
      longKm: longKm,
      stdRate: r.std,
      longRate: r.longDist,
      stdCost: stdCost,
      longCost: longCost,
      rawTotal: rawTotal,
      useFree20: !!useFree20,
      useEtag90: !!useEtag90,
      finalRounded: finalRounded,
      etagSaved: etagSaved
    };
  }

  // --------------------------------------------------------------------------
  // 5. 民國年 ⇄ 西元年 ⇄ 歲數／生肖／星座秒算機
  // --------------------------------------------------------------------------
  var ZODIACS = ["鼠", "牛", "虎", "兔", "龍", "蛇", "馬", "羊", "猴", "雞", "狗", "豬"];

  function getConstellation(month, day) {
    var m = Number(month) || 1;
    var d = Number(day) || 1;
    var table = [
      [1, 20, "水瓶座"], [2, 19, "雙魚座"], [3, 21, "牡羊座"], [4, 20, "金牛座"],
      [5, 21, "雙子座"], [6, 22, "巨蟹座"], [7, 23, "獅子座"], [8, 23, "處女座"],
      [9, 23, "天秤座"], [10, 24, "天蠍座"], [11, 23, "射手座"], [12, 22, "摩羯座"]
    ];
    for (var i = table.length - 1; i >= 0; i--) {
      if (m > table[i][0] || (m === table[i][0] && d >= table[i][1])) {
        return table[i][2];
      }
    }
    return "摩羯座";
  }

  function calcRocYear(yearInput, mode, birthMonthInput, birthDayInput, refDateObj) {
    var raw = Math.round(Number(yearInput) || 0);
    var adYear, rocYear;
    if (mode === "roc") {
      rocYear = raw === 0 ? 1 : raw;
      adYear = rocYear > 0 ? rocYear + 1911 : 1912 + rocYear;
    } else {
      adYear = Math.max(1800, Math.min(2200, raw || 1995));
      rocYear = adYear >= 1912 ? adYear - 1911 : adYear - 1912;
    }

    var rocLabel = rocYear > 0 ? "民國 " + rocYear + " 年" : "民前 " + Math.abs(rocYear) + " 年";
    var bm = Math.max(1, Math.min(12, Math.round(Number(birthMonthInput) || 1)));
    var bd = Math.max(1, Math.min(31, Math.round(Number(birthDayInput) || 1)));

    var now = refDateObj || new Date();
    var curY = now.getFullYear();
    var curM = now.getMonth() + 1;
    var curD = now.getDate();

    var realAge = curY - adYear;
    if (curM < bm || (curM === bm && curD < bd)) realAge -= 1;
    var nominalAge = curY - adYear + 1;

    var zodiacIdx = ((adYear - 4) % 12 + 12) % 12;
    var zodiac = ZODIACS[zodiacIdx];
    var constellation = getConstellation(bm, bd);

    return {
      adYear: adYear,
      rocYear: rocYear,
      rocLabel: rocLabel,
      birthMonth: bm,
      birthDay: bd,
      realAge: Math.max(0, realAge),
      nominalAge: Math.max(1, nominalAge),
      isFuture: adYear > curY,
      zodiac: zodiac,
      constellation: constellation
    };
  }

  // --------------------------------------------------------------------------
  // 6. 台灣工作天數 ＆ 專案到期日 ＋ 1960–2040 台灣法定國定假日萬年曆
  // 法源：《紀念日及節日實施條例》（2025 年 4+1 新制，共 16 日）＋ 補假原則
  // --------------------------------------------------------------------------
  // Format: year -> [CNY_Day1, DragonBoat, MidAutumn, Qingming]
  var TW_LUNAR_SOLAR_1960_2040 = {
    "1960":["01-28","05-29","10-05","04-05"],"1961":["02-15","06-17","09-24","04-05"],"1962":["02-05","06-06","09-13","04-05"],"1963":["01-25","06-25","10-02","04-05"],"1964":["02-13","06-14","09-20","04-05"],
    "1965":["02-02","06-04","09-10","04-05"],"1966":["01-21","06-23","09-29","04-05"],"1967":["02-09","06-12","09-18","04-05"],"1968":["01-30","05-31","10-06","04-05"],"1969":["02-17","06-19","09-26","04-05"],
    "1970":["02-06","06-08","09-15","04-05"],"1971":["01-27","05-28","10-03","04-05"],"1972":["02-15","06-15","09-22","04-05"],"1973":["02-03","06-05","09-11","04-05"],"1974":["01-23","06-24","09-30","04-05"],
    "1975":["02-11","06-14","09-20","04-05"],"1976":["01-31","06-02","09-08","04-04"],"1977":["02-18","06-21","09-27","04-05"],"1978":["02-07","06-10","09-17","04-05"],"1979":["01-28","05-30","10-05","04-05"],
    "1980":["02-16","06-17","09-23","04-04"],"1981":["02-05","06-06","09-12","04-05"],"1982":["01-25","06-25","10-01","04-05"],"1983":["02-13","06-15","09-21","04-05"],"1984":["02-02","06-04","09-10","04-04"],
    "1985":["02-20","06-22","09-29","04-05"],"1986":["02-09","06-11","09-18","04-05"],"1987":["01-29","05-31","10-07","04-05"],"1988":["02-17","06-18","09-25","04-04"],"1989":["02-06","06-08","09-14","04-05"],
    "1990":["01-27","05-28","10-03","04-05"],"1991":["02-15","06-16","09-22","04-05"],"1992":["02-04","06-05","09-11","04-04"],"1993":["01-23","06-24","09-30","04-05"],"1994":["02-10","06-13","09-20","04-05"],
    "1995":["01-31","06-02","09-09","04-05"],"1996":["02-19","06-20","09-27","04-04"],"1997":["02-07","06-09","09-16","04-05"],"1998":["01-28","05-30","10-05","04-05"],"1999":["02-16","06-18","09-24","04-05"],
    "2000":["02-05","06-06","09-12","04-04"],"2001":["01-24","06-25","10-01","04-05"],"2002":["02-12","06-15","09-21","04-05"],"2003":["02-01","06-04","09-11","04-05"],"2004":["01-22","06-22","09-28","04-04"],
    "2005":["02-09","06-11","09-18","04-05"],"2006":["01-29","05-31","10-06","04-05"],"2007":["02-18","06-19","09-25","04-05"],"2008":["02-07","06-08","09-14","04-04"],"2009":["01-26","05-28","10-03","04-04"],
    "2010":["02-14","06-16","09-22","04-05"],"2011":["02-03","06-06","09-12","04-05"],"2012":["01-23","06-23","09-30","04-04"],"2013":["02-10","06-12","09-19","04-04"],"2014":["01-31","06-02","09-08","04-05"],
    "2015":["02-19","06-20","09-27","04-05"],"2016":["02-08","06-09","09-15","04-04"],"2017":["01-28","05-30","10-04","04-04"],"2018":["02-16","06-18","09-24","04-05"],"2019":["02-05","06-07","09-13","04-05"],
    "2020":["01-25","06-25","10-01","04-04"],"2021":["02-12","06-14","09-21","04-04"],"2022":["02-01","06-03","09-10","04-05"],"2023":["01-22","06-22","09-29","04-05"],"2024":["02-10","06-10","09-17","04-04"],
    "2025":["01-29","05-31","10-06","04-04"],"2026":["02-17","06-19","09-25","04-05"],"2027":["02-06","06-09","09-15","04-05"],"2028":["01-26","05-28","10-03","04-04"],"2029":["02-13","06-16","09-22","04-04"],
    "2030":["02-03","06-05","09-12","04-05"],"2031":["01-23","06-24","10-01","04-05"],"2032":["02-11","06-12","09-19","04-04"],"2033":["01-31","06-01","09-08","04-04"],"2034":["02-19","06-20","09-27","04-05"],
    "2035":["02-08","06-10","09-16","04-05"],"2036":["01-28","05-30","10-04","04-04"],"2037":["02-15","06-18","09-24","04-04"],"2038":["02-04","06-07","09-13","04-05"],"2039":["01-24","05-27","10-02","04-05"],
    "2040":["02-12","06-14","09-20","04-04"]
  };

  function parseYMD(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function formatYMD(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function shiftDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  var HOLIDAY_CACHE = {};

  function getTaiwanHolidays(year, applyMakeup) {
    var y = Number(year);
    var mk = applyMakeup !== false;
    var cacheKey = y + "_" + (mk ? "1" : "0");
    if (HOLIDAY_CACHE[cacheKey]) return HOLIDAY_CACHE[cacheKey];

    var map = {};
    function setHol(dateObj, name) {
      var k = formatYMD(dateObj);
      if (map[k]) {
        if (map[k].indexOf(name) === -1) map[k] += "／" + name;
      } else {
        map[k] = name;
      }
    }

    var row = TW_LUNAR_SOLAR_1960_2040[String(y)];
    var fixedList = [
      [y + "-01-01", "中華民國開國紀念日（元旦）"],
      [y + "-02-28", "和平紀念日"],
      [y + "-04-04", "兒童節"],
      [y + "-05-01", "勞動節"],
      [y + "-09-28", "教師節（孔子誕辰）"],
      [y + "-10-10", "國慶日"],
      [y + "-10-25", "臺灣光復暨古寧頭大捷紀念日"],
      [y + "-12-25", "行憲紀念日"]
    ];

    var coreDates = [];
    fixedList.forEach(function (pair) {
      var dt = parseYMD(pair[0]);
      setHol(dt, pair[1]);
      coreDates.push({ date: dt, name: pair[1], isSpring: false });
    });

    if (row) {
      var cny1 = parseYMD(y + "-" + row[0]);
      var springDays = [
        [shiftDays(cny1, -2), "農曆小年夜"],
        [shiftDays(cny1, -1), "農曆除夕"],
        [cny1, "春節初一"],
        [shiftDays(cny1, 1), "春節初二"],
        [shiftDays(cny1, 2), "春節初三"]
      ];
      springDays.forEach(function (s) {
        setHol(s[0], s[1]);
        coreDates.push({ date: s[0], name: s[1], isSpring: true });
      });

      var dbf = parseYMD(y + "-" + row[1]);
      setHol(dbf, "端午節");
      coreDates.push({ date: dbf, name: "端午節", isSpring: false });

      var maf = parseYMD(y + "-" + row[2]);
      setHol(maf, "中秋節");
      coreDates.push({ date: maf, name: "中秋節", isSpring: false });

      var qm = parseYMD(y + "-" + row[3]);
      setHol(qm, "民族掃墓節（清明節）");
      coreDates.push({ date: qm, name: "清明節", isSpring: false });

      // 兒童節與清明節同為 4/4 時，依法另行補假一日（遇週日改補 4/5、遇週六改補 4/2，避開週末）
      if (mk && row[3] === "04-04") {
        var cDow = parseYMD(y + "-04-04").getDay();
        var childMakeup;
        if (cDow === 1) childMakeup = parseYMD(y + "-04-05"); // 4/4 週一 -> 4/3 為週日，改補週二 4/5
        else if (cDow === 0) childMakeup = parseYMD(y + "-04-02"); // 4/4 週日 -> 4/3 為週六，兒童節補週五 4/2（清明另由週日規則補週一 4/5）
        else if (cDow === 6) childMakeup = parseYMD(y + "-04-02"); // 4/4 週六 -> 週六規則補週五 4/3，重疊日另補週四 4/2
        else childMakeup = parseYMD(y + "-04-03"); // 4/4 週二～五 -> 依法於前一日 4/3 放假
        setHol(childMakeup, "兒童節／清明節補假");
      }
    }

    // 依法定補假原則：非春節國定假日逢週六補週五、逢週日補週一；春節逢週末順延至下一個上班日
    if (mk) {
      var springWeekendCount = 0;
      var lastSpring = null;

      coreDates.forEach(function (item) {
        var dow = item.date.getDay();
        if (item.isSpring) {
          if (!lastSpring || item.date > lastSpring) lastSpring = item.date;
          if (dow === 0 || dow === 6) springWeekendCount++;
          return;
        }
        if (dow === 6) {
          var fri = shiftDays(item.date, -1);
          if (!map[formatYMD(fri)] && fri.getDay() !== 0 && fri.getDay() !== 6) {
            setHol(fri, item.name + "（補假）");
          }
        } else if (dow === 0) {
          var mon = shiftDays(item.date, 1);
          if (!map[formatYMD(mon)] && mon.getDay() !== 0 && mon.getDay() !== 6) {
            setHol(mon, item.name + "（補假）");
          }
        }
      });

      if (lastSpring && springWeekendCount > 0) {
        var cursor = shiftDays(lastSpring, 1);
        var added = 0;
        while (added < springWeekendCount) {
          var cdow = cursor.getDay();
          var ck = formatYMD(cursor);
          if (cdow !== 0 && cdow !== 6 && !map[ck]) {
            setHol(cursor, "春節補假");
            added++;
          }
          cursor = shiftDays(cursor, 1);
        }
      }
    }

    HOLIDAY_CACHE[cacheKey] = map;
    return map;
  }

  function isWorkday(dateObj, applyMakeup) {
    var dow = dateObj.getDay();
    if (dow === 0 || dow === 6) return false;
    var hols = getTaiwanHolidays(dateObj.getFullYear(), applyMakeup);
    return !hols[formatYMD(dateObj)];
  }

  function calcWorkdaysRange(startYMD, endYMD, applyMakeup) {
    var s = parseYMD(startYMD);
    var e = parseYMD(endYMD);
    if (!s || !e) return null;
    if (e < s) { var tmp = s; s = e; e = tmp; }

    var totalDays = 0;
    var workdays = 0;
    var weekends = 0;
    var holidaysOnWeekday = [];

    var cur = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    var guard = 0;
    while (cur <= e && guard < 40000) {
      totalDays++;
      var dow = cur.getDay();
      var k = formatYMD(cur);
      var hols = getTaiwanHolidays(cur.getFullYear(), applyMakeup);
      if (dow === 0 || dow === 6) {
        weekends++;
      } else if (hols[k]) {
        holidaysOnWeekday.push({ date: k, name: hols[k] });
      } else {
        workdays++;
      }
      cur = shiftDays(cur, 1);
      guard++;
    }

    return {
      start: formatYMD(s),
      end: formatYMD(e),
      totalDays: totalDays,
      workdays: workdays,
      weekends: weekends,
      holidaysCount: holidaysOnWeekday.length,
      holidaysList: holidaysOnWeekday
    };
  }

  function addWorkdays(startYMD, countInput, applyMakeup) {
    var s = parseYMD(startYMD);
    if (!s) return null;
    var target = Math.max(0, Math.min(2000, Math.round(Number(countInput) || 0)));
    var cur = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    var added = 0;
    var guard = 0;
    while (added < target && guard < 10000) {
      cur = shiftDays(cur, 1);
      if (isWorkday(cur, applyMakeup)) added++;
      guard++;
    }
    return {
      start: formatYMD(s),
      workdaysAdded: target,
      dueDate: formatYMD(cur),
      dueWeekday: ["日", "一", "二", "三", "四", "五", "六"][cur.getDay()]
    };
  }

  function getYearHolidayOverview(year, applyMakeup) {
    var y = Math.max(1960, Math.min(2040, Number(year) || 2026));
    var mk = applyMakeup !== false;
    var hols = getTaiwanHolidays(y, mk);
    var wkNames = ["日", "一", "二", "三", "四", "五", "六"];

    var holidaysList = Object.keys(hols)
      .filter(function (k) { return k.indexOf(String(y) + "-") === 0; })
      .sort()
      .map(function (k) {
        var dt = parseYMD(k);
        return {
          date: k,
          month: dt.getMonth() + 1,
          day: dt.getDate(),
          weekday: wkNames[dt.getDay()],
          name: hols[k]
        };
      });

    // Detect consecutive 3+ day long weekends containing at least 1 statutory holiday
    var longWeekends = [];
    var cur = new Date(y, 0, 1);
    var end = new Date(y, 11, 31);
    var block = [];

    function flushBlock() {
      if (block.length >= 3) {
        var holNames = [];
        block.forEach(function (item) {
          if (item.holName) {
            var base = item.holName.replace(/（補假）/g, "").replace(/補假/g, "").trim();
            if (base.indexOf("春節") !== -1 || base.indexOf("除夕") !== -1 || base.indexOf("小年夜") !== -1) base = "農曆春節連假";
            else if (base.indexOf("元旦") !== -1) base = "元旦連假";
            else if (base.indexOf("和平") !== -1) base = "二二八連假";
            else if (base.indexOf("兒童") !== -1 || base.indexOf("清明") !== -1) base = "兒童清明連假";
            else if (base.indexOf("勞動") !== -1) base = "勞動節連假";
            else if (base.indexOf("端午") !== -1) base = "端午連假";
            else if (base.indexOf("教師") !== -1) base = "教師節連假";
            else if (base.indexOf("中秋") !== -1) base = "中秋連假";
            else if (base.indexOf("國慶") !== -1) base = "國慶連假";
            else if (base.indexOf("光復") !== -1) base = "光復節連假";
            else if (base.indexOf("行憲") !== -1) base = "行憲紀念日連假";
            if (base && holNames.indexOf(base) === -1) holNames.push(base);
          }
        });
        if (holNames.length > 0) {
          var first = block[0];
          var last = block[block.length - 1];
          longWeekends.push({
            title: holNames.slice(0, 2).join("／"),
            start: first.date,
            end: last.date,
            startMonth: first.month,
            days: block.length
          });
        }
      }
      block = [];
    }

    var totalWorkdays = 0;
    while (cur <= end) {
      var k = formatYMD(cur);
      var dow = cur.getDay();
      var hName = hols[k] || "";
      var isOff = dow === 0 || dow === 6 || !!hName;
      if (isOff) {
        block.push({ date: k, month: cur.getMonth() + 1, holName: hName });
      } else {
        totalWorkdays++;
        flushBlock();
      }
      cur = shiftDays(cur, 1);
    }
    flushBlock();

    return {
      year: y,
      rocYear: y - 1911,
      totalWorkdays: totalWorkdays,
      holidaysList: holidaysList,
      longWeekends: longWeekends
    };
  }

  function buildYearHolidaysIcs(year, applyMakeup) {
    var ov = getYearHolidayOverview(year, applyMakeup);
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Risuanji//Taiwan Holidays 1960-2040//ZH-TW",
      "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:台灣 " + ov.year + " 年國定假日（日算集）",
      "X-WR-TIMEZONE:Asia/Taipei"
    ];
    ov.holidaysList.forEach(function (h) {
      var dtStart = h.date.replace(/-/g, "");
      var nextDay = formatYMD(shiftDays(parseYMD(h.date), 1)).replace(/-/g, "");
      lines.push("BEGIN:VEVENT");
      lines.push("UID:tw-holiday-" + dtStart + "@risuanji.pages.dev");
      lines.push("DTSTART;VALUE=DATE:" + dtStart);
      lines.push("DTEND;VALUE=DATE:" + nextDay);
      lines.push("SUMMARY:[台灣國定假日] " + h.name);
      lines.push("DESCRIPTION:日算集 1960–2040 台灣國定假日萬年曆（依現行紀念日及節日實施條例）https://risuanji.pages.dev/workdays");
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  // --------------------------------------------------------------------------
  // 7. 台灣台斤／台兩 ⇄ 公克／公斤 ＆ 菜市場單價換算
  // 法源：經濟部標準檢驗局《度量衡法》 1 台斤 = 600g = 16 台兩 = 160 錢
  // --------------------------------------------------------------------------
  function calcTwWeight(valInput, unit, pricePerJinInput) {
    var val = Math.max(0, Number(valInput) || 0);
    var pricePerJin = Math.max(0, Number(pricePerJinInput) || 0);

    var grams = 0;
    if (unit === "jin") grams = val * 600;
    else if (unit === "liang") grams = val * 37.5;
    else if (unit === "qian") grams = val * 3.75;
    else if (unit === "kg") grams = val * 1000;
    else grams = val;

    var jin = grams / 600;
    var liang = grams / 37.5;
    var qian = grams / 3.75;
    var kg = grams / 1000;

    var pricePer100g = pricePerJin / 6;
    var pricePerKg = pricePerJin / 0.6;
    var pricePerLiang = pricePerJin / 16;
    var totalCost = jin * pricePerJin;

    return {
      grams: grams,
      kg: kg,
      jin: jin,
      liang: liang,
      qian: qian,
      pricePerJin: pricePerJin,
      pricePer100g: pricePer100g,
      pricePerKg: pricePerKg,
      pricePerLiang: pricePerLiang,
      totalCost: totalCost
    };
  }

  // --------------------------------------------------------------------------
  // 8. BMI、BMR 基礎代謝 ＆ TDEE 每日總消耗熱量
  // 權威文獻：衛福部國健署成人體位標準 ＋ Mifflin-St Jeor (1990) AJCN ＋ WHO/FAO/UNU PAL
  // --------------------------------------------------------------------------
  function calcBmiTdee(sex, ageInput, heightInput, weightInput, palInput) {
    var age = Math.max(10, Math.min(110, Number(ageInput) || 30));
    var hCm = Math.max(100, Math.min(240, Number(heightInput) || 170));
    var wKg = Math.max(25, Math.min(250, Number(weightInput) || 65));
    var pal = Math.max(1.1, Math.min(2.2, Number(palInput) || 1.375));
    var isMale = sex !== "female";

    var hM = hCm / 100;
    var bmi = wKg / (hM * hM);

    var category, catTone;
    if (bmi < 18.5) { category = "體重過輕"; catTone = "neutral"; }
    else if (bmi < 24) { category = "健康體位（標準）"; catTone = "ok"; }
    else if (bmi < 27) { category = "體重過重"; catTone = "warn"; }
    else if (bmi < 30) { category = "輕度肥胖"; catTone = "warn"; }
    else if (bmi < 35) { category = "中度肥胖"; catTone = "err"; }
    else { category = "重度肥胖"; catTone = "err"; }

    var idealMinKg = 18.5 * hM * hM;
    var idealMaxKg = 23.9 * hM * hM;

    // Mifflin-St Jeor (1990), Am J Clin Nutr 51(2):241-247
    var bmr = 10 * wKg + 6.25 * hCm - 5 * age + (isMale ? 5 : -161);
    var tdee = bmr * pal;
    var cutKcal = Math.max(bmr, tdee - 400);
    var bulkKcal = tdee + 300;
    var waterMinMl = Math.round(wKg * 30);
    var waterMaxMl = Math.round(wKg * 35);

    return {
      sex: isMale ? "male" : "female",
      age: age,
      heightCm: hCm,
      weightKg: wKg,
      pal: pal,
      bmi: bmi,
      category: category,
      catTone: catTone,
      idealMinKg: idealMinKg,
      idealMaxKg: idealMaxKg,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      cutKcal: Math.round(cutKcal),
      bulkKcal: Math.round(bulkKcal),
      waterMinMl: waterMinMl,
      waterMaxMl: waterMaxMl
    };
  }

  // --------------------------------------------------------------------------
  // 9. 定期定額複利 ＆ 存股滾雪球試算機
  // --------------------------------------------------------------------------
  function calcDcaCompound(initialInput, monthlyInput, ratePctInput, yearsInput, timing) {
    var initAmt = Math.max(0, Number(initialInput) || 0);
    var monthly = Math.max(0, Number(monthlyInput) || 0);
    var annualPct = Math.max(0, Math.min(50, Number(ratePctInput) || 0));
    var years = Math.max(1, Math.min(40, Math.round(Number(yearsInput) || 10)));
    var isBegin = timing !== "end";

    var rMonth = annualPct / 100 / 12;
    var balance = initAmt;
    var principal = initAmt;
    var yearly = [];

    for (var y = 1; y <= years; y++) {
      for (var m = 1; m <= 12; m++) {
        if (isBegin) {
          balance += monthly;
          principal += monthly;
          balance = balance * (1 + rMonth);
        } else {
          balance = balance * (1 + rMonth);
          balance += monthly;
          principal += monthly;
        }
      }
      var gain = Math.max(0, balance - principal);
      yearly.push({
        year: y,
        principal: Math.round(principal),
        gain: Math.round(gain),
        total: Math.round(balance)
      });
    }

    var finalTotal = Math.round(balance);
    var finalPrincipal = Math.round(principal);
    var finalGain = Math.max(0, finalTotal - finalPrincipal);
    var gainRatioPct = finalTotal > 0 ? (finalGain / finalTotal) * 100 : 0;
    var rule72Years = annualPct > 0 ? 72 / annualPct : null;

    return {
      initial: initAmt,
      monthly: monthly,
      annualPct: annualPct,
      years: years,
      timing: isBegin ? "begin" : "end",
      finalTotal: finalTotal,
      finalPrincipal: finalPrincipal,
      finalGain: finalGain,
      gainRatioPct: gainRatioPct,
      rule72Years: rule72Years,
      yearly: yearly
    };
  }

  var ExtraAPI = {
    calcPingArea: calcPingArea,
    calcAcBtu: calcAcBtu,
    calcWaterBill: calcWaterBill,
    calcEtcToll: calcEtcToll,
    calcRocYear: calcRocYear,
    getTaiwanHolidays: getTaiwanHolidays,
    getYearHolidayOverview: getYearHolidayOverview,
    buildYearHolidaysIcs: buildYearHolidaysIcs,
    calcWorkdaysRange: calcWorkdaysRange,
    addWorkdays: addWorkdays,
    calcTwWeight: calcTwWeight,
    calcBmiTdee: calcBmiTdee,
    calcDcaCompound: calcDcaCompound,
    TW_LUNAR_SOLAR_1960_2040: TW_LUNAR_SOLAR_1960_2040
  };

  if (typeof module !== "undefined" && module.exports) module.exports = ExtraAPI;
  if (root) root.RisuanjiCalcExtra = ExtraAPI;

  if (typeof document === "undefined") return;

  // ==========================================================================
  // DOM Initializers for the 9 New Tools
  // ==========================================================================

  // 1. Ping & Public Ratio Page
  function initPingPage() {
    var valEl = document.getElementById("ping-val");
    if (!valEl) return;
    var pubEl = document.getElementById("ping-pub");
    var priceEl = document.getElementById("ping-price");
    var modeBtns = document.querySelectorAll("[data-ping-mode]");
    var mode = "ping";
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("m") === "m2" || q.get("m") === "ping") {
        mode = q.get("m");
        modeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-ping-mode") === mode); });
      }
      if (q.get("v")) valEl.value = q.get("v");
      if (q.get("p")) pubEl.value = q.get("p");
      if (q.get("u")) priceEl.value = q.get("u");
    }

    function update() {
      var res = calcPingArea(valEl.value, mode, pubEl.value, priceEl.value);
      lastRes = res;
      document.getElementById("ping-out-ping").textContent = fmtDec(res.ping, 2) + " 坪";
      document.getElementById("ping-out-m2").textContent = fmtDec(res.m2, 2) + " m²";
      document.getElementById("ping-out-real").textContent = fmtDec(res.realPing, 2) + " 坪";
      document.getElementById("ping-out-pub").textContent = "公設約 " + fmtDec(res.pubPing, 2) + " 坪（" + fmtDec(res.pubRatio, 1) + "%）";
      document.getElementById("ping-out-total").textContent = res.totalPriceWan > 0 ? fmtDec(res.totalPriceWan, 0) + " 萬元" : "—";
      document.getElementById("ping-out-realprice").textContent = res.realUnitPriceWan > 0 ? fmtDec(res.realUnitPriceWan, 1) + " 萬／實坪" : "請填每坪單價";

      var realPct = Math.max(0, Math.min(100, 100 - res.pubRatio));
      document.getElementById("ping-bar-real").style.width = realPct + "%";
      document.getElementById("ping-bar-pub").style.width = res.pubRatio + "%";
      document.getElementById("ping-bar-real-lbl").textContent = "室內實坪 " + fmtDec(res.realPing, 2) + " 坪（" + fmtDec(realPct, 1) + "%）";
      document.getElementById("ping-bar-pub-lbl").textContent = "公設空間 " + fmtDec(res.pubPing, 2) + " 坪（" + fmtDec(res.pubRatio, 1) + "%）";

      var nextAcLink = document.getElementById("ping-next-ac");
      var nextAcSub = document.getElementById("ping-next-ac-sub");
      if (nextAcLink && res.realPing > 0) {
        var acP = Math.max(1, Math.round(res.realPing * 10) / 10);
        nextAcLink.href = "/ac-btu?p=" + encodeURIComponent(String(acP));
        if (nextAcSub) nextAcSub.textContent = "自動帶入實際室內 " + fmtDec(acP, 1) + " 坪，立即試算冷氣建議 kW 級距與噸數";
      }
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-ping-mode");
        modeBtns.forEach(function (b) { b.classList.toggle("active", b === btn); });
        update();
      });
    });
    document.querySelectorAll("[data-ping-preset]").forEach(function (c) {
      c.addEventListener("click", function () { pubEl.value = c.getAttribute("data-ping-preset"); update(); });
    });
    [valEl, pubEl, priceEl].forEach(function (el) { el.addEventListener("input", update); });

    document.getElementById("ping-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【房屋坪數與公設比試算】\n權狀坪數：" + fmtDec(lastRes.ping, 2) + " 坪（" + fmtDec(lastRes.m2, 2) + " m²）\n公設比：" + lastRes.pubRatio + "%（公設 " + fmtDec(lastRes.pubPing, 2) + " 坪）\n室內實坪：" + fmtDec(lastRes.realPing, 2) + " 坪\n" +
        (lastRes.totalPriceWan > 0 ? "總價：" + fmtDec(lastRes.totalPriceWan, 0) + " 萬元（實坪單價 " + fmtDec(lastRes.realUnitPriceWan, 1) + " 萬／坪）" : ""),
        "已複製坪數與實坪試算結果"
      );
    });
    document.getElementById("ping-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "房屋坪數 ＆ 公設比實坪試算",
        subtitle: "依內政部法定換算基準 1 坪 ＝ 3.305785 m²",
        highlightLabel: "實際可使用室內坪數",
        highlightValue: fmtDec(lastRes.realPing, 2) + " 坪（" + fmtDec(lastRes.realM2, 1) + " m²）",
        rows: [
          { label: "權狀總坪數", value: fmtDec(lastRes.ping, 2) + " 坪（" + fmtDec(lastRes.m2, 2) + " m²）" },
          { label: "公設比與公設坪數", value: lastRes.pubRatio + "%（" + fmtDec(lastRes.pubPing, 2) + " 坪）" },
          { label: "總價參考", value: lastRes.totalPriceWan > 0 ? fmtDec(lastRes.totalPriceWan, 0) + " 萬元" : "未填寫單價" },
          { label: "實坪真實單價", value: lastRes.realUnitPriceWan > 0 ? fmtDec(lastRes.realUnitPriceWan, 1) + " 萬元／實坪" : "—" }
        ],
        filename: "risuanji-ping-area.png"
      });
    });
    document.getElementById("ping-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ m: mode, v: valEl.value, p: pubEl.value, u: priceEl.value }), "已複製坪數換算連結");
    });
    document.getElementById("ping-reset-btn").addEventListener("click", function () {
      mode = "ping";
      modeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-ping-mode") === "ping"); });
      valEl.value = "30"; pubEl.value = "33"; priceEl.value = "55";
      update();
    });
    update();
  }

  // 2. AC BTU / kW Page
  function initAcPage() {
    var pingEl = document.getElementById("ac-ping");
    if (!pingEl) return;
    var lenEl = document.getElementById("ac-len");
    var widEl = document.getElementById("ac-wid");
    var checks = {
      westSun: document.getElementById("ac-west"),
      topFloor: document.getElementById("ac-top"),
      highCeiling: document.getElementById("ac-high"),
      largeWindow: document.getElementById("ac-win"),
      manyPeople: document.getElementById("ac-ppl")
    };
    var lastRes = null;

    var q = getUrlParams();
    if (q && q.get("p")) pingEl.value = q.get("p");

    function update() {
      var opts = {};
      Object.keys(checks).forEach(function (k) { opts[k] = checks[k] && checks[k].checked; });
      var res = calcAcBtu(pingEl.value, opts);
      lastRes = res;

      document.getElementById("ac-out-kw").textContent = fmtDec(res.recKw, 2) + " kW";
      document.getElementById("ac-out-class").textContent = "建議挑選 " + fmtDec(res.suggestedClassKw, 1) + " kW 級距";
      document.getElementById("ac-out-tons").textContent = fmtDec(res.recTons, 2) + " 噸";
      document.getElementById("ac-out-kcal").textContent = fmtNum(res.recKcal) + " kcal/h";
      document.getElementById("ac-out-btu").textContent = fmtNum(res.recBtu) + " BTU/h";

      var basePct = Math.round((1 / res.factor) * 100);
      var extraPct = 100 - basePct;
      document.getElementById("ac-bar-base").style.width = basePct + "%";
      document.getElementById("ac-bar-extra").style.width = extraPct + "%";
      document.getElementById("ac-factor-summary").textContent =
        "總冷房熱負荷係數：" + Math.round(res.factor * 100) + "%（基礎 100%" + (extraPct > 0 ? " ＋ 環境熱源加成 +" + Math.round((res.factor - 1) * 100) + "%" : "，無額外熱源") + "）";

      var nextElecLink = document.getElementById("ac-next-elec");
      var nextElecSub = document.getElementById("ac-next-elec-sub");
      if (nextElecLink) {
        // 依經濟部能源署一級能效變頻冷氣常見 CSPF ≈ 5.5 估算：每日吹 8 小時 × 雙月 60 天
        var est2mKwh = Math.max(20, Math.round((res.suggestedClassKw / 5.5) * 8 * 60));
        nextElecLink.href = "/electricity?kwh=" + est2mKwh + "&m=2&s=summer";
        if (nextElecSub) {
          nextElecSub.textContent = "預估 " + fmtDec(res.suggestedClassKw, 1) + " kW 變頻冷氣夏月每天吹 8 小時（雙月約 " + fmtNum(est2mKwh) + " 度），直接帶入台電 6 段試算";
        }
      }
    }

    document.getElementById("ac-dim-apply").addEventListener("click", function () {
      var l = Math.max(0, Number(lenEl.value) || 0);
      var w = Math.max(0, Number(widEl.value) || 0);
      if (l > 0 && w > 0) {
        pingEl.value = ((l * w) / M2_PER_PING).toFixed(1);
        update();
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已將長寬換算為 " + pingEl.value + " 坪");
      }
    });
    document.querySelectorAll("[data-ac-preset]").forEach(function (c) {
      c.addEventListener("click", function () { pingEl.value = c.getAttribute("data-ac-preset"); update(); });
    });
    pingEl.addEventListener("input", update);
    Object.keys(checks).forEach(function (k) { if (checks[k]) checks[k].addEventListener("change", update); });

    document.getElementById("ac-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【冷氣坪數與冷房能力試算】\n空間坪數：" + lastRes.ping + " 坪（負荷係數 " + Math.round(lastRes.factor * 100) + "%）\n建議冷房能力：" + fmtDec(lastRes.recKw, 2) + " kW（市售建議選 " + fmtDec(lastRes.suggestedClassKw, 1) + " kW 級）\n換算單位：" + fmtNum(lastRes.recKcal) + " kcal/h ｜ " + fmtNum(lastRes.recBtu) + " BTU/h ｜ 約 " + fmtDec(lastRes.recTons, 2) + " 噸",
        "已複製冷氣冷房能力試算結果"
      );
    });
    document.getElementById("ac-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "冷氣坪數 ＆ 冷房能力建議",
        subtitle: "空間 " + lastRes.ping + " 坪｜熱負荷係數 " + Math.round(lastRes.factor * 100) + "%",
        highlightLabel: "建議市售冷氣級距（台灣標準 kW）",
        highlightValue: fmtDec(lastRes.suggestedClassKw, 1) + " kW 級（需求 " + fmtDec(lastRes.recKw, 2) + " kW）",
        rows: [
          { label: "建議冷房熱量（kcal/h）", value: fmtNum(lastRes.recKcal) + " kcal/h" },
          { label: "建議冷房能力（BTU/h）", value: fmtNum(lastRes.recBtu) + " BTU/h" },
          { label: "台灣慣用噸數參考", value: "約 " + fmtDec(lastRes.recTons, 2) + " 噸" }
        ],
        filename: "risuanji-ac-btu.png"
      });
    });
    document.getElementById("ac-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ p: pingEl.value }), "已複製冷氣試算連結");
    });
    document.getElementById("ac-reset-btn").addEventListener("click", function () {
      pingEl.value = "5";
      Object.keys(checks).forEach(function (k) { if (checks[k]) checks[k].checked = false; });
      update();
    });
    update();
  }

  // 3. Water Bill Page
  function initWaterPage() {
    var unitsEl = document.getElementById("water-units");
    if (!unitsEl) return;
    var meterEl = document.getElementById("water-meter");
    var provBtns = document.querySelectorAll("[data-water-prov]");
    var mBtns = document.querySelectorAll("[data-water-months]");
    var provider = "twc";
    var months = 2;
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("p") === "twdc" || q.get("p") === "twc") {
        provider = q.get("p");
        provBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-water-prov") === provider); });
      }
      if (q.get("m") === "1" || q.get("m") === "2") {
        months = Number(q.get("m"));
        mBtns.forEach(function (b) { b.classList.toggle("active", Number(b.getAttribute("data-water-months")) === months); });
      }
      if (q.get("u")) unitsEl.value = q.get("u");
      if (q.get("d")) meterEl.value = q.get("d");
    }

    function update() {
      var res = calcWaterBill(provider, months, meterEl.value, unitsEl.value);
      lastRes = res;
      document.getElementById("water-out-total").textContent = "NT$ " + fmtNum(res.totalRounded);
      document.getElementById("water-out-avg").textContent = "平均每度 " + fmtDec(res.avgPerUnit, 2) + " 元";
      document.getElementById("water-out-base").textContent = "NT$ " + fmtDec(res.baseFee, 1);
      document.getElementById("water-out-usage").textContent = "NT$ " + fmtDec(res.usageFee, 1);

      var maxC = 1;
      res.breakdown.forEach(function (b) { if (b.cost > maxC) maxC = b.cost; });
      document.getElementById("water-waterfall").innerHTML = res.breakdown
        .map(function (b) {
          var pct = b.cost > 0 ? Math.max(5, Math.round((b.cost / maxC) * 100)) : 0;
          return (
            '<div class="wf-row">' +
              '<div class="wf-label">' + escapeHtml(b.name) + " (" + b.rate + "元)<small>" + escapeHtml(b.rangeLabel) + "・" + fmtNum(b.used) + " 度</small></div>" +
              '<div class="wf-track"><div class="wf-bar wf-tier-' + Math.min(6, b.tierIndex) + '" style="width:' + pct + '%"></div></div>' +
              '<div class="wf-cost num">$' + fmtNum(Math.round(b.cost)) + "</div>" +
            "</div>"
          );
        })
        .join("");

      var altProv = provider === "twc" ? "twdc" : "twc";
      var altRes = calcWaterBill(altProv, months, meterEl.value, unitsEl.value);
      document.getElementById("water-compare-tip").textContent =
        "跨區對比：相同 " + fmtNum(res.units) + " 度（" + res.meter + "mm）若於「" + altRes.providerName + "」計費約 NT$ " + fmtNum(altRes.totalRounded) + "。";
    }

    provBtns.forEach(function (b) { b.addEventListener("click", function () { provider = b.getAttribute("data-water-prov"); provBtns.forEach(function (x) { x.classList.toggle("active", x === b); }); update(); }); });
    mBtns.forEach(function (b) { b.addEventListener("click", function () { months = Number(b.getAttribute("data-water-months")); mBtns.forEach(function (x) { x.classList.toggle("active", x === b); }); update(); }); });
    document.querySelectorAll("[data-water-preset]").forEach(function (c) { c.addEventListener("click", function () { unitsEl.value = c.getAttribute("data-water-preset"); update(); }); });
    unitsEl.addEventListener("input", update);
    meterEl.addEventListener("change", update);

    document.getElementById("water-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【台灣自來水費試算】\n單位：" + lastRes.providerName + "（" + (lastRes.months === 2 ? "2 個月一期" : "單月") + "）\n口徑／用水：" + lastRes.meter + "mm・" + fmtNum(lastRes.units) + " 度\n基本費：NT$ " + fmtDec(lastRes.baseFee, 1) + "\n用水費：NT$ " + fmtDec(lastRes.usageFee, 1) + "\n合計應繳（未含代徵費）：NT$ " + fmtNum(lastRes.totalRounded),
        "已複製水費試算結果"
      );
    });
    document.getElementById("water-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "台灣自來水費試算結果",
        subtitle: lastRes.providerName + "｜" + (lastRes.months === 2 ? "雙月一期" : "單月"),
        highlightLabel: "本期水費合計（含基本費與營業稅）",
        highlightValue: "NT$ " + fmtNum(lastRes.totalRounded) + "（均價 " + fmtDec(lastRes.avgPerUnit, 2) + " 元/度）",
        rows: [
          { label: "水表口徑與用水度數", value: lastRes.meter + " mm・" + fmtNum(lastRes.units) + " 度" },
          { label: "基本費", value: "NT$ " + fmtDec(lastRes.baseFee, 1) },
          { label: "累進用水費", value: "NT$ " + fmtDec(lastRes.usageFee, 1) }
        ],
        filename: "risuanji-water-bill.png"
      });
    });
    document.getElementById("water-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ p: provider, m: months, d: meterEl.value, u: unitsEl.value }), "已複製水費試算連結");
    });
    document.getElementById("water-reset-btn").addEventListener("click", function () {
      provider = "twc"; months = 2;
      provBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-water-prov") === "twc"); });
      mBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-water-months") === "2"); });
      meterEl.value = "20"; unitsEl.value = "40";
      update();
    });
    update();
  }

  // 4. ETC Toll Page
  function initEtcPage() {
    var kmEl = document.getElementById("etc-km");
    if (!kmEl) return;
    var freeEl = document.getElementById("etc-free20");
    var etagEl = document.getElementById("etc-etag90");
    var vBtns = document.querySelectorAll("[data-etc-veh]");
    var vehicle = "small";
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("v") && ETC_RATES[q.get("v")]) {
        vehicle = q.get("v");
        vBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-etc-veh") === vehicle); });
      }
      if (q.get("km")) kmEl.value = q.get("km");
      if (q.get("f") === "0" || q.get("f") === "1") freeEl.checked = q.get("f") === "1";
      if (q.get("e") === "0" || q.get("e") === "1") etagEl.checked = q.get("e") === "1";
    }

    function update() {
      var res = calcEtcToll(vehicle, kmEl.value, freeEl.checked, etagEl.checked);
      lastRes = res;
      document.getElementById("etc-out-final").textContent = "NT$ " + fmtNum(res.finalRounded);
      document.getElementById("etc-out-raw").textContent = "原價 NT$ " + fmtNum(Math.round(res.rawTotal));
      document.getElementById("etc-out-saved").textContent = res.useEtag90 ? "eTag 9 折省 NT$ " + fmtNum(res.etagSaved) : "未啟用 eTag 9 折";

      var maxKm = Math.max(res.km, 1);
      document.getElementById("etc-waterfall").innerHTML = [
        { name: "免費優惠里程", sub: "0 元／km・" + fmtDec(res.freeKm, 1) + " km", km: res.freeKm, cost: 0, cls: "wf-tier-1" },
        { name: "標準費率里程", sub: res.stdRate.toFixed(2) + " 元／km・" + fmtDec(res.stdKm, 1) + " km", km: res.stdKm, cost: res.stdCost, cls: "wf-tier-3" },
        { name: "長途 75 折里程", sub: res.longRate.toFixed(2) + " 元／km・" + fmtDec(res.longKm, 1) + " km", km: res.longKm, cost: res.longCost, cls: "wf-tier-4" }
      ]
        .map(function (seg) {
          var pct = seg.km > 0 ? Math.max(6, Math.round((seg.km / maxKm) * 100)) : 0;
          return (
            '<div class="wf-row">' +
              '<div class="wf-label">' + seg.name + "<small>" + seg.sub + "</small></div>" +
              '<div class="wf-track"><div class="wf-bar ' + seg.cls + '" style="width:' + pct + '%"></div></div>' +
              '<div class="wf-cost num">$' + fmtNum(Math.round(seg.cost)) + "</div>" +
            "</div>"
          );
        })
        .join("");
    }

    vBtns.forEach(function (b) { b.addEventListener("click", function () { vehicle = b.getAttribute("data-etc-veh"); vBtns.forEach(function (x) { x.classList.toggle("active", x === b); }); update(); }); });
    document.querySelectorAll("[data-etc-preset]").forEach(function (c) { c.addEventListener("click", function () { kmEl.value = c.getAttribute("data-etc-preset"); update(); }); });
    [kmEl, freeEl, etagEl].forEach(function (el) { el.addEventListener("input", update); el.addEventListener("change", update); });

    document.getElementById("etc-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【國道 ETC 計程通行費試算】\n車種：" + lastRes.vehicleName + "\n當日國道總里程：" + lastRes.km + " 公里\n免費段：" + lastRes.freeKm + " km｜標準段：" + lastRes.stdKm + " km｜長途75折段：" + lastRes.longKm + " km\n預估通行費：" + (lastRes.useEtag90 ? "eTag 9 折後 " : "") + "NT$ " + fmtNum(lastRes.finalRounded),
        "已複製國道 ETC 通行費結果"
      );
    });
    document.getElementById("etc-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "國道 ETC 計程通行費試算",
        subtitle: lastRes.vehicleName + "｜里程 " + lastRes.km + " 公里",
        highlightLabel: lastRes.useEtag90 ? "預估實付通行費（含 eTag 9 折）" : "預估通行費（原價）",
        highlightValue: "NT$ " + fmtNum(lastRes.finalRounded),
        rows: [
          { label: "每日免費里程（0 元）", value: lastRes.freeKm + " 公里" },
          { label: "標準費率段（" + lastRes.stdRate + " 元/km）", value: lastRes.stdKm + " 公里（$" + fmtNum(Math.round(lastRes.stdCost)) + "）" },
          { label: "長途優惠段（" + lastRes.longRate + " 元/km）", value: lastRes.longKm + " 公里（$" + fmtNum(Math.round(lastRes.longCost)) + "）" }
        ],
        filename: "risuanji-etc-toll.png"
      });
    });
    document.getElementById("etc-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ v: vehicle, km: kmEl.value, f: freeEl.checked ? "1" : "0", e: etagEl.checked ? "1" : "0" }), "已複製 ETC 通行費連結");
    });
    document.getElementById("etc-reset-btn").addEventListener("click", function () {
      vehicle = "small";
      vBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-etc-veh") === "small"); });
      kmEl.value = "160"; freeEl.checked = true; etagEl.checked = true;
      update();
    });
    update();
  }

  // 5. ROC Year & Age Page
  function initRocYearPage() {
    var yearEl = document.getElementById("roc-year-val");
    if (!yearEl) return;
    var bmEl = document.getElementById("roc-birth-month");
    var bdEl = document.getElementById("roc-birth-day");
    var modeBtns = document.querySelectorAll("[data-roc-mode]");
    var mode = "roc";
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("m") === "ad" || q.get("m") === "roc") {
        mode = q.get("m");
        modeBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-roc-mode") === mode); });
      }
      if (q.get("y")) yearEl.value = q.get("y");
      if (q.get("bm")) bmEl.value = q.get("bm");
      if (q.get("bd")) bdEl.value = q.get("bd");
    }

    function update() {
      var res = calcRocYear(yearEl.value, mode, bmEl.value, bdEl.value);
      lastRes = res;
      document.getElementById("roc-out-ad").textContent = "西元 " + res.adYear + " 年";
      document.getElementById("roc-out-roc").textContent = res.rocLabel;
      document.getElementById("roc-out-realage").textContent = res.isFuture ? "尚未出生" : res.realAge + " 歲";
      document.getElementById("roc-out-nomage").textContent = res.isFuture ? "未來年份" : "傳統虛歲 " + res.nominalAge + " 歲";
      document.getElementById("roc-out-zodiac").textContent = "生肖屬「" + res.zodiac + "」";
      document.getElementById("roc-out-star").textContent = res.constellation;

      // Quick reference table around selected year
      var rows = [];
      for (var d = -2; d <= 2; d++) {
        var ay = res.adYear + d;
        var ry = ay >= 1912 ? "民國 " + (ay - 1911) + " 年" : "民前 " + Math.abs(ay - 1912) + " 年";
        var z = ZODIACS[((ay - 4) % 12 + 12) % 12];
        var hl = d === 0 ? ' style="background:var(--brand-soft-bg);font-weight:800;"' : "";
        rows.push("<tr" + hl + "><td class='num'>" + ay + " 年</td><td class='num'>" + ry + "</td><td>屬" + z + "</td></tr>");
      }
      document.getElementById("roc-near-tbody").innerHTML = rows.join("");

      var nextWdLink = document.getElementById("roc-next-workdays");
      var nextWdSub = document.getElementById("roc-next-workdays-sub");
      if (nextWdLink) {
        var clampedY = Math.max(1960, Math.min(2040, res.adYear));
        nextWdLink.href = "/workdays?y=" + clampedY + "&mo=1";
        if (nextWdSub) {
          nextWdSub.textContent =
            res.adYear >= 1960 && res.adYear <= 2040
              ? "直接開啟西元 " + res.adYear + " 年（" + res.rocLabel + "）全年國定假日與 12 個月連假總覽"
              : "目前萬年曆收錄 1960–2040 年，點擊前往查看 " + clampedY + " 年國定假日";
        }
      }
    }

    modeBtns.forEach(function (b) {
      b.addEventListener("click", function () {
        mode = b.getAttribute("data-roc-mode");
        modeBtns.forEach(function (x) { x.classList.toggle("active", x === b); });
        if (lastRes) yearEl.value = mode === "roc" ? String(lastRes.rocYear) : String(lastRes.adYear);
        update();
      });
    });
    document.querySelectorAll("[data-roc-preset]").forEach(function (c) {
      c.addEventListener("click", function () {
        mode = "roc";
        modeBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-roc-mode") === "roc"); });
        yearEl.value = c.getAttribute("data-roc-preset");
        update();
      });
    });
    [yearEl, bmEl, bdEl].forEach(function (el) { el.addEventListener("input", update); el.addEventListener("change", update); });

    document.getElementById("roc-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【民國／西元與年齡換算】\n" + lastRes.rocLabel + " ＝ 西元 " + lastRes.adYear + " 年\n生日：" + lastRes.birthMonth + " 月 " + lastRes.birthDay + " 日（" + lastRes.constellation + "・屬" + lastRes.zodiac + "）\n年齡：實歲 " + lastRes.realAge + " 歲／虛歲 " + lastRes.nominalAge + " 歲",
        "已複製民國西元與歲數結果"
      );
    });
    document.getElementById("roc-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "民國 ⇄ 西元 ＆ 年齡生肖對照",
        subtitle: "生日 " + lastRes.birthMonth + " 月 " + lastRes.birthDay + " 日",
        highlightLabel: "紀元換算結果",
        highlightValue: lastRes.rocLabel + " ＝ 西元 " + lastRes.adYear + " 年",
        rows: [
          { label: "實歲（法定週歲）", value: lastRes.isFuture ? "未來年份" : lastRes.realAge + " 歲" },
          { label: "傳統虛歲", value: lastRes.isFuture ? "—" : lastRes.nominalAge + " 歲" },
          { label: "生肖 ＆ 星座", value: "屬" + lastRes.zodiac + "・" + lastRes.constellation }
        ],
        filename: "risuanji-roc-year.png"
      });
    });
    document.getElementById("roc-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ m: mode, y: yearEl.value, bm: bmEl.value, bd: bdEl.value }), "已複製民國西元換算連結");
    });
    document.getElementById("roc-reset-btn").addEventListener("click", function () {
      mode = "roc";
      modeBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-roc-mode") === "roc"); });
      yearEl.value = "85"; bmEl.value = "6"; bdEl.value = "15";
      update();
    });
    update();
  }

  // 6. Workdays & 1960–2040 Interactive Taiwan Calendar Page
  function initWorkdaysPage() {
    var startEl = document.getElementById("wd-start");
    if (!startEl) return;
    var endEl = document.getElementById("wd-end");
    var addDaysEl = document.getElementById("wd-add-count");
    var makeupEl = document.getElementById("wd-makeup");
    var calYearEl = document.getElementById("wd-cal-year");
    var calMonthEl = document.getElementById("wd-cal-month");
    var calGridEl = document.getElementById("wd-cal-grid");
    var calHolListEl = document.getElementById("wd-cal-holidays");
    var modeBtns = document.querySelectorAll("[data-wd-mode]");
    var mode = "range";
    var lastRange = null;
    var lastDue = null;

    // Populate 1960-2040 year dropdown
    var yOpts = [];
    for (var yr = 1960; yr <= 2040; yr++) {
      yOpts.push('<option value="' + yr + '">' + yr + " 年（民國 " + (yr - 1911) + " 年）</option>");
    }
    calYearEl.innerHTML = yOpts.join("");

    var today = new Date();
    var initY = Math.max(1960, Math.min(2040, today.getFullYear()));
    calYearEl.value = String(initY);
    calMonthEl.value = String(today.getMonth() + 1);

    startEl.value = formatYMD(today);
    endEl.value = formatYMD(shiftDays(today, 30));

    var q = getUrlParams();
    if (q) {
      if (q.get("s") && parseYMD(q.get("s"))) startEl.value = q.get("s");
      if (q.get("e") && parseYMD(q.get("e"))) endEl.value = q.get("e");
      if (q.get("n")) addDaysEl.value = q.get("n");
      if (q.get("y") && Number(q.get("y")) >= 1960 && Number(q.get("y")) <= 2040) calYearEl.value = q.get("y");
      if (q.get("mo") && Number(q.get("mo")) >= 1 && Number(q.get("mo")) <= 12) calMonthEl.value = q.get("mo");
    }

    function renderCalendar() {
      var y = Number(calYearEl.value);
      var m = Number(calMonthEl.value);
      var applyMk = makeupEl.checked;
      var hols = getTaiwanHolidays(y, applyMk);
      var firstDay = new Date(y, m - 1, 1);
      var startDow = firstDay.getDay();
      var daysInMonth = new Date(y, m, 0).getDate();

      var rStart = mode === "range" ? (lastRange ? lastRange.start : "") : (lastDue ? lastDue.start : "");
      var rEnd = mode === "range" ? (lastRange ? lastRange.end : "") : (lastDue ? lastDue.dueDate : "");

      var html = ["日", "一", "二", "三", "四", "五", "六"]
        .map(function (w) { return '<div class="cal-dow">' + w + "</div>"; })
        .join("");

      for (var pad = 0; pad < startDow; pad++) {
        html += '<div class="cal-cell empty"></div>';
      }

      var monthHolidays = [];
      var monthWorkdays = 0;

      for (var d = 1; d <= daysInMonth; d++) {
        var cur = new Date(y, m - 1, d);
        var key = formatYMD(cur);
        var dow = cur.getDay();
        var holName = hols[key] || "";
        var isWknd = dow === 0 || dow === 6;
        if (holName) monthHolidays.push({ date: key, name: holName, dow: ["日", "一", "二", "三", "四", "五", "六"][dow] });
        if (!isWknd && !holName) monthWorkdays++;

        var cls = "cal-cell num";
        if (holName) cls += " is-holiday";
        else if (isWknd) cls += " is-weekend";
        if (rStart && rEnd && key >= rStart && key <= rEnd) cls += " in-range";
        if (key === rStart || key === rEnd) cls += " is-edge";

        var shortTag = "";
        if (holName) {
          if (holName.indexOf("元旦") !== -1) shortTag = "元旦";
          else if (holName.indexOf("清明") !== -1 && holName.indexOf("補假") === -1) shortTag = "清明節";
          else if (holName.indexOf("光復") !== -1) shortTag = "光復節";
          else if (holName.indexOf("教師") !== -1) shortTag = "教師節";
          else if (holName.indexOf("行憲") !== -1) shortTag = "行憲日";
          else if (holName.indexOf("和平紀念") !== -1) shortTag = "228";
          else if (holName.indexOf("補假") !== -1) shortTag = "補假";
          else shortTag = holName.replace(/（.*?）/g, "").slice(0, 4);
        }
        html +=
          '<button type="button" class="' + cls + '" data-cal-pick="' + key + '" title="' + escapeHtml(key + (holName ? " " + holName : "")) + '">' +
            '<span class="cal-day-num">' + d + "</span>" +
            (shortTag ? '<span class="cal-hol-tag">' + escapeHtml(shortTag) + "</span>" : "") +
          "</button>";
      }

      calGridEl.innerHTML = html;
      document.getElementById("wd-cal-summary").textContent =
        y + " 年（民國 " + (y - 1911) + " 年）" + m + " 月：共 " + daysInMonth + " 天・上班日 " + monthWorkdays + " 天・法定假日 " + monthHolidays.length + " 天";

      if (monthHolidays.length) {
        calHolListEl.innerHTML = monthHolidays
          .map(function (h) {
            return '<li><strong class="num">' + h.date + "（週" + h.dow + "）</strong>：" + escapeHtml(h.name) + "</li>";
          })
          .join("");
      } else {
        calHolListEl.innerHTML = '<li style="color:var(--text-muted);">本月無國定假日。</li>';
      }

      renderYearOverview(y, applyMk);
    }

    var ovTitleEl = document.getElementById("wd-year-ov-title");
    var ovStatsEl = document.getElementById("wd-year-ov-stats");
    var ovLwEl = document.getElementById("wd-year-longweekends");
    var ovTbodyEl = document.getElementById("wd-year-hol-tbody");

    function renderYearOverview(y, applyMk) {
      if (!ovTitleEl || !ovLwEl || !ovTbodyEl) return;
      var ov = getYearHolidayOverview(y, applyMk);
      ovTitleEl.textContent = ov.year + " 年（民國 " + ov.rocYear + " 年）全年連假 ＆ 國定假日總覽";
      if (ovStatsEl) {
        ovStatsEl.textContent =
          "全年上班工作天 " + ov.totalWorkdays + " 天・國定假日與補假共 " + ov.holidaysList.length + " 日・3 天以上連假共 " + ov.longWeekends.length + " 個";
      }

      if (ov.longWeekends.length) {
        ovLwEl.innerHTML = ov.longWeekends
          .map(function (lw) {
            return (
              '<div class="lw-card">' +
                '<div class="lw-card-top">' +
                  "<strong>" + escapeHtml(lw.title) + "</strong>" +
                  '<span class="lw-badge num">連休 ' + lw.days + " 天</span>" +
                "</div>" +
                '<div class="lw-dates num">' + lw.start + " ～ " + lw.end + "</div>" +
                '<div class="lw-actions">' +
                  '<button type="button" class="btn btn-sm" data-jump-month="' + lw.startMonth + '">看月曆</button>' +
                  '<a class="btn btn-sm" href="/ticket-date?d=' + lw.start + "&ret=" + lw.end + '">算搶票日 →</a>' +
                "</div>" +
              "</div>"
            );
          })
          .join("");
      } else {
        ovLwEl.innerHTML = '<div style="font-size:0.84rem;color:var(--text-muted);">目前條件下無 3 天以上連續假期（請確認是否已勾選法定補假規則）。</div>';
      }

      ovTbodyEl.innerHTML = ov.holidaysList
        .map(function (h) {
          return (
            '<tr class="hol-jump-row" data-jump-month="' + h.month + '" title="點擊切換上方月曆至 ' + h.month + ' 月">' +
              '<td class="num"><strong>' + h.date + "</strong></td>" +
              "<td>週" + h.weekday + "</td>" +
              "<td>" + escapeHtml(h.name) + "</td>" +
              '<td class="text-right"><span style="font-size:0.78rem;color:var(--brand-text);font-weight:700;">切至 ' + h.month + " 月 →</span></td>" +
            "</tr>"
          );
        })
        .join("");
    }

    var ovWrap = document.getElementById("wd-year-overview");
    if (ovWrap) {
      ovWrap.addEventListener("click", function (e) {
        var jumper = e.target.closest ? e.target.closest("[data-jump-month]") : null;
        if (!jumper) return;
        if (e.target.closest && e.target.closest("a")) return;
        var mo = jumper.getAttribute("data-jump-month");
        if (mo) {
          calMonthEl.value = mo;
          renderCalendar();
          var calTop = document.getElementById("wd-cal-grid");
          if (calTop && calTop.scrollIntoView) calTop.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }

    var icsBtn = document.getElementById("wd-ics-btn");
    if (icsBtn) {
      icsBtn.addEventListener("click", function () {
        var y = Number(calYearEl.value);
        var icsText = buildYearHolidaysIcs(y, makeupEl.checked);
        try {
          var blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "risuanji-tw-holidays-" + y + ".ics";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("已下載 " + y + " 年台灣國定假日 .ics 行事曆檔，可直接匯入 Google／iPhone 日曆！");
        } catch (err) {
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("下載失敗，請改用現代瀏覽器開啟");
        }
      });
    }

    function update() {
      var applyMk = makeupEl.checked;
      document.getElementById("wd-end-wrap").style.display = mode === "range" ? "" : "none";
      document.getElementById("wd-add-wrap").style.display = mode === "add" ? "" : "none";

      if (mode === "range") {
        var r = calcWorkdaysRange(startEl.value, endEl.value, applyMk);
        lastRange = r;
        if (r) {
          document.getElementById("wd-out-main-label").textContent = "區間內實際工作天數";
          document.getElementById("wd-out-main").textContent = fmtNum(r.workdays) + " 個工作天";
          document.getElementById("wd-out-sub1").textContent = "總日曆天：" + fmtNum(r.totalDays) + " 天";
          document.getElementById("wd-out-sub2").textContent = "週末 " + r.weekends + " 天・平日國定假日 " + r.holidaysCount + " 天";
        }
      } else {
        var res = addWorkdays(startEl.value, addDaysEl.value, applyMk);
        lastDue = res;
        if (res) {
          document.getElementById("wd-out-main-label").textContent = "推算專案到期日（含扣除假日）";
          document.getElementById("wd-out-main").textContent = res.dueDate + "（週" + res.dueWeekday + "）";
          document.getElementById("wd-out-sub1").textContent = "起始日：" + res.start;
          document.getElementById("wd-out-sub2").textContent = "往後加計 " + res.workdaysAdded + " 個工作天";
        }
      }
      renderCalendar();
    }

    modeBtns.forEach(function (b) {
      b.addEventListener("click", function () {
        mode = b.getAttribute("data-wd-mode");
        modeBtns.forEach(function (x) { x.classList.toggle("active", x === b); });
        update();
      });
    });

    document.getElementById("wd-cal-prev").addEventListener("click", function () {
      var y = Number(calYearEl.value), m = Number(calMonthEl.value) - 1;
      if (m < 1) { m = 12; y = Math.max(1960, y - 1); }
      calYearEl.value = String(y); calMonthEl.value = String(m);
      renderCalendar();
    });
    document.getElementById("wd-cal-next").addEventListener("click", function () {
      var y = Number(calYearEl.value), m = Number(calMonthEl.value) + 1;
      if (m > 12) { m = 1; y = Math.min(2040, y + 1); }
      calYearEl.value = String(y); calMonthEl.value = String(m);
      renderCalendar();
    });
    document.getElementById("wd-cal-today").addEventListener("click", function () {
      var n = new Date();
      calYearEl.value = String(Math.max(1960, Math.min(2040, n.getFullYear())));
      calMonthEl.value = String(n.getMonth() + 1);
      renderCalendar();
    });

    // Clicking a date in the calendar sets start/end intuitively
    var pickToggle = false;
    calGridEl.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-cal-pick]") : null;
      if (!btn) return;
      var picked = btn.getAttribute("data-cal-pick");
      if (mode === "add") {
        startEl.value = picked;
        if (window.RisuanjiUI) window.RisuanjiUI.showToast("已將起始日設為 " + picked);
      } else {
        if (!pickToggle) {
          startEl.value = picked;
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("已設開始日 " + picked + "，再點一天可設結束日");
        } else {
          endEl.value = picked;
          if (window.RisuanjiUI) window.RisuanjiUI.showToast("已設結束日 " + picked);
        }
        pickToggle = !pickToggle;
      }
      update();
    });

    [startEl, endEl, addDaysEl, makeupEl].forEach(function (el) { el.addEventListener("input", update); el.addEventListener("change", update); });
    [calYearEl, calMonthEl].forEach(function (el) { el.addEventListener("change", renderCalendar); });

    document.getElementById("wd-copy-btn").addEventListener("click", function () {
      if (mode === "range" && lastRange) {
        copyWithToast("【台灣工作天數試算】\n起訖區間：" + lastRange.start + " ～ " + lastRange.end + "\n實際工作天數：" + lastRange.workdays + " 天（總日曆天 " + lastRange.totalDays + " 天、週末 " + lastRange.weekends + " 天、平日國定假日 " + lastRange.holidaysCount + " 天）", "已複製工作天數結果");
      } else if (lastDue) {
        copyWithToast("【台灣專案到期日推算】\n起始日：" + lastDue.start + "\n加計工作天：" + lastDue.workdaysAdded + " 個工作天\n到期日：" + lastDue.dueDate + "（週" + lastDue.dueWeekday + "）", "已複製到期日結果");
      }
    });
    document.getElementById("wd-card-btn").addEventListener("click", function () {
      if (!window.RisuanjiUI) return;
      if (mode === "range" && lastRange) {
        window.RisuanjiUI.downloadResultCard({
          title: "台灣工作天數試算結果",
          subtitle: lastRange.start + " ～ " + lastRange.end + "（依 2025 現行法定國定假日）",
          highlightLabel: "實際上班工作天數",
          highlightValue: lastRange.workdays + " 個工作天",
          rows: [
            { label: "總日曆天數", value: lastRange.totalDays + " 天" },
            { label: "週末例假日", value: lastRange.weekends + " 天" },
            { label: "平日國定假日（含補假）", value: lastRange.holidaysCount + " 天" }
          ],
          filename: "risuanji-workdays.png"
        });
      } else if (lastDue) {
        window.RisuanjiUI.downloadResultCard({
          title: "台灣專案到期日推算",
          subtitle: "依台灣現行法定國定假日扣除例假日",
          highlightLabel: "推算到期日期",
          highlightValue: lastDue.dueDate + "（週" + lastDue.dueWeekday + "）",
          rows: [
            { label: "起始日期", value: lastDue.start },
            { label: "加計工作天數", value: lastDue.workdaysAdded + " 個工作天" }
          ],
          filename: "risuanji-due-date.png"
        });
      }
    });
    document.getElementById("wd-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ s: startEl.value, e: endEl.value, n: addDaysEl.value, y: calYearEl.value, mo: calMonthEl.value }), "已複製工作天數與月曆連結");
    });
    document.getElementById("wd-reset-btn").addEventListener("click", function () {
      var n = new Date();
      startEl.value = formatYMD(n);
      endEl.value = formatYMD(shiftDays(n, 30));
      addDaysEl.value = "15";
      makeupEl.checked = true;
      calYearEl.value = String(Math.max(1960, Math.min(2040, n.getFullYear())));
      calMonthEl.value = String(n.getMonth() + 1);
      update();
    });
    update();
  }

  // 7. Taiwan Weight & Market Price Page
  function initTwWeightPage() {
    var valEl = document.getElementById("tw-w-val");
    if (!valEl) return;
    var unitEl = document.getElementById("tw-w-unit");
    var priceEl = document.getElementById("tw-w-price");
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("v")) valEl.value = q.get("v");
      if (q.get("u")) unitEl.value = q.get("u");
      if (q.get("p")) priceEl.value = q.get("p");
    }

    function update() {
      var res = calcTwWeight(valEl.value, unitEl.value, priceEl.value);
      lastRes = res;
      document.getElementById("tw-out-jin").textContent = fmtDec(res.jin, 3) + " 台斤";
      document.getElementById("tw-out-liang").textContent = fmtDec(res.liang, 2) + " 台兩";
      document.getElementById("tw-out-g").textContent = fmtDec(res.grams, 1) + " 公克";
      document.getElementById("tw-out-kg").textContent = fmtDec(res.kg, 3) + " 公斤";
      document.getElementById("tw-out-qian").textContent = fmtDec(res.qian, 2) + " 錢";
      document.getElementById("tw-out-cost").textContent = res.pricePerJin > 0 ? "NT$ " + fmtNum(Math.round(res.totalCost)) : "—";
      document.getElementById("tw-out-p100").textContent = "每 100g 約 " + fmtDec(res.pricePer100g, 1) + " 元｜每公斤約 " + fmtDec(res.pricePerKg, 0) + " 元｜每台兩約 " + fmtDec(res.pricePerLiang, 1) + " 元";
    }

    document.querySelectorAll("[data-tww-preset]").forEach(function (c) {
      c.addEventListener("click", function () {
        var parts = c.getAttribute("data-tww-preset").split(",");
        valEl.value = parts[0]; unitEl.value = parts[1];
        update();
      });
    });
    [valEl, unitEl, priceEl].forEach(function (el) { el.addEventListener("input", update); el.addEventListener("change", update); });

    document.getElementById("tw-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【台灣台斤／台兩重量與單價換算】\n" + fmtDec(lastRes.jin, 3) + " 台斤 ＝ " + fmtDec(lastRes.liang, 2) + " 台兩 ＝ " + fmtDec(lastRes.grams, 1) + " 公克 ＝ " + fmtDec(lastRes.kg, 3) + " 公斤（" + fmtDec(lastRes.qian, 2) + " 錢）" +
        (lastRes.pricePerJin > 0 ? "\n每台斤 " + lastRes.pricePerJin + " 元 → 本次應付約 NT$ " + fmtNum(Math.round(lastRes.totalCost)) + "（每 100g " + fmtDec(lastRes.pricePer100g, 1) + " 元）" : ""),
        "已複製台斤重量與單價換算結果"
      );
    });
    document.getElementById("tw-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "台斤／台兩 ⇄ 公克公斤換算",
        subtitle: "依經濟部標檢局法定基準 1 台斤 ＝ 600 公克 ＝ 16 台兩",
        highlightLabel: "換算重量與應付金額",
        highlightValue: fmtDec(lastRes.jin, 2) + " 台斤（" + fmtDec(lastRes.grams, 0) + "g）" + (lastRes.pricePerJin > 0 ? "・約 $" + fmtNum(Math.round(lastRes.totalCost)) : ""),
        rows: [
          { label: "台斤／台兩／錢", value: fmtDec(lastRes.jin, 3) + " 斤 / " + fmtDec(lastRes.liang, 2) + " 兩 / " + fmtDec(lastRes.qian, 1) + " 錢" },
          { label: "公克／公斤", value: fmtDec(lastRes.grams, 1) + " g / " + fmtDec(lastRes.kg, 3) + " kg" },
          { label: "每 100 公克單價", value: lastRes.pricePerJin > 0 ? "NT$ " + fmtDec(lastRes.pricePer100g, 1) : "未填寫單價" }
        ],
        filename: "risuanji-tw-weight.png"
      });
    });
    document.getElementById("tw-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ v: valEl.value, u: unitEl.value, p: priceEl.value }), "已複製台斤換算連結");
    });
    document.getElementById("tw-reset-btn").addEventListener("click", function () {
      valEl.value = "1"; unitEl.value = "jin"; priceEl.value = "180";
      update();
    });
    update();
  }

  // 8. BMI / BMR / TDEE Page
  function initBmiTdeePage() {
    var hEl = document.getElementById("bmi-height");
    if (!hEl) return;
    var wEl = document.getElementById("bmi-weight");
    var ageEl = document.getElementById("bmi-age");
    var palEl = document.getElementById("bmi-pal");
    var sexBtns = document.querySelectorAll("[data-bmi-sex]");
    var sex = "male";
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("s") === "female" || q.get("s") === "male") {
        sex = q.get("s");
        sexBtns.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-bmi-sex") === sex); });
      }
      if (q.get("h")) hEl.value = q.get("h");
      if (q.get("w")) wEl.value = q.get("w");
      if (q.get("a")) ageEl.value = q.get("a");
      if (q.get("p")) palEl.value = q.get("p");
    }

    function update() {
      var res = calcBmiTdee(sex, ageEl.value, hEl.value, wEl.value, palEl.value);
      lastRes = res;

      document.getElementById("bmi-out-val").textContent = fmtDec(res.bmi, 1);
      var catEl = document.getElementById("bmi-out-cat");
      catEl.textContent = res.category;
      catEl.className = "status-badge " + res.catTone;
      document.getElementById("bmi-out-ideal").textContent = "健康體重範圍：" + fmtDec(res.idealMinKg, 1) + " – " + fmtDec(res.idealMaxKg, 1) + " kg";
      document.getElementById("bmi-out-bmr").textContent = fmtNum(res.bmr) + " kcal";
      document.getElementById("bmi-out-tdee").textContent = fmtNum(res.tdee) + " kcal";
      document.getElementById("bmi-out-cut").textContent = fmtNum(res.cutKcal) + " kcal／日";
      document.getElementById("bmi-out-keep").textContent = fmtNum(res.tdee) + " kcal／日";
      document.getElementById("bmi-out-bulk").textContent = fmtNum(res.bulkKcal) + " kcal／日";
      document.getElementById("bmi-out-water").textContent = fmtNum(res.waterMinMl) + " – " + fmtNum(res.waterMaxMl) + " mL／日";

      // Gauge pointer (map BMI 15..38 -> 0%..100%)
      var pos = Math.max(2, Math.min(98, ((res.bmi - 15) / (38 - 15)) * 100));
      document.getElementById("bmi-gauge-pin").style.left = pos + "%";
    }

    sexBtns.forEach(function (b) { b.addEventListener("click", function () { sex = b.getAttribute("data-bmi-sex"); sexBtns.forEach(function (x) { x.classList.toggle("active", x === b); }); update(); }); });
    [hEl, wEl, ageEl, palEl].forEach(function (el) { el.addEventListener("input", update); el.addEventListener("change", update); });

    document.getElementById("bmi-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【BMI・BMR・TDEE 試算結果】\nBMI：" + fmtDec(lastRes.bmi, 1) + "（衛福部標準：" + lastRes.category + "，健康範圍 " + fmtDec(lastRes.idealMinKg, 1) + "–" + fmtDec(lastRes.idealMaxKg, 1) + " kg）\n基礎代謝率 BMR（Mifflin-St Jeor）：" + fmtNum(lastRes.bmr) + " kcal／日\n每日總消耗 TDEE：" + fmtNum(lastRes.tdee) + " kcal／日\n減脂建議：" + fmtNum(lastRes.cutKcal) + " kcal｜增肌建議：" + fmtNum(lastRes.bulkKcal) + " kcal｜飲水建議：" + fmtNum(lastRes.waterMinMl) + "–" + fmtNum(lastRes.waterMaxMl) + " mL",
        "已複製 BMI 與 TDEE 試算結果"
      );
    });
    document.getElementById("bmi-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "BMI・BMR ＆ TDEE 熱量試算",
        subtitle: "衛福部國健署標準 ＋ Mifflin-St Jeor (1990) 公式",
        highlightLabel: "BMI 體位與每日總消耗（TDEE）",
        highlightValue: "BMI " + fmtDec(lastRes.bmi, 1) + "（" + lastRes.category + "）｜" + fmtNum(lastRes.tdee) + " kcal",
        rows: [
          { label: "基礎代謝率（BMR）", value: fmtNum(lastRes.bmr) + " kcal／日" },
          { label: "溫和減脂參考熱量", value: fmtNum(lastRes.cutKcal) + " kcal／日" },
          { label: "增肌參考熱量", value: fmtNum(lastRes.bulkKcal) + " kcal／日" },
          { label: "每日建議飲水量", value: fmtNum(lastRes.waterMinMl) + " – " + fmtNum(lastRes.waterMaxMl) + " mL" }
        ],
        filename: "risuanji-bmi-tdee.png"
      });
    });
    document.getElementById("bmi-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ s: sex, h: hEl.value, w: wEl.value, a: ageEl.value, p: palEl.value }), "已複製 BMI/TDEE 試算連結");
    });
    document.getElementById("bmi-reset-btn").addEventListener("click", function () {
      sex = "male";
      sexBtns.forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-bmi-sex") === "male"); });
      hEl.value = "172"; wEl.value = "68"; ageEl.value = "28"; palEl.value = "1.375";
      update();
    });
    update();
  }

  // 9. DCA Compound Snowball Page
  function initDcaPage() {
    var monthlyEl = document.getElementById("dca-monthly");
    if (!monthlyEl) return;
    var initEl = document.getElementById("dca-init");
    var rateEl = document.getElementById("dca-rate");
    var yearsEl = document.getElementById("dca-years");
    var lastRes = null;

    var q = getUrlParams();
    if (q) {
      if (q.get("i")) initEl.value = q.get("i");
      if (q.get("m")) monthlyEl.value = q.get("m");
      if (q.get("r")) rateEl.value = q.get("r");
      if (q.get("y")) yearsEl.value = q.get("y");
    }

    function update() {
      var res = calcDcaCompound(initEl.value, monthlyEl.value, rateEl.value, yearsEl.value, "begin");
      lastRes = res;

      document.getElementById("dca-out-total").textContent = "NT$ " + fmtNum(res.finalTotal);
      document.getElementById("dca-out-principal").textContent = "NT$ " + fmtNum(res.finalPrincipal);
      document.getElementById("dca-out-gain").textContent = "+NT$ " + fmtNum(res.finalGain);
      document.getElementById("dca-out-ratio").textContent = "複利收益佔總資產 " + fmtDec(res.gainRatioPct, 1) + "%";
      document.getElementById("dca-out-rule72").textContent =
        res.rule72Years ? "72 法則估算：年化 " + res.annualPct + "% 約每 " + fmtDec(res.rule72Years, 1) + " 年資產翻倍一次" : "報酬率為 0% 時僅累積本金";

      // Sample up to 8 milestone years for clean CSS stacked bar chart
      var step = Math.max(1, Math.ceil(res.yearly.length / 8));
      var picks = [];
      for (var i = step - 1; i < res.yearly.length; i += step) picks.push(res.yearly[i]);
      if (picks[picks.length - 1] !== res.yearly[res.yearly.length - 1]) picks.push(res.yearly[res.yearly.length - 1]);

      var maxT = Math.max(res.finalTotal, 1);
      document.getElementById("dca-chart").innerHTML = picks
        .map(function (pt) {
          var pW = Math.round((pt.principal / maxT) * 100);
          var gW = Math.max(0, Math.round((pt.gain / maxT) * 100));
          return (
            '<div class="wf-row">' +
              '<div class="wf-label num">第 ' + pt.year + " 年<small>本金 $" + fmtNum(pt.principal) + "</small></div>" +
              '<div class="wf-track dca-stack-track">' +
                '<div class="dca-bar-principal" style="width:' + pW + '%"></div>' +
                '<div class="dca-bar-gain" style="width:' + gW + '%"></div>' +
              "</div>" +
              '<div class="wf-cost num">$' + fmtNum(pt.total) + "</div>" +
            "</div>"
          );
        })
        .join("");

      document.getElementById("dca-tbody").innerHTML = picks
        .map(function (pt) {
          return (
            "<tr>" +
              '<td class="num">第 ' + pt.year + " 年</td>" +
              '<td class="text-right num">NT$ ' + fmtNum(pt.principal) + "</td>" +
              '<td class="text-right num" style="color:var(--success);">+NT$ ' + fmtNum(pt.gain) + "</td>" +
              '<td class="text-right num"><strong>NT$ ' + fmtNum(pt.total) + "</strong></td>" +
            "</tr>"
          );
        })
        .join("");
    }

    document.querySelectorAll("[data-dca-preset]").forEach(function (c) {
      c.addEventListener("click", function () {
        var parts = c.getAttribute("data-dca-preset").split(",");
        monthlyEl.value = parts[0]; rateEl.value = parts[1]; yearsEl.value = parts[2];
        update();
      });
    });
    [initEl, monthlyEl, rateEl, yearsEl].forEach(function (el) { el.addEventListener("input", update); });

    document.getElementById("dca-copy-btn").addEventListener("click", function () {
      if (!lastRes) return;
      copyWithToast(
        "【定期定額複利試算結果】\n初始投入：NT$ " + fmtNum(lastRes.initial) + "｜每月投入：NT$ " + fmtNum(lastRes.monthly) + "\n年化報酬率：" + lastRes.annualPct + "%｜期間：" + lastRes.years + " 年\n累計投入本金：NT$ " + fmtNum(lastRes.finalPrincipal) + "\n累計複利收益：+NT$ " + fmtNum(lastRes.finalGain) + "（佔 " + fmtDec(lastRes.gainRatioPct, 1) + "%）\n期滿預估總資產：NT$ " + fmtNum(lastRes.finalTotal),
        "已複製定期定額複利試算結果"
      );
    });
    document.getElementById("dca-card-btn").addEventListener("click", function () {
      if (!lastRes || !window.RisuanjiUI) return;
      window.RisuanjiUI.downloadResultCard({
        title: "定期定額複利滾雪球試算",
        subtitle: "每月投入 NT$ " + fmtNum(lastRes.monthly) + "｜年化 " + lastRes.annualPct + "%｜" + lastRes.years + " 年",
        highlightLabel: "期滿預估總資產",
        highlightValue: "NT$ " + fmtNum(lastRes.finalTotal),
        rows: [
          { label: "初始單筆投入", value: "NT$ " + fmtNum(lastRes.initial) },
          { label: "累計投入總本金", value: "NT$ " + fmtNum(lastRes.finalPrincipal) },
          { label: "累計複利總收益", value: "+NT$ " + fmtNum(lastRes.finalGain) + "（" + fmtDec(lastRes.gainRatioPct, 1) + "%）" }
        ],
        filename: "risuanji-dca-compound.png"
      });
    });
    document.getElementById("dca-share-btn").addEventListener("click", function () {
      copyWithToast(buildShareUrl({ i: initEl.value, m: monthlyEl.value, r: rateEl.value, y: yearsEl.value }), "已複製定期定額試算連結");
    });
    document.getElementById("dca-reset-btn").addEventListener("click", function () {
      initEl.value = "100000"; monthlyEl.value = "10000"; rateEl.value = "7"; yearsEl.value = "20";
      update();
    });
    update();
  }

  document.addEventListener("DOMContentLoaded", function () {
    initPingPage();
    initAcPage();
    initWaterPage();
    initEtcPage();
    initRocYearPage();
    initWorkdaysPage();
    initTwWeightPage();
    initBmiTdeePage();
    initDcaPage();
  });
})(typeof window !== "undefined" ? window : globalThis);
