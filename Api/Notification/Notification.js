const { io } = require("socket.io-client");

const { excuteQuery } = require("../Database/db");

var admin = require("firebase-admin");

var serviceAccount = require("./Notification.json");

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

const socket = io("https://atmstox.com:20100");

module.exports = (user_id, title, body, buy_sell, trade) => {

    let query, data;

    query = "SELECT * FROM user WHERE id = ?";
    data = [user_id];
    excuteQuery(query, data).then((r) => {
        try {
            if (r.length > 0) {
                let datareload = {
                    admin: r[0].admin_id,
                    super: r[0].super_id,
                    master: r[0].master_id,
                    id: r[0].id,
                    broker: r[0].broker_id,
                    sub_broker: r[0].sub_broker_id,
                    ssub_broker: r[0].ssub_broker_id,
                };

                if (buy_sell == "wallet") {
                    socket.emit("reloadwallet", datareload);
                } else {
                    socket.emit("reload", datareload);
                }



                if (trade == 1) {
                    const registrationToken = r[0].fcm_token;

                    const message = {
                        notification: {
                            title: title,
                            body: body,
                        },
                        android: {
                            priority: "high", // Here goes priority
                        },
                        data: {
                            title: title,
                            body: body,
                        },
                        token: registrationToken,
                    };

                    admin
                        .messaging()
                        .send(message)
                        .then((response) => {
                            console.log("Notification sent:", response);
                        })
                        .catch((error) => {
                            console.error("Error sending notification:", error);
                        });
                }

                if (r[0].delete_notification == 1) {
                    const registrationToken = r[0].fcm_token;

                    const message = {
                        notification: {
                            title: title,
                            body: body,
                        },
                        android: {
                            priority: "high", // Here goes priority
                        },
                        data: {
                            title: title,
                            body: body,
                        },
                        token: registrationToken,
                    };

                    admin
                        .messaging()
                        .send(message)
                        .then((response) => {
                            console.log("Notification sent:", response);
                        })
                        .catch((error) => {
                            console.error("Error sending notification:", error);
                        });
                }
            } else {
                console.log("No Client Fcm Find");
            }
        } catch (err) {
            console.log(err);
        }
    });
};
