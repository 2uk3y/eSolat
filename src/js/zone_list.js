// eSolat zone picker, step 2: zones of the chosen state -> zone_items
var chosen = l('ld_selected');
var state = STATES.filter(function (s) { return s[1] === chosen; })[0];
var items = [];
if (state) {
  items = Object.keys(ZONES)
    .filter(function (code) { return code.indexOf(state[0]) === 0; })
    .map(function (code) { return code + ' - ' + ZONES[code]; });
}
putLocal('zone_items', items.join('|'));
