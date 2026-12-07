// eSolat zone picker, step 3: save the chosen zone -> zone_ok
var code = l('ld_selected').split(' - ')[0].trim();
if (ZONES[code]) {
  setGlobal('EsZone', code);
  setGlobal('EsZoneName', ZONES[code]);
  setGlobal('EsLastAlert', '');
  setLocal('zone_ok', '1');
} else {
  setLocal('zone_ok', '0');
}
