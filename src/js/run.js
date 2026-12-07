// ---------------------------------------------------------------------------
// eSolat - step 2 of the main task, after any download.
//  1. Saves a freshly downloaded file if it is valid.
//  2. Finds today's times by DATE (not by day number, so leap years work).
//  3. Raises the azan alert if a prayer time has just started.
//  4. Works out the next prayer and arms the "Waktu Solat" profile.
//  5. Refreshes the timetable notification and Quick Settings tile.
// ---------------------------------------------------------------------------

var PRAYERS = [
  ['fajr', 'Subuh'],
  ['syuruk', 'Syuruk'],
  ['dhuhr', 'Zohor'],
  ['asr', 'Asar'],
  ['maghrib', 'Maghrib'],
  ['isha', 'Isyak']
];
var ALERT_WINDOW_MIN = 2;   // still alert if Tasker runs us up to 2 min late
var RETRY_MIN = 30;         // retry after this long when there is no data

function showError(now, msg) {
  setGlobal('EsTitle', 'eSolat: tiada data');
  setGlobal('EsText', msg);
  setGlobal('EsJadualHtml', msg + '<br>' + BLANK + '<br>Tekan Muat Semula untuk cuba lagi.');
  setGlobal('EsNextName', 'eSolat');
  setGlobal('EsNextDisplay', 'Tiada data');
  // Re-run the main task later via the "Waktu Solat" time profile.
  var retry = new Date(now.getTime() + RETRY_MIN * 60000);
  setGlobal('EsNextTime', pad2(retry.getHours()) + '.' + pad2(retry.getMinutes()));
  performTask('eSolat Jadual', 50);
}

function quietWifi() {
  var list = g('EsSenyapWifi').split(',');
  var wifi = g('WIFII');
  if (wifi.indexOf('CONNECTION') < 0) return false;   // not connected
  for (var i = 0; i < list.length; i++) {
    var ssid = list[i].trim();
    if (ssid && wifi.indexOf(ssid) >= 0) return true;
  }
  return false;
}

function azanAllowed() {
  if (g('EsAzan').toLowerCase() === 'off') return false;
  var silent = g('SILENT');
  if (silent && silent !== 'off') return false;        // phone on vibrate/silent
  if (quietWifi()) return false;
  return true;
}

// ---- Timetable columns ----------------------------------------------------
// The notification font is not monospaced, and the phone (HyperOS) squeezes
// every run of space characters (even &nbsp;, figure and ideographic spaces)
// to one, and drops lines that hold only spaces. What survives:
//   - BRAILLE PATTERN BLANK (U+2800): looks empty, but is not a space
//   - a single ordinary space between two non-space characters
// So padding is a mix of blanks and single spaces, e.g. " ⠀ ⠀".
// Widths are pixels measured from screenshots of the user's phone (checked
// 2026-12-07: columns land within 3 px); only the ratios matter.
// The expanded notification fits about 700 px per line (a row with "05:54"
// style times did not fit), and shows at most 8 lines, so a row that wraps
// pushes the last line (Kiblat) off.
var BLANK = '⠀';
var W_BLANK = 24, W_SPACE = 9;
var W_DIGIT = 21, W_ONE = 16.5, W_COLON = 6.5;
var NAME_W = { Subuh: 102, Syuruk: 107, Zohor: 97, Asar: 72, Maghrib: 132, Isyak: 77 };
var COL_GAP = 40;
// Syuruk is left out of the table (it isn't a prayer, and the row is too
// narrow for six evenly spaced columns); it can still be the "Upcoming" one.
var TABLE = [['fajr', 'Subuh'], ['dhuhr', 'Zohor'], ['asr', 'Asar'],
  ['maghrib', 'Maghrib'], ['isha', 'Isyak']];

function timeWidth(s) {
  var w = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    w += c === ':' ? W_COLON : (c === '1' ? W_ONE : W_DIGIT);
  }
  return w;
}
// Every padding we can make: k blanks and s single spaces, never two spaces
// side by side (s <= k + 1), at least one character.
var PADS = (function () {
  var list = [];
  for (var k = 0; k <= 5; k++) {
    for (var s = 0; s <= k + 1; s++) {
      if (k + s === 0) continue;
      var t = '', s2 = s;
      if (s2 > k) { t += ' '; s2--; }                 // s == k + 1: start with a space
      for (var i = 0; i < k; i++) t += BLANK + (i < s2 ? ' ' : '');
      list.push({ text: t, width: k * W_BLANK + s * W_SPACE });
    }
  }
  return list;
})();

// Pick the padding for every column at once (a small search over both rows):
// each column must start within MAX_SKEW px in both rows, the whole row must
// fit in MAX_ROW px, and gaps should be close to COL_GAP.
var MAX_SKEW = 5;
var MAX_ROW = 680;
function timetableRows(day) {
  var cols = [];
  for (var i = 0; i < TABLE.length; i++) {
    var time = fmtShort(day[TABLE[i][0]]);           // "5:54": a leading zero makes the row wrap
    cols.push({ name: TABLE[i][1], time: time, wName: NAME_W[TABLE[i][1]], wTime: timeWidth(time) });
  }
  // state: pen positions after column i in each row, cost so far, text so far
  var states = [{ xt: cols[0].wName, xb: cols[0].wTime, cost: 0, top: cols[0].name, bottom: cols[0].time }];
  for (var c = 1; c < cols.length; c++) {
    var next = {};
    for (var n = 0; n < states.length; n++) {
      var st = states[n];
      var edge = Math.max(st.xt, st.xb);
      for (var a = 0; a < PADS.length; a++) {
        var sx = st.xt + PADS[a].width;
        if (sx > edge + COL_GAP + 3 * W_BLANK) continue;
        for (var b = 0; b < PADS.length; b++) {
          var sy = st.xb + PADS[b].width;
          var skew = Math.abs(sx - sy);
          if (skew > MAX_SKEW || Math.min(sx, sy) < edge + W_SPACE) continue;
          var xt = sx + cols[c].wName, xb = sy + cols[c].wTime;
          if (Math.max(xt, xb) > MAX_ROW) continue;
          var cost = st.cost + Math.abs(Math.max(sx, sy) - edge - COL_GAP) + 2 * skew;
          var key = Math.round(xt) + ',' + Math.round(xb);
          if (!next[key] || cost < next[key].cost) {
            next[key] = { xt: xt, xb: xb, cost: cost,
              top: st.top + PADS[a].text + cols[c].name, bottom: st.bottom + PADS[b].text + cols[c].time };
          }
        }
      }
    }
    states = [];
    for (var k in next) states.push(next[k]);
    if (!states.length) break;
  }
  if (states.length) {
    states.sort(function (p, q) { return p.cost - q.cost; });
    return states[0].top + '<br>\n' + states[0].bottom;
  }
  // Should not happen; fall back to plain single spaces.
  var t = [], b2 = [];
  for (var m = 0; m < cols.length; m++) { t.push(cols[m].name); b2.push(cols[m].time); }
  return t.join(' ') + '<br>\n' + b2.join(' ');
}

function main() {
  var now = esNow();
  if (typeof ES_BUILD !== 'undefined') setGlobal('EsVersion', ES_BUILD);
  var zone = g('EsZone');
  if (!zone) return;                                    // the main task handles this

  var year = now.getFullYear();
  var path = dataPath(zone, year);
  var raw = null;
  var days = null;

  // 1. Use the fresh download if it is a valid full year for this zone.
  if (l('need_dl') === '1') {
    raw = readJson(ES_TMP);
    days = indexYear(raw, zone, year);
    if (days) {
      writeFile(path, JSON.stringify(raw), false);
      setGlobal('EsForce', '');
    }
  }
  if (!days) {
    raw = readJson(path);
    days = indexYear(raw, zone, year);
  }
  if (!days) {
    showError(now, 'Data waktu solat ' + year + ' bagi zon ' + zone + ' tidak dapat dimuat turun. Semak sambungan internet.');
    return;
  }

  // 2. Today's entry, looked up by date.
  var today = days[ymd(now)];
  if (!today) {
    showError(now, 'Tiada data waktu solat untuk ' + ymd(now) + ' (zon ' + zone + ').');
    return;
  }

  var isFriday = now.getDay() === 5;

  // 3. Azan alert, at most once per prayer per day.
  var nowMin = now.getHours() * 60 + now.getMinutes();
  for (var i = 0; i < PRAYERS.length; i++) {
    var key = PRAYERS[i][0];
    var pm = minutesOf(today[key]);
    if (key === 'syuruk') continue;                     // sunrise: no alert
    if (nowMin < pm || nowMin > pm + ALERT_WINDOW_MIN) continue;

    var tag = ymd(now) + '|' + key;
    if (g('EsLastAlert') === tag) continue;
    setGlobal('EsLastAlert', tag);

    setGlobal('EsAlertName', PRAYERS[i][1]);
    setGlobal('EsAlertTime', fmt12(today[key]));
    performTask('eSolat Notifikasi Azan', 50);

    // Friday Zohor gets the notification but no azan audio (Jumaat prayer).
    if (!(key === 'dhuhr' && isFriday) && azanAllowed()) {
      performTask('eSolat Main Azan', 50, ES_DIR + '/' + (key === 'fajr' ? 'azanFajr.mp3' : 'azan.mp3'));
    }
  }

  // 4. The next prayer, which may be tomorrow's Subuh.
  var next = null;
  for (var j = 0; j < PRAYERS.length; j++) {
    if (minutesOf(today[PRAYERS[j][0]]) > nowMin) {
      next = { key: PRAYERS[j][0], name: PRAYERS[j][1], time: today[PRAYERS[j][0]], tomorrow: false };
      break;
    }
  }
  if (!next) {
    var tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var tDays = tmr.getFullYear() === year ? days
      : indexYear(readJson(dataPath(zone, tmr.getFullYear())), zone, tmr.getFullYear());
    var tEntry = tDays ? tDays[ymd(tmr)] : null;
    // If next year's file isn't here yet, today's Subuh is close enough: the
    // midnight run downloads the new year and corrects it.
    next = { key: 'fajr', name: 'Subuh', time: tEntry ? tEntry.fajr : today.fajr, tomorrow: true };
  }
  setGlobal('EsNextName', next.name);
  setGlobal('EsNextTime', fmtDot(next.time));
  setGlobal('EsNextDisplay', fmt12(next.time) + (next.tomorrow ? ' (esok)' : ''));

  // 5. Timetable notification, same layout as the old project's waktuSolat:
  //   collapsed: "WAKTU SOLAT" (fixed in build.py) / "Upcoming : <b>Asar - 4:30 PM</b>"
  //   expanded:  "WAKTU SOLAT", a row of names, a row of 12-hour times lined
  //              up under the names, a blank line, then the date, Hijri date,
  //              zone name and Kiblat.
  var hijri = fmtHijri(today.hijri);
  var miladi = fmtMiladi(now);
  var kiblat = decodeEntities(raw.bearing);
  var upcoming = next.name + ' - ' + fmt12(next.time) + (next.tomorrow ? ' (esok)' : '');

  var html = timetableRows(today) + '<br>\n' + BLANK + '<br>\n' +
    miladi + '<br>\n' + hijri + '<br>\n' + ZONES[zone] +
    (kiblat ? '<br>\nKiblat: ' + kiblat : '');

  setGlobal('EsHijri', hijri);
  setGlobal('EsMiladi', miladi);
  setGlobal('EsKiblat', kiblat);
  setGlobal('EsTitle', upcoming);
  setGlobal('EsText', 'Upcoming : <b>' + upcoming + '</b>');
  setGlobal('EsJadualHtml', html);
  performTask('eSolat Jadual', 50);
}

main();
