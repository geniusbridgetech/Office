const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ok, bad, clean, num, int, day, handler } = require("./common");

/**
 * Hotel: rooms, bookings and check-in / check-out.
 *   hotel_rooms     one row per room; status is free, occupied, cleaning or blocked
 *   hotel_bookings  a guest's stay in a room: booked → checked_in → checked_out (or cancelled)
 * Checking in makes the room occupied; checking out sends it to cleaning; "Mark clean" frees it.
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hotel_rooms (
            id INT AUTO_INCREMENT PRIMARY KEY,
            number VARCHAR(20) NOT NULL,
            room_type VARCHAR(40) NOT NULL DEFAULT 'Standard',
            floor VARCHAR(20) NULL,
            rate DECIMAL(10,2) NOT NULL DEFAULT 0,
            beds INT NOT NULL DEFAULT 2,
            status ENUM('free','occupied','cleaning','blocked') NOT NULL DEFAULT 'free',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_room (number)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hotel_bookings (
            id INT AUTO_INCREMENT PRIMARY KEY,
            room_id INT NOT NULL,
            guest_name VARCHAR(100) NOT NULL,
            phone VARCHAR(30) NULL,
            guests INT NOT NULL DEFAULT 1,
            check_in DATE NOT NULL,
            check_out DATE NOT NULL,
            amount DECIMAL(10,2) NOT NULL DEFAULT 0,
            status ENUM('booked','checked_in','checked_out','cancelled') NOT NULL DEFAULT 'booked',
            note VARCHAR(255) NULL,
            created_by INT NULL,
            checked_in_at DATETIME NULL,
            checked_out_at DATETIME NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_room (room_id, check_in),
            KEY idx_status (status, check_in)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const ROOM_STATUS = ["free", "occupied", "cleaning", "blocked"];

/** Rooms and the bookings that are not finished (plus the last 30 days of finished ones). */
const GetHotel = handler("hotel", "GetHotel", async (req, reply) => {
    await ensure();
    const rooms = await excuteQuery("SELECT id, number, room_type, floor, rate, beds, status FROM hotel_rooms ORDER BY LENGTH(number), number");
    const bookings = await excuteQuery(
        `SELECT b.id, b.room_id, r.number AS room_number, b.guest_name, b.phone, b.guests, DATE_FORMAT(b.check_in, '%Y-%m-%d') AS check_in,
                DATE_FORMAT(b.check_out, '%Y-%m-%d') AS check_out, b.amount, b.status, b.note, b.checked_in_at, b.checked_out_at
         FROM hotel_bookings b LEFT JOIN hotel_rooms r ON r.id = b.room_id
         WHERE b.status IN ('booked','checked_in') OR b.check_out >= CURDATE() - INTERVAL 30 DAY
         ORDER BY FIELD(b.status, 'checked_in', 'booked', 'checked_out', 'cancelled'), b.check_in, b.id`);
    return ok(reply, { rooms, bookings });
});

const SaveHotelRoom = handler("hotel", "SaveHotelRoom", async (req, reply, me, d) => {
    await ensure();
    const number = clean(d.number, 20);
    if (!number) return bad(reply, "Enter the room number");
    const status = ROOM_STATUS.includes(d.status) ? d.status : "free";
    const vals = [number, clean(d.room_type, 40) || "Standard", clean(d.floor, 20) || null, num(d.rate, 0, 1e7), Math.round(num(d.beds, 1, 20)) || 1, status];
    const id = int(d.id);
    try {
        if (id) await excuteQuery("UPDATE hotel_rooms SET number = ?, room_type = ?, floor = ?, rate = ?, beds = ?, status = ? WHERE id = ?", [...vals, id]);
        else await excuteQuery("INSERT INTO hotel_rooms (number, room_type, floor, rate, beds, status) VALUES (?, ?, ?, ?, ?, ?)", vals);
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return bad(reply, `Room ${number} is already on the list`);
        throw e;
    }
    return ok(reply, null, id ? "Room saved" : "Room added");
});

const DeleteHotelRoom = handler("hotel", "DeleteHotelRoom", async (req, reply, me, d) => {
    await ensure();
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a room");
    const id = int(d.id);
    const [busy] = await excuteQuery("SELECT id FROM hotel_bookings WHERE room_id = ? AND status IN ('booked','checked_in') LIMIT 1", [id]);
    if (busy) return bad(reply, "This room has a booking. Cancel or finish it first.");
    await excuteQuery("DELETE FROM hotel_rooms WHERE id = ?", [id]);
    return ok(reply, null, "Room removed");
});

/** New booking (or edit one not checked out yet). The room must be free of other bookings on those nights. */
const SaveHotelBooking = handler("hotel", "SaveHotelBooking", async (req, reply, me, d) => {
    await ensure();
    const id = int(d.id);
    const roomId = int(d.room_id);
    const guest = clean(d.guest_name, 100);
    const from = day(d.check_in);
    const to = day(d.check_out);
    if (!guest) return bad(reply, "Enter the guest’s name");
    if (!from || !to) return bad(reply, "Choose the check-in and check-out dates");
    if (to <= from) return bad(reply, "Check-out must be after check-in");
    const [room] = await excuteQuery("SELECT id, rate FROM hotel_rooms WHERE id = ?", [roomId]);
    if (!room) return bad(reply, "Choose a room");
    const [clash] = await excuteQuery(
        "SELECT id FROM hotel_bookings WHERE room_id = ? AND status IN ('booked','checked_in') AND id <> ? AND check_in < ? AND check_out > ? LIMIT 1",
        [roomId, id, to, from]);
    if (clash) return bad(reply, "That room is already booked for some of those nights");
    const nights = Math.round((new Date(to) - new Date(from)) / 86400000);
    const amount = d.amount !== undefined && d.amount !== "" ? num(d.amount, 0, 1e8) : nights * Number(room.rate || 0);
    const vals = [roomId, guest, clean(d.phone, 30) || null, Math.round(num(d.guests, 1, 20)) || 1, from, to, amount, clean(d.note, 255) || null];
    if (id) {
        const [b] = await excuteQuery("SELECT status FROM hotel_bookings WHERE id = ?", [id]);
        if (!b || !["booked", "checked_in"].includes(b.status)) return bad(reply, "This booking can’t be changed any more");
        await excuteQuery("UPDATE hotel_bookings SET room_id = ?, guest_name = ?, phone = ?, guests = ?, check_in = ?, check_out = ?, amount = ?, note = ? WHERE id = ?", [...vals, id]);
    } else {
        await excuteQuery("INSERT INTO hotel_bookings (room_id, guest_name, phone, guests, check_in, check_out, amount, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [...vals, me.id]);
    }
    return ok(reply, null, id ? "Booking saved" : "Booking added");
});

/** check_in, check_out or cancel a booking; the room's status follows. */
const SetHotelBookingStatus = handler("hotel", "SetHotelBookingStatus", async (req, reply, me, d) => {
    await ensure();
    const id = int(d.id);
    const [b] = await excuteQuery("SELECT id, room_id, status FROM hotel_bookings WHERE id = ?", [id]);
    if (!b) return bad(reply, "Booking not found");
    if (d.action === "check_in") {
        if (b.status !== "booked") return bad(reply, "Only a booked stay can check in");
        const [other] = await excuteQuery("SELECT id FROM hotel_bookings WHERE room_id = ? AND status = 'checked_in' AND id <> ? LIMIT 1", [b.room_id, id]);
        if (other) return bad(reply, "Someone is still checked in to that room");
        await excuteQuery("UPDATE hotel_bookings SET status = 'checked_in', checked_in_at = NOW() WHERE id = ?", [id]);
        await excuteQuery("UPDATE hotel_rooms SET status = 'occupied' WHERE id = ?", [b.room_id]);
        return ok(reply, null, "Checked in");
    }
    if (d.action === "check_out") {
        if (b.status !== "checked_in") return bad(reply, "Only a guest who is checked in can check out");
        await excuteQuery("UPDATE hotel_bookings SET status = 'checked_out', checked_out_at = NOW() WHERE id = ?", [id]);
        await excuteQuery("UPDATE hotel_rooms SET status = 'cleaning' WHERE id = ?", [b.room_id]);
        return ok(reply, null, "Checked out. The room is waiting for cleaning.");
    }
    if (d.action === "cancel") {
        if (b.status !== "booked") return bad(reply, "Only a booking that hasn’t checked in can be cancelled");
        await excuteQuery("UPDATE hotel_bookings SET status = 'cancelled' WHERE id = ?", [id]);
        return ok(reply, null, "Booking cancelled");
    }
    return bad(reply, "Unknown action");
});

module.exports = { GetHotel, SaveHotelRoom, DeleteHotelRoom, SaveHotelBooking, SetHotelBookingStatus };
