const AttendanceController = require("./Attendance");

function attendanceRoutes(fastify, options, done) {
    // Attendance Fetching
    fastify.post("/getUserAttendance", AttendanceController.GetUserAttendance);

    // Attendance Saving & Updating
    fastify.post("/saveUserAttendance", AttendanceController.SaveUserAttendance);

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
