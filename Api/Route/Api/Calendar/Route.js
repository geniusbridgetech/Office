const C = require("./Calendar");

/** Calendar: holidays and leave (Admin and HR add them), and each person's month. */
function calendarRoutes(fastify, options, done) {
    fastify.post("/getCalendarPeople", C.GetCalendarPeople);
    fastify.post("/getCalendar", C.GetCalendar);
    fastify.post("/saveCalendarEntry", C.SaveCalendarEntry);
    fastify.post("/deleteCalendarEntry", C.DeleteCalendarEntry);
    done();
}

module.exports = calendarRoutes;
