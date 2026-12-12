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
    fastify.post("/getRestaurantStock", RS.GetRestaurantStock);
    fastify.post("/getRestaurantStockMoves", RS.GetRestaurantStockMoves);
    fastify.post("/saveRestaurantStockItem", write, RS.SaveRestaurantStockItem);
    fastify.post("/deleteRestaurantStockItem", write, RS.DeleteRestaurantStockItem);
    fastify.post("/saveRestaurantRecipe", write, RS.SaveRestaurantRecipe);
    fastify.post("/saveRestaurantStockEntry", write, RS.SaveRestaurantStockEntry);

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

module.exports = businessRoutes;
