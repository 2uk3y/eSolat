// eSolat Tetapan, after a sound was chosen: the task tested for
// eSolat/azan/<dl_file> (dl_ada) and, if it was missing, downloaded it from
// GitHub (dl_ok = 1 when that worked; a failed download is deleted). Say how
// it went in the result dialog; nothing to say if it was already here.
var name = l('dl_name'), path = AZAN_DIR + '/' + l('dl_file');
if (l('dl_ada') !== 'true') {
  putLocal('set_show', '0');
  if (l('dl_ok') === '1') {
    showResult('Bunyi azan dimuat turun', [name, 'Disimpan di ' + path]);
  } else {
    showResult('Muat turun gagal', [name + ' belum ada di telefon',
      'Muat turun dicuba lagi secara automatik; azan tidak dimainkan sehingga fail ada',
      'Semak sambungan internet']);
  }
}
