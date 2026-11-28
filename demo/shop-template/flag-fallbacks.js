// flag-fallbacks.js — used only when Flagsmith can't be reached
module.exports = {
  // #flag:old_banner
  old_banner: { enabled: true },
  // #end
  // #flag:admin_panel
  admin_panel: { enabled: true }, // don't lock admins out during an outage
  // #end
  // #flag:disable_payments
  disable_payments: { enabled: true },
  // #end
  // #flag:new_checkout
  new_checkout: { enabled: false },
  // #end
  // #flag:pro_export
  pro_export: { enabled: true },
  // #end
  // #flag:pricing_test
  pricing_test: { enabled: true, value: 'discount' },
  // #end
  // #flag:dark_mode
  dark_mode: { enabled: false },
  // #end
  // #flag:search_v2
  search_v2: { enabled: false },
  // #end
};
