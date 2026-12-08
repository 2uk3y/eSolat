// eSolat Tetapan, step 1: the main menu, showing the current values.
var wifi = quietList();
var zone = g('EsZone');
var items = [
  MENU_AZAN + (azanOn() ? AZAN_ON : AZAN_OFF),
  MENU_SOUND + soundName(false) + ' / Subuh: ' + soundName(true),
  MENU_REMIND + remindLabel(remindMinutes()),
  MENU_DHUHA + (settingOn('EsDhuha') ? ON : OFF),
  MENU_PUASA + puasaLabel(puasaMode()),
  MENU_JUMAAT + (settingOn('EsJumaat') ? ON : OFF),
  MENU_WIFI + (wifi.length ? wifi.join(', ') : 'tiada')
];
if (zone && ZONES[zone]) items.push(MENU_ZONE + zone + ' - ' + ZONES[zone]);
items.push(MENU_REFRESH + ' data waktu solat');
var ver = (typeof ES_BUILD !== 'undefined') ? ES_BUILD : '';   // the installed build
items.push(MENU_UPDATE + ' eSolat' + (ver ? ' (versi ' + ver + ')' : ''));
putLocal('set_items', items.join('|'));
