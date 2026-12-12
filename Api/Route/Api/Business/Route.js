const H = require("./Hotel");
const R = require("./Restaurant");
const RS = require("./RestaurantStock");
const E = require("./Erp");

/** Starter business modules, each only for a workspace created for it: Hotel, Restaurant and ERP. */
function businessRoutes(fastify, options, done) {
    const write = { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } };
    fastify.post("/getHotel", H.GetHotel);
    fastify.post("/saveHotelRoom", write, H.SaveHotelRoom);
    fastify.post("/deleteHotelRoom", write, H.DeleteHotelRoom);
    fastify.post("/saveHotelBooking", write, H.SaveHotelBooking);
    fastify.post("/setHotelBookingStatus", write, H.SetHotelBookingStatus);

    fastify.post("/getRestaurant", R.GetRestaurant);
    fastify.post("/getRestaurantOrder", R.GetRestaurantOrder);
    fastify.post("/getRestaurantHistory", R.GetRestaurantHistory);
    fastify.post("/getRestaurantReport", R.GetRestaurantReport);
    fastify.post("/saveRestaurantSettings", write, R.SaveRestaurantSettings);
    fastify.post("/saveRestaurantTable", write, R.SaveRestaurantTable);
    fastify.post("/deleteRestaurantTable", write, R.DeleteRestaurantTable);
    fastify.post("/moveRestaurantOrder", write, R.MoveRestaurantOrder);
    fastify.post("/saveRestaurantCategory", write, R.SaveRestaurantCategory);
    fastify.post("/deleteRestaurantCategory", write, R.DeleteRestaurantCategory);
    fastify.post("/saveRestaurantMenuItem", write, R.SaveRestaurantMenuItem);
    fastify.post("/deleteRestaurantMenuItem", write, R.DeleteRestaurantMenuItem);
    fastify.post("/addRestaurantOrderItems", write, R.AddRestaurantOrderItems);
    fastify.post("/saveRestaurantOrderDetails", write, R.SaveRestaurantOrderDetails);
    fastify.post("/setRestaurantItemStatus", write, R.SetRestaurantItemStatus);
    fastify.post("/setRestaurantItemQty", write, R.SetRestaurantItemQty);
    fastify.post("/removeRestaurantOrderItem", write, R.RemoveRestaurantOrderItem);
    fastify.post("/billRestaurantOrder", write, R.BillRestaurantOrder);
    fastify.post("/settleRestaurantBill", write, R.SettleRestaurantBill);
    fastify.post("/markRestaurantPrinted", write, R.MarkRestaurantPrinted);
    fastify.post("/mergeRestaurantOrders", write, R.MergeRestaurantOrders);
    fastify.post("/getRestaurantCustomers", R.GetRestaurantCustomers);
    fastify.post("/closeRestaurantOrder", write, R.CloseRestaurantOrder);
    // stock is back office: a captain cannot see or change it
    fastify.post("/getRestaurantStock", R.noCaptain(RS.GetRestaurantStock));
    fastify.post("/getRestaurantStockMoves", R.noCaptain(RS.GetRestaurantStockMoves));
    fastify.post("/saveRestaurantStockItem", write, R.noCaptain(RS.SaveRestaurantStockItem));
    fastify.post("/deleteRestaurantStockItem", write, R.noCaptain(RS.DeleteRestaurantStockItem));
    fastify.post("/saveRestaurantRecipe", write, R.noCaptain(RS.SaveRestaurantRecipe));
    fastify.post("/saveRestaurantStockEntry", write, R.noCaptain(RS.SaveRestaurantStockEntry));
    // payment methods, stations, captains, wallet, expenses, day end, purchases, reports, QR menu (RestaurantMore.js)
    fastify.post("/saveRestaurantPaymentMethod", write, R.SaveRestaurantPaymentMethod);
    fastify.post("/saveRestaurantStation", write, R.SaveRestaurantStation);
    fastify.post("/deleteRestaurantStation", write, R.DeleteRestaurantStation);
    fastify.post("/getRestaurantStaff", R.GetRestaurantStaff);
    fastify.post("/setRestaurantCaptain", write, R.SetRestaurantCaptain);
    fastify.post("/addRestaurantWallet", write, R.AddRestaurantWallet);
    fastify.post("/getRestaurantWallet", R.GetRestaurantWallet);
    fastify.post("/getRestaurantExpenses", R.GetRestaurantExpenses);
    fastify.post("/saveRestaurantExpense", write, R.SaveRestaurantExpense);
    fastify.post("/deleteRestaurantExpense", write, R.DeleteRestaurantExpense);
    fastify.post("/getRestaurantDayEnd", R.GetRestaurantDayEnd);
    fastify.post("/saveRestaurantDayEnd", write, R.SaveRestaurantDayEnd);
    fastify.post("/getRestaurantPurchases", R.GetRestaurantPurchases);
    fastify.post("/getRestaurantPurchase", R.GetRestaurantPurchase);
    fastify.post("/payRestaurantPurchase", write, R.PayRestaurantPurchase);
    fastify.post("/getRestaurantReports", R.GetRestaurantReports);
    fastify.post("/saveRestaurantQr", write, R.SaveRestaurantQr);
    fastify.post("/acceptRestaurantQrOrder", write, R.AcceptRestaurantQrOrder);
    fastify.post("/rejectRestaurantQrOrder", write, R.RejectRestaurantQrOrder);

    fastify.post("/getErp", E.GetErp);
    fastify.post("/saveErpVendor", write, E.SaveErpVendor);
    fastify.post("/deleteErpVendor", write, E.DeleteErpVendor);
    fastify.post("/saveErpItem", write, E.SaveErpItem);
    fastify.post("/deleteErpItem", write, E.DeleteErpItem);
    fastify.post("/adjustErpStock", write, E.AdjustErpStock);
    fastify.post("/saveErpPurchase", write, E.SaveErpPurchase);
    fastify.post("/setErpPurchaseStatus", write, E.SetErpPurchaseStatus);
    done();
}

const limitError = (req, context) => ({ statusCode: 429, error: "True", message: `Too many requests. Please try again in ${context.after}.` });
/** The restaurant's QR menu on a guest's phone: no login (the app's EntryKey only), limited per visitor. */
function restaurantPublicRoutes(fastify, options, done) {
    const M = require("./RestaurantMore");
    const limit = (max) => ({ config: { rateLimit: { max, timeWindow: "5 minutes", keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } } });
    fastify.register(require("../../../Middleware/Accesskey"));
    fastify.post("/publicRestaurantMenu", limit(60), M.PublicRestaurantMenu);
    fastify.post("/publicRestaurantOrder", limit(10), M.PublicRestaurantOrder);
    fastify.post("/publicRestaurantOrderStatus", limit(150), M.PublicRestaurantOrderStatus);
    done();
}

module.exports = businessRoutes;
module.exports.public = restaurantPublicRoutes;
