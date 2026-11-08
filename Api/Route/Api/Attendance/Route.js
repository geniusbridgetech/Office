const AttendanceController = require("./Attendance");

function attendanceRoutes(fastify, options, done) {
    // Attendance Fetching
    fastify.post("/getUserAttendance", AttendanceController.GetUserAttendance);
    fastify.post("/getAttendance", AttendanceController.GetUserAttendance);
    fastify.post("/loadAttendance", AttendanceController.GetUserAttendance);

    // Attendance Saving & Updating
    fastify.post("/saveUserAttendance", AttendanceController.SaveUserAttendance);
    fastify.post("/saveAttendance", AttendanceController.SaveUserAttendance);
    fastify.post("/markAttendance", AttendanceController.SaveUserAttendance);
    fastify.post("/updateAttendance", AttendanceController.SaveUserAttendance);

    // Google Sheet / Excel Import
    fastify.post("/importAttendanceSheet", AttendanceController.ImportAttendanceSheet);
    fastify.post("/importAttendance", AttendanceController.ImportAttendanceSheet);
    fastify.post("/importSheet", AttendanceController.ImportAttendanceSheet);

    // Deletion
    fastify.post("/deleteAttendanceRecord", AttendanceController.DeleteAttendanceRecord);
    fastify.post("/deleteAttendance", AttendanceController.DeleteAttendanceRecord);

    // Punch Machine PDF / Text Parser
    fastify.post("/parsePunchPdf", AttendanceController.ParsePunchPdf);
    fastify.post("/parsePunchReport", AttendanceController.ParsePunchPdf);

    // Recalculations & Stats
    fastify.post("/recalculateAttendance", AttendanceController.RecalculateAttendance);
    fastify.post("/fixAttendanceCalculations", AttendanceController.RecalculateAttendance);
    fastify.post("/getAttendanceStats", AttendanceController.GetAttendanceStats);
    fastify.post("/getAttendanceSummary", AttendanceController.GetAttendanceStats);

    done();
}

module.exports = attendanceRoutes;
