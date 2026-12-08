// eSolat Main Azan, before playing.
//
// 1. The file to play, into the local "play": par1 if run.js's performTask
//    passed it, else the global EsAzanPlay that run.js sets just before (the
//    phone has been seen to drop par1), used once and cleared. Started by hand
//    from Tasker, with neither, it plays the chosen azan (not the Subuh one) if
//    that has been downloaded; otherwise play stays unset and nothing plays.
// 2. The azan volume chosen in Tetapan (EsAzanVol), remembering the phone's own
//    media volume (VOLM) so Henti Azan, or the next run of the main task, can
//    put it back.
var par = (typeof par1 !== 'undefined' && par1) ? String(par1) : (local('par1') || '');
if (par.indexOf(String.fromCharCode(37)) >= 0) par = '';   // an unexpanded variable name
var sent = g('EsAzanPlay');
if (sent) setGlobal('EsAzanPlay', '');
var file = par || sent || azanSound(false);
if (file) {
  putLocal('play', file);
  var lvl = parseInt(azanVol(), 10);
  if (lvl > 0) {
    // The phone's volume, read by the task before this script (Custom Setting,
    // else Run Shell); Tasker's VOLM as a last resort. Digits only.
    var asal = [l('vol_asal'), l('vol_sh'), g('VOLM')].map(function (v) { return String(v).trim(); })
      .filter(function (v) { return /^\d+$/.test(v); })[0];
    if (g('EsVolAsal') === '' && asal) setGlobal('EsVolAsal', asal);
    setGlobal('EsVolMs', String(esNow().getTime()));
    putLocal('vol_set', String(lvl));   // the task's Media Volume action sets it
  }
}
