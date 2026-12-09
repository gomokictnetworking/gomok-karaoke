var require_sortOrder = __commonJS({
  "../server/dist/utils/sortOrder.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.nextAppendOrder = nextAppendOrder;
    exports2.between = between;
    var INITIAL_GAP = 1e3;
    function nextAppendOrder(currentMax) {
      if (currentMax === null)
        return INITIAL_GAP;
      return currentMax + INITIAL_GAP;
    }
    function between(before, after) {
      if (before === null && after === null)
        return INITIAL_GAP;
      if (before === null)
        return after - INITIAL_GAP;
      if (after === null)
        return before + INITIAL_GAP;
      return before + (after - before) / 2;
    }
  }
});

