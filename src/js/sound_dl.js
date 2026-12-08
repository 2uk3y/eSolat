// eSolat Tetapan, after a sound was chosen: if it wasn't downloaded yet
// (dl_need), the task downloaded eSolat/azan/<dl_file> from GitHub (dl_ok = 1
// when that worked; a failed download is deleted). Record a good download
// (dl_key = EsBunyiAzanOk or EsBunyiSubuhOk) and say how it went in the result
// dialog; nothing to say if it was already here.
var name = l('dl_name'), file = l('dl_file');
if (l('dl_need') === '1') {
  putLocal('set_show', '0');
  if (l('dl_ok') === '1') {
    setGlobal(l('dl_key'), file);
    showResult('Bunyi azan dimuat turun', [name, 'Disimpan di ' + AZAN_DIR + '/' + file]);
  } else {
    showResult('Muat turun gagal', [name + ' belum ada di telefon',
      'Muat turun dicuba lagi secara automatik; azan tidak dimainkan sehingga fail ada',
      'Semak sambungan internet']);
  }
}
