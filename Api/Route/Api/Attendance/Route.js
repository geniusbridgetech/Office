const AttendanceController = require("./Attendance");

function attendanceRoutes(fastify, options, done) {
    // Attendance Fetching
    fastify.post("/getUserAttendance", AttendanceController.GetUserAttendance);

    // Attendance Saving & Updating
    fastify.post("/saveUserAttendance", AttendanceController.SaveUserAttendance);

    // Punch with the server's clock (staff), and the server clock for the app to display
    fastify.post("/punchAttendance", { bodyLimit: 3 * 1024 * 1024 }, AttendanceController.PunchAttendance); // may carry the start-of-day photo
    fastify.post("/getAttendanceCheckin", require("./Checkin").GetAttendanceCheckin);
    fastify.post("/getServerTime", AttendanceController.GetServerTime);

    // Ending the day early: staff ask, an Admin or Manager allows (which ends the day) or declines
    const EarlyEnd = require("./EarlyEnd");
    fastify.post("/getMyEarlyEnd", EarlyEnd.GetMyEarlyEnd);
    fastify.post("/requestEarlyEnd", EarlyEnd.RequestEarlyEnd);
    fastify.post("/cancelEarlyEnd", EarlyEnd.CancelEarlyEnd);
    fastify.post("/getEarlyEndRequests", EarlyEnd.GetEarlyEndRequests);
    fastify.post("/decideEarlyEnd", EarlyEnd.DecideEarlyEnd);

    // A shift's auto close time: the server ends days nobody ended (checked once a minute)
    require("./AutoClose").start();

    // Google Sheet / Excel Import
    fastify.post("/importAttendanceSheet", AttendanceController.ImportAttendanceSheet);

    // Deletion
    fastify.post("/deleteAttendanceRecord", AttendanceController.DeleteAttendanceRecord);

    // Punch Machine PDF / Text Parser
    fastify.post("/parsePunchPdf", AttendanceController.ParsePunchPdf);

    // Recalculations & Stats
    fastify.post("/recalculateAttendance", AttendanceController.RecalculateAttendance);
    fastify.post("/getAttendanceStats", AttendanceController.GetAttendanceStats);

    done();
}

module.exports = attendanceRoutes;
