// eSolat Tetapan, step 3: save the choice from the second list.
var kind = l('set_kind');
var sel = l('ld_selected');
if (sel.slice(-TICK.length) === TICK) sel = sel.slice(0, -TICK.length);
putLocal('set_more', '0');

if (kind === 'state') {
  // Then the zones of that state, in the same dialog step (set_more).
  var zones = zoneItems(sel);
  if (zones.length) {
    sub('zone', 'Pilih zon: ' + sel, zones);
    putLocal('set_more', '1');
  } else {
    finish('', false);
  }
} else if (kind === 'zone') {
  var code = sel.split(' - ')[0].trim();
  if (ZONES[code] && code !== g('EsZone')) {
    setGlobal('EsZone', code);
    setGlobal('EsZoneName', ZONES[code]);
    setGlobal('EsLastAlert', '');
    finish('Zon solat: ' + code + ' - ' + ZONES[code], true);   // the main task loads its data
  } else {
    finish('', false);
  }
} else if (kind === 'azan') {
  var on = sel === AZAN_ON;
  if (on !== azanOn()) {
    setGlobal('EsAzan', on ? 'on' : 'off');
    finish(on ? 'Azan dihidupkan' : 'Azan dimatikan: notifikasi sahaja', false);
  } else {
    finish('', false);
  }
} else if (kind === 'sound') {
  // Then the choices for what was picked, in the same dialog step (set_more).
  putLocal('set_more', '1');
  if (sel.indexOf(SOUND_FAJR) === 0) sub('file_fajr', 'Bunyi azan Subuh', soundItems(true));
  else if (sel.indexOf(SOUND_AZAN) === 0) sub('file_azan', 'Bunyi azan (Zohor hingga Isyak)', soundItems(false));
  else if (sel.indexOf(SOUND_VOL) === 0) {
    var cv = azanVol();
    sub('vol', 'Kelantangan azan', AZAN_VOLS.map(function (v) { return v[1] + (v[0] === cv ? TICK : ''); }));
  } else {
    putLocal('set_more', '0');
    finish('', false);
  }
} else if (kind === 'file_azan' || kind === 'file_fajr') {
  var fajr = kind === 'file_fajr', key = fajr ? 'EsBunyiSubuh' : 'EsBunyiAzan';
  var pick = azanChoices(fajr).filter(function (c) { return c[0] === sel; })[0];
  if (pick) {
    setGlobal(key, pick[1]);
    finish('Bunyi azan' + (fajr ? ' Subuh' : '') + ': ' + sel, false);
    putLocal('set_kind', 'sound_dl');              // the task downloads it if it isn't here yet
    putLocal('dl_file', pick[1]);
    putLocal('dl_name', sel);
    putLocal('dl_key', soundOkKey(fajr));
    putLocal('dl_need', soundHere(fajr) ? '0' : '1');
  } else {
    finish('', false);
  }
} else if (kind === 'vol') {
  var lv = AZAN_VOLS.filter(function (v) { return v[1] === sel; })[0];
  if (lv) {
    setGlobal('EsAzanVol', lv[0]);
    finish('Kelantangan azan: ' + lv[1], false);
  } else {
    finish('', false);
  }
} else if (kind === 'dhuha' || kind === 'jumaat') {
  var gname = kind === 'dhuha' ? 'EsDhuha' : 'EsJumaat';
  if ((sel === ON || sel === OFF) && (sel === ON) !== settingOn(gname)) {
    setGlobal(gname, sel === ON ? 'on' : 'off');
    finish((kind === 'dhuha' ? 'Notifikasi Dhuha ' : 'Peringatan Jumaat ') + (sel === ON ? 'dihidupkan' : 'dimatikan'),
      kind === 'dhuha');                           // Dhuha changes when the main task wakes
  } else {
    finish('', false);
  }
} else if (kind === 'puasa') {
  var pmode = PUASA_MODES.filter(function (m) { return m[1] === sel; })[0];
  if (pmode && pmode[0] !== puasaMode()) {
    setGlobal('EsPuasa', pmode[0]);
    finish('Puasa sunat: ' + pmode[1], true);   // the timetable tag may change
  } else {
    finish('', false);
  }
} else if (kind === 'remind') {
  var n = parseInt(sel, 10);
  setGlobal('EsPeringatan', n > 0 ? String(n) : 'off');
  finish('Peringatan: ' + remindLabel(remindMinutes()), true);
} else if (kind === 'wifi') {
  var list = quietList();
  if (sel.indexOf(ADD) === 0) {
    list.push(sel.slice(ADD.length));
    finish('Azan tidak dimainkan apabila WiFi ' + sel.slice(ADD.length) + ' berdekatan', false);
  } else if (sel.indexOf(REMOVE) === 0) {
    var name = sel.slice(REMOVE.length);
    list = list.filter(function (s) { return s !== name; });
    finish('Dibuang dari senarai: ' + name, false);
  } else if (sel === REMOVE_ALL) {
    list = [];
    finish('Senarai WiFi senyap dikosongkan', false);
  } else {
    finish('', false);
  }
  setGlobal('EsSenyapWifi', list.join(','));
} else {
  finish('', false);
}
