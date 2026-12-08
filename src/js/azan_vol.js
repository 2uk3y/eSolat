// eSolat Main Azan, before playing: set the azan volume chosen in Tetapan
// (EsAzanVol), remembering the phone's own media volume (VOLM) so Henti Azan,
// or the next run of the main task, can put it back.
var lvl = parseInt(azanVol(), 10);
if (lvl > 0) {
  if (g('EsVolAsal') === '') setGlobal('EsVolAsal', g('VOLM'));
  setGlobal('EsVolMs', String(esNow().getTime()));
  try { mediaVol(lvl, false, false); } catch (e) { /* not on this phone */ }
}
