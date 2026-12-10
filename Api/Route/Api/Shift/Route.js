const ShiftController = require("./Shift");

// Permissions are checked inside each handler (Admin / HR edit; everyone else sees only their own)
function shiftRoutes(fastify, options, done) {
    fastify.post("/getShifts", ShiftController.GetShifts);
    fastify.post("/getMyShift", ShiftController.GetMyShift);
    fastify.post("/saveShift", ShiftController.SaveShift);
    fastify.post("/saveDefaultShift", ShiftController.SaveDefaultShift);
    fastify.post("/savePowerHourAudience", ShiftController.SavePowerHourAudience);
    fastify.post("/deleteShift", ShiftController.DeleteShift);
    fastify.post("/assignShift", ShiftController.AssignShift);
    done();
}

module.exports = shiftRoutes;
