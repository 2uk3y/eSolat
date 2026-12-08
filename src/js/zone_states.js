// eSolat zone picker, step 1: state names for the first list dialog -> state_items
putLocal('state_items', STATES.map(function (s) { return s[1]; }).join('|'));
